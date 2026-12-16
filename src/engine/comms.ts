import {range} from './math'

export interface CanInput {
  kbps:125|250|500|1000
  id:number
  voltage:number
  current:number
  enabled:boolean
  terminated:boolean
  arbitration:boolean
}
export const defaultCan:CanInput={
  kbps:500,id:0x120,voltage:48,current:20,enabled:true,terminated:true,arbitration:false
}
export interface I2cInput {
  khz:100|400
  command:0x8b|0x21|0x79
  pullupK:number
  capPf:number
  ack:boolean
  voltage:number
}
export const defaultI2c:I2cInput={khz:400,command:0x8b,pullupK:2.2,capPf:100,ack:true,voltage:12}
export const highThreshold=2.3

export const hex=(n:number,width=2)=>'0x'+n.toString(16).toUpperCase().padStart(width,'0')
const binary=(n:number,width:number)=>Array.from({length:width},(_,i)=>(n>>(width-1-i))&1)
const littleEndian=(word:number)=>[word&255,word>>8]
function flags(...values:boolean[]){
  if(values.some(x=>typeof x!=='boolean'))throw new RangeError('bus flags')
}
export interface Field {
  name:string
  value:string
  note:string
  start:number // inclusive sample index
  end:number   // exclusive
}

// CRC-15/CAN, initial remainder 0, MSB first, before bit stuffing.
export function crc15(bits:number[]){
  let crc=0
  for(const bit of bits){
    const feedback=(crc>>14)^bit
    crc=(crc<<1)&0x7fff
    if(feedback)crc^=0x4599
  }
  return crc
}

export function simulateCan(p:CanInput){
  if(![125,250,500,1000].includes(p.kbps))throw new RangeError('kbps')
  if(!Number.isInteger(p.id))throw new RangeError('id')
  range('id',p.id,0,0x7ff)
  flags(p.terminated,p.enabled,p.arbitration)
  // Teaching payload: two little-endian unsigned tenths, then enable.
  const bytes=[...littleEndian(Math.round(range('voltage',p.voltage,0,800)*10)),
    ...littleEndian(Math.round(range('current',p.current,0,200)*10)),Number(p.enabled)]
  const a=binary(p.arbitration?0x120:p.id,11),b=binary(0x124,11)
  const loss=p.arbitration?a.findIndex((bit,i)=>bit!==b[i]):-1
  const arbitration=loss<0?null:{winner:a[loss]===0?'A':'B',loser:a[loss]===1?'A':'B',
    bit:10-loss,a:a[loss],b:b[loss],bus:a[loss]&b[loss]}
  const winningBits=arbitration?.winner==='B'?b:a
  const id=winningBits.reduce((value,bit)=>2*value+bit,0)
  const bits:number[]=[],raw:number[]=[],fields:Field[]=[]
  const resolution=96
  let previous=-1,run=0,stuffCount=0
  function append(name:string,value:string,note:string,source:number[],stuff=true){
    const start=bits.length*resolution
    for(const bit of source){
      bits.push(bit)
      if(!stuff)continue
      raw.push(bit)
      run=previous===bit?run+1:1
      previous=bit
      if(run===5){
        bits.push(1-bit)
        previous=1-bit
        run=1
        stuffCount++
      }
    }
    fields.push({name,value,note,start,end:bits.length*resolution})
  }
  append('SOF','0','用一个显性 0 提醒所有接收节点对齐时钟，准备收帧。',[0])
  append('11-bit ID',hex(id,3),arbitration?'ID 第 2 位（最低位为 0）A 发 0、B 发 1，B 读到 0 后退出。':'标识符从最高位先发，数值越小优先级越高。',winningBits)
  append('RTR/IDE','DLC 5','RTR = 0，IDE = 0，r0 = 0。DLC 指示 5 个数据字节。',[0,0,0,...binary(bytes.length,4)])
  bytes.forEach((byte,i)=>append('Data '+i,hex(byte),
    i<2?'前两个字节合起来设定 '+p.voltage.toFixed(1)+' V，低字节先发，每格 0.1 V。':
      i<4?'中间两个字节限制最大电流为 '+p.current.toFixed(1)+' A，每格 0.1 A。':
      '最后一个字节控制输出，01 开机，00 关机。',binary(byte,8)))
  const crc=crc15(raw)
  append('CRC',hex(crc,4),'对 SOF 至 Data 的未填充位计算 CRC-15。',binary(crc,15))
  bits.push(1) // CRC delimiter
  fields[fields.length-1].end+=resolution
  append('ACK','0 · 1','接收节点拉低应答槽，随后是隐性界定符。',[0,1],false)
  append('EOF','7 × 1','连续七个隐性位结束本帧。',Array(7).fill(1),false)
  const bitUs=1000/p.kbps,stepUs=bitUs/resolution
  const canH:number[]=[],canL:number[]=[],vDiff:number[]=[],logic:number[]=[]
  // Superpose damped reflections on both edge polarities. The fixed echo
  // time assumes a single example cable, independent of the nominal bitrate.
  let edgeUs=-Infinity,delta=0
  bits.forEach((bit,i)=>{
    const old=bits[i-1]??1
    if(old!==bit){edgeUs=i*bitUs;delta=old-bit}
    for(let j=0;j<resolution;j++){
      const elapsed=i*bitUs+j*stepUs-edgeUs
      const echo=p.terminated?0:delta*0.62*Math.exp(-elapsed/0.42)*Math.sin(2*Math.PI*elapsed/0.32)
      const v=1-bit+echo
      canH.push(2.5+v)
      canL.push(2.5-v)
      vDiff.push(2*v)
      logic.push(bit)
    }
  })
  return {id,arbitration,bytes,crc,bits,stuffCount,fields,stepUs,canH,canL,vDiff,logic}
}

