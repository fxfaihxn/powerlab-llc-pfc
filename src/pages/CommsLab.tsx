import {BusMonitor} from '../components/BusMonitor'
import {Slider,Telemetry,Toggle,Tuning} from '../components/LabControls'
import {Formula} from '../components/Formula'
import {TermTip} from '../components/TermTip'
import {defaultCan,defaultI2c,hex,highThreshold,simulateCan,simulateI2c,type CanInput,type I2cInput} from '../engine/comms'

const rates=[125,250,500,1000] as const
function CanGuide(){
  return <article className="glass theory">
    <h2>原理解析 <em>一条充电指令怎样送达</em></h2>
    <section><h3>① 信号由哪些部分组成</h3>
      <p><TermTip id="CAN"/> 用两根线传一串 0 和 1。把一串有头有尾的指令叫作一帧。点击上方色块，在两张波形图里找蓝色选区。</p>
      <p>SOF 起始 → ID 标识 → 控制位和长度 → Data 数据 → CRC 校验 → ACK 应答 → EOF 结束。</p>
    </section>
    <section><h3>② 每一部分有什么用</h3>
      <p>SOF 让大家对齐时钟。ID 区分报文并决定谁先发。RTR、IDE 说明帧类型，DLC 告诉接收方要读几个数据字节。</p>
      <p>本例前两字节设电压，中间两字节限流，低字节先发，最后一字节控制开机。48 V 编成 480，十六进制为 0x01E0，先发 E0，再发 01。</p>
      <p>CRC 帮助发现传输错误。ACK 说明有节点正确收到帧，不保证电源已经执行命令。EOF 划出帧尾。</p>
    </section>
    <section><h3>③ 必须遵守的核心规则</h3>
      <p>两线电压相差约 2 V 表示显性 0，接近相等表示隐性 1。显性 0 覆盖隐性 1。同时发送时，发 1 却听到 0 的节点退出，获胜帧不受破坏，这就是非破坏性仲裁。</p>
      <p><TermTip id="位填充"/>（Bit Stuffing）从 SOF 到 CRC 序列，连续 5 个相同位后自动插入 1 个相反位，帮助接收方保持同步。接收方去掉填充位后再还原数据。</p>
      <p>主干两端各接 120 Ω 匹配电阻，减少反射。断开一端，放大边沿看振铃。曲线用阻尼模型演示，Bit 显示发送逻辑。</p>
      <Formula block math="V_{diff}=V_H-V_L,\quad T_{bit}=1/R_{bit}"/>
    </section>
  </article>
}

