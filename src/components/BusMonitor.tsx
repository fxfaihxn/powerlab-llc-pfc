import {useCircuitClock} from './PowerSymbols'; import {useContext,useEffect,useState} from 'react'; import {Cable} from 'lucide-react'; import {highThreshold,type Field} from '../engine/comms'
import {Monitor} from './Microscope'; import {Oscilloscope,type Channel} from './Oscilloscope'
import {Presenting} from './LayoutShell'
import {Dock} from './Modes'
interface Props { title:string, status:string, message:string, reply:string, fields:Field[], stepUs:number, channels:Channel[], can?:boolean, terminated?:boolean, arb?:boolean
  risk?:boolean }
const names:Record<string,string>={ SOF:'帧起始','11-bit ID':'报文标识符','RTR/IDE':'帧类型与长度',CRC:'差错校验',ACK:'应答', EOF:'帧结束',START:'起始条件',Sr:'重复起始',Addr:'设备地址','R/W':'读写方向',Command:'电源命令',
  NACK:'非应答',STOP:'停止条件','Data L':'数据低字节','Data H':'数据高字节' }
function fieldName(name:string){ return names[name]??('数据第 '+(Number(name.slice(5))+1)+' 字节') }
function Packet({path,back=false}:{path:string,back?:boolean}){
  return <g className="packet" fill={back?'#ffce68':'#80ffef'} stroke="none"><rect x="-10" y="-5" width="20" height="10" rx="4"/>
    <animateMotion path={path} dur="2.8s" keyTimes="0;0.48;1" keyPoints={back?'1;1;0':'0;1;1'} calcMode="linear" repeatCount="indefinite"/>
    <animate attributeName="opacity" values={back?'0;0;1;1;0':'0;1;1;0;0'} keyTimes={back?'0;0.5;0.55;0.95;1':'0;0.05;0.45;0.5;1'} dur="2.8s" repeatCount="indefinite"/></g> }
function BusDiagram({can,terminated,arb,risk,message,reply}:Props){
  const svg=useCircuitClock(true), high=can?'M174 65H258'+('c23 0 24 42 47 42s24 -42 47 -42').repeat(3)+'H626':'M174 68H626'
  const low=can?'M174 107H258'+('c23 0 24 -42 47 -42s24 42 47 42').repeat(3)+'H626':'M174 128H626'
  return <><div className="bus-message"><span>{message}</span><strong className={risk?'warn':'good'}>{reply}</strong></div>
    <svg ref={svg} className="bus-diagram" viewBox="0 0 800 164" role="img" aria-label={can?'主控 MCU 向电源模块发送 CAN 指令':'主控 CPU 通过开漏总线访问数字电源芯片'}><g className={risk?'gold':'copper'}>
        <path d={high}/><path d={low} stroke={can?'#fac168':undefined}/>{can?<><path d="M224 65v5l-8 5 16 7 -16 7 8 6V107"/>
          <path d={terminated?'M576 65v5l-8 5 16 7 -16 7 8 6V107':'M576 65V74 M576 107V98'}/></>:
          <><path d="M232 10H568 M252 10V20l-8 5 16 7 -16 7 8 6V68 M548 10V20l-8 5 16 7 -16 7 8 6V60 Q564 68 548 76V128"/>
            <circle cx="252" cy="68" r="4"/><circle cx="548" cy="128" r="4"/></>}</g>{can?<><text x="400" y="32">CAN_H</text><text x="400" y="159">CAN_L</text>
        <text x="224" y="44">120Ω</text><text x="576" y="44">{terminated?'120Ω':'断开'}</text></>:
        <><text x="400" y="38">3.3 V</text><text x="202" y="45">Rpu</text><text x="599" y="45">Rpu</text>
          <text x="400" y="98">SCL 打拍子 · 每拍读 1 位</text><text x="400" y="158">SDA 报 0 和 1</text></>}<Packet path={can?high:low}/><Packet path={low} back/>
      {[0,1].map(i=><g key={i} transform={`translate(${i?626:6} 24)`}><rect width="168" height="124" rx="14" fill="#102a3c" stroke="#39879a"/>
        <text x="84" y="32">{can?(i?'电源模块':'主控 MCU'):i?'数字电源芯片':'主控 CPU'}</text>{can?<text x="84" y="87" className="bus-value">{arb?(i?'B 退让':'A 胜出'):i?'接收指令':'发送指令'}</text>:
          <path d="M168 44H52V64L37 86 M52 90V108 M39 108H65 M44 114H60 M168 104H128L111 87 M97 104V108 M84 108H110 M89 114H105"
            transform={i?'translate(168 0) scale(-1 1)':undefined}/>}</g>)}</svg></> }
export function BusMonitor(props:Props){
  const {title,status,fields,stepUs,channels,can,risk}=props, [index,choose]=useState(can?1:0), selected=fields[index]??fields[0], count=channels[0].data.length
  const demo=useContext(Presenting), [playing,play]=useState(false), current=fields.indexOf(selected)
  const select=(i:number)=>{play(false);choose(i)}
  useEffect(()=>{
    if(!demo){play(false);return}
    if(!playing)return
    const timer=setInterval(()=>{if(!document.hidden)choose(i=>(i+1)%fields.length)},1800)
    return ()=>clearInterval(timer)
  },[demo,playing,fields.length])
  const pad=can?96:128, from=Math.max(0,selected.start-pad),to=Math.min(count,selected.end+pad)
  const common={unit:'μs',sampleStep:stepUs,info:status,threshold:can?undefined:highThreshold}
  return <><Monitor initial={channels.map(c=>c.label)} period={0} pcb={<article className="glass bus-panel"><h2><Cable/>{title}<b className={risk?'warn':'good'}>{status}</b></h2>
      <BusDiagram {...props}/><div className="frame-strip" role="group" aria-label="帧字段解码">{fields.map((field,i)=><button key={i} aria-pressed={field===selected}
          data-kind={field.name.startsWith('Data')?'data':field.name.endsWith('ACK')?'ack':'control'}
          title={field.note} onClick={()=>select(i)}>{field.name}<strong>{field.value}</strong></button>)}</div>
      <p aria-live="polite"><b>{fieldName(selected.name)} · {selected.value}</b>　{selected.note}</p></article>}
    scope={<Oscilloscope key={stepUs+'-'+count} {...common} title="整帧波形" duration={count*stepUs}
      channels={channels} highlight={[stepUs*selected.start,stepUs*selected.end]} events={[[stepUs*selected.start,selected.name]]}/>}
    chart={<Oscilloscope key={stepUs+'-'+index+'-'+from+'-'+to} {...common} title="字段细节"
      duration={(to-from)*stepUs} highlight={[(selected.start-from)*stepUs,(selected.end-from)*stepUs]} events={[[(selected.start-from)*stepUs,selected.name]]}
      channels={channels.map(c=>({...c,data:c.data.slice(from,to)}))}/>}/>
    {demo&&<Dock unit="字段" index={current} total={fields.length} name={fieldName(selected.name)}
      step={delta=>select((current+delta+fields.length)%fields.length)} playing={playing} toggle={()=>play(!playing)}/>}</> }