export function simulateI2c(p:I2cInput){
  if(![100,400].includes(p.khz)||![0x8b,0x21,0x79].includes(p.command))throw new RangeError('clock/command')
  flags(p.ack)
  const tauUs=range('pullupK',p.pullupK,1,20)*range('capPf',p.capPf,20,400)/1000
  const riseNs=Math.log(7/3)*tauUs*1000
  const limitNs=p.khz===400?300:1000
  const address=0x58,read=p.command!==0x21
  const word=p.command===0x79?0:Math.round(range('voltage',p.voltage,0,24)*512)
  const bytes=p.ack?littleEndian(word):[]
  const fields:Field[]=[],scl:number[]=[],sda:number[]=[]
  const samplesPerClock=128,stepUs=1000/p.khz/samplesPerClock
  const decay=Math.exp(-stepUs/tauUs)
  let clock=3.3,data=3.3
  // Open drain: pull low immediately; on release integrate from the
  // previous capacitor voltage, including partly charged adjacent bits.
  function hold(sclReleased:number,sdaReleased:number,ticks=32){
    for(let i=0;i<ticks;i++){
      clock=sclReleased?3.3-(3.3-clock)*decay:0
      data=sdaReleased?3.3-(3.3-data)*decay:0
      scl.push(clock)
      sda.push(data)
    }
  }
  function field(name:string,value:string,note:string,send:()=>void){
    const start=scl.length
    send()
    fields.push({name,value,note,start,end:scl.length})
  }
  function bit(v:number){
    hold(0,v,64)
    hold(1,v,64)
  }
  function start(repeat:boolean){
    field(repeat?'Sr':'START','SDA ↓',repeat?'重复起始，切换到读方向。':'SCL 为高时 SDA 下降，开启事务。',()=>{
      if(repeat)hold(0,1,64)
      hold(1,1,64)
      hold(1,0,64)
    })
  }
  function response(ok:boolean,last=false){
    field(ok?'ACK':'NACK',ok?'0':'1',last?'主机结束读取，最后一字节后正常发 NACK。':
      ok?'接收方在第九个时钟拉低 SDA。':'从机未应答地址，主机立即结束事务。',()=>bit(ok?0:1))
  }
  function addr(r:boolean){
    field('Addr',hex(address),'七位从机地址，最高位先发。',()=>binary(address,7).forEach(bit))
    field('R/W',r?'1 读':'0 写','地址之后的一位用于指定传输方向。',()=>bit(+r))
    response(p.ack)
  }
  start(false)
  addr(false)
  if(p.ack){
    field('Command',hex(p.command),'主机写入 PMBus 命令码。',()=>binary(p.command,8).forEach(bit))
    response(true)
    if(read){start(true);addr(true)}
    bytes.forEach((byte,i)=>{
      field(i?'Data H':'Data L',hex(byte),p.command===0x79?'状态字示例，0 表示未报告故障。':
        'LINEAR16 示例，VOUT_MODE 指数 −9，低字节先发。',()=>binary(byte,8).forEach(bit))
      response(!read||i===0,read&&i===1)
    })
  }
  field('STOP','SDA ↑','SCL 为高时释放 SDA，总线回到空闲。',()=>{
    hold(0,0,64);hold(1,0,64);hold(1,1,128)
  })
  const clockPeak=3.3*(1-Math.exp(-500/p.khz/tauUs))
  return {tauUs,riseNs,limitNs,risk:riseNs>limitNs,clockPeak,address,read,bytes,word,fields,stepUs,scl,sda}
}