export function canLab(p:CanInput,set:(p:CanInput)=>void){
  const change=(patch:Partial<CanInput>)=>set({...p,...patch})
  const op=simulateCan(p)
  return {
    canvas:<BusMonitor can title="CAN 标准数据帧" status={p.kbps+' kbps · '+hex(op.id,3)}
      message={'发送指令 · '+(p.enabled?'开机':'关机')+' · 设 '+p.voltage.toFixed(1)+' V / 限流 '+p.current+' A'}
      reply={p.terminated?'收到 ✓':'反射风险'}
      terminated={p.terminated} arb={p.arbitration} risk={!p.terminated} fields={op.fields} stepUs={op.stepUs}
      channels={[
        {label:'CAN_H',unit:'V',data:op.canH,initialDiv:0.5,reference:2.5},
        {label:'CAN_L',unit:'V',data:op.canL,initialDiv:0.5,reference:2.5},
        {label:'Vdiff',unit:'V',data:op.vDiff,initialDiv:1,reference:1},
        {label:'Bit',unit:'',data:op.logic,initialDiv:0.2}
      ]}/>,
    panel:<>
      <Tuning title="CAN 指令与总线控制台" reset={()=>set(defaultCan)} presets={{
        '充电桩 400 V':()=>set({...defaultCan,voltage:400,current:60}),
        '终端反射演示':()=>set({...defaultCan,terminated:false}),
        '双节点仲裁演示':()=>set({...defaultCan,arbitration:true})
      }}>
        <section className="bus-group">
          <h3>线路与速率</h3>
          <p>速率越高，每一位留给接收方的时间越短。试着断开终端，观察边沿是否出现振铃。</p>
          <Toggle labels={rates.map(v=>v+' kbps')} selected={rates.indexOf(p.kbps)} change={i=>change({kbps:rates[i]})}/>
          <div className="bus-options">
            <Toggle labels={['断开终端','接入 120Ω']} selected={+p.terminated} change={i=>change({terminated:!!i})}/>
            <Toggle labels={['单节点发送','双节点仲裁']} selected={+p.arbitration} change={i=>change({arbitration:!!i})}/>
          </div>
          <Slider label="11-bit ID" value={op.id} format={id=>hex(id,3)} min={0} max={2047} unit="" change={id=>change({id,arbitration:false})}/>
          <p>ID 越小优先级越高。{op.arbitration?'A 0x120 发 0，B 0x124 发 1，A 胜出。调 ID 退出演示。':'同时发帧时，比较 ID 决定谁先说。'}</p>
        </section>
        <section className="bus-group">
          <h3>发给电源的指令内容</h3>
          <p>以下数值会实时编成二进制，放进 Data 数据段发出去。试着改电压，看 Data 0 和 Data 1。</p>
          <Slider label="目标电压" value={p.voltage} min={0} max={800} step={0.1} unit="V" change={voltage=>change({voltage})}/>
          <Slider label="限流值" value={p.current} min={0} max={200} step={0.1} unit="A" change={current=>change({current})}/>
          <Toggle labels={['关机','开机']} selected={+p.enabled} change={i=>change({enabled:!!i})}/>
        </section>
      </Tuning>
      <Telemetry values={[['总帧长',op.bits.length+' bit'],['每位用时',1000/p.kbps+' μs'],['填充位',String(op.stuffCount)]]}>
        <p>Data　{op.bytes.map(v=>hex(v)).join(' ')} · CRC {hex(op.crc,4)}</p>
        {!p.terminated&&<p className="warn" role="alert">终端断开 · 边沿出现反射振铃，放大字段细节观察。</p>}
      </Telemetry>
      <CanGuide/>
    </>
  }
}

const commands=[0x8b,0x21,0x79] as const
const names=['READ_VOUT','VOUT_COMMAND','STATUS_WORD']
const purpose=['读输出电压','设目标电压','查故障状态']
function I2cGuide(){
  return <article className="glass theory">
    <h2>原理解析 <em>主机怎么问，电源怎么答</em></h2>
    <section><h3>① 信号由哪些部分组成</h3>
      <p><TermTip id="SCL"/> 打拍子，每次拉高读 1 位。<TermTip id="SDA"/> 报出 0 或 1。两根线配合，就能传输一条 <TermTip id="PMBus"/> 命令。</p>
      <p>START → 7 位地址 → R/W → 应答 → 命令 → 应答 → 数据与应答 → STOP。读操作还会在命令后重复起始并切换方向。</p>
    </section>
    <section><h3>② 每一部分有什么用</h3>
      <p>START 叫大家开始听。Addr 选中地址为 0x58 的电源。R/W 为 0 时主机写入，为 1 时电源回答。Command 指定任务，Data 携带数值。STOP 释放总线。</p>
      <p>读电压先写命令，再用 Sr 重复起始读回两个字节。本例 LINEAR16 指数为 −9，先收到 00 再收到 18，合成 0x1800，除以 512 就是 12 V。</p>
    </section>
    <section><h3>③ 必须遵守的核心规则</h3>
      <p>SCL 高电平时 SDA 必须稳定。此时 SDA 从高到低表示 START，从低到高表示 STOP。每 8 位后跟 1 位 ACK 或 NACK。接收方拉低表示应答；主机读完最后一字节发 NACK，表示不用继续发。</p>
      <p>开漏输出只能主动拉低，必须接上拉电阻。释放后电阻给电容充电，电压沿圆弧上升。电阻或电容越大，上升越慢。看虚线判断时钟能否及时升到本例的 2.3 V 门槛。</p>
      <Formula block math="\begin{aligned}\tau&=R_{pu}C_{bus}\\V(t)&=3.3(1-e^{-t/\tau})\\t_{30\to70}&=\tau\ln(7/3)\end{aligned}"/>
      <p>上升时间按 30% 到 70% 计算。色块显示计划发送的内容，信号失真时接收端可能读错。</p>
    </section>
  </article>
}

export function i2cLab(p:I2cInput,set:(p:I2cInput)=>void){
  const change=(patch:Partial<I2cInput>)=>set({...p,...patch})
  const op=simulateI2c(p),idx=commands.indexOf(p.command)
  return {
    canvas:<BusMonitor key={p.command+'-'+p.ack} title="I2C / PMBus" status={p.khz+' kHz · '+(op.risk?'RC 超标':p.ack?hex(p.command):'NACK')}
      message={'主控请求 · '+purpose[idx]+(idx===1?' '+p.voltage.toFixed(1)+' V':'')}
      reply={!p.ack?'无应答':op.risk?'采样风险':idx===2?'无故障':idx===1?'收到 ✓':(op.word/512).toFixed(2)+' V'}
      risk={op.risk||!p.ack} fields={op.fields} stepUs={op.stepUs}
      channels={[{label:'SCL',unit:'V',data:op.scl,initialDiv:1},{label:'SDA',unit:'V',data:op.sda,initialDiv:1}]}/>,
    panel:<>
      <Tuning title="I2C 总线与命令控制台" reset={()=>set(defaultI2c)} presets={{
        '标准速率':()=>set({...defaultI2c,khz:100}),
        'RC 超标演示':()=>set({...defaultI2c,pullupK:10,capPf:200}),
        '地址无应答':()=>set({...defaultI2c,ack:false})
      }}>
        <section className="bus-group">
          <h3>线路与速率</h3>
          <p>速率决定时钟节拍。ACK 表示芯片答应接收，地址 NACK 会让主机停止发送。</p>
          <div className="bus-options">
            <Toggle labels={['100 kHz','400 kHz']} selected={+(p.khz===400)} change={i=>change({khz:i?400:100})}/>
            <Toggle labels={['ACK','NACK']} selected={+!p.ack} change={i=>change({ack:!i})}/>
          </div>
          <Slider label="上拉电阻 Rpu" value={p.pullupK} min={1} max={20} step={0.1} unit="kΩ" change={pullupK=>change({pullupK})}/>
          <Slider label="总线电容 Cbus" value={p.capPf} min={20} max={400} step={5} unit="pF" change={capPf=>change({capPf})}/>
          <p>电阻越大，充电越慢。线越长，电容通常越大。每拍最高约 {op.clockPeak.toFixed(2)} V，{op.clockPeak<highThreshold?'够不到':'能达到'} 2.3 V 门槛。</p>
          {op.risk&&<p role="alert" className="warn">RC 上升沿过缓 · 高电平采样风险</p>}
        </section>
        <section className="bus-group">
          <h3>发给电源的指令内容</h3>
          <label className="command">PMBus 命令
            <select aria-label="PMBus 命令" value={idx} onChange={e=>change({command:commands[+e.target.value]})}>
              {commands.map((code,i)=><option key={code} value={i}>{hex(code)} {names[i]} · {purpose[i]}</option>)}
            </select>
          </label>
          <p>{['主机问电压，调节下方数值可以模拟电源的回答。','目标电压会实时编成二进制，放进 Data 数据段发给电源。','主机读取两字节故障状态，本例返回 0 表示未报告故障。'][idx]}</p>
          {idx!==2&&<Slider label={idx?'目标电压':'模拟输出电压'} value={p.voltage} min={0} max={24} step={0.1} unit="V" change={voltage=>change({voltage})}/>}
        </section>
      </Tuning>
      <Telemetry values={[['时间常数',(op.tauUs*1000).toFixed(0)+' ns'],['上升时间',op.riseNs.toFixed(0)+' ns'],['允许上限',op.limitNs+' ns']]}>
        <p>{!p.ack?'地址 NACK · 从机未应答，命令未送达':names[idx]+' · '+op.bytes.map(v=>hex(v)).join(' ')+' · '+(idx===2?'无故障':(op.word/512).toFixed(2)+' V')}</p>
      </Telemetry>
      <I2cGuide/>
    </>
  }
}
