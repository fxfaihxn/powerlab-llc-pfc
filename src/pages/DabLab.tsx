import {ChartSpline} from 'lucide-react'
import {Monitor,Slider,Telemetry,Theory,Toggle,Tuning} from '../components/LabControls'
import {DabBoard} from '../components/IsolatedBoard'
import {Oscilloscope} from '../components/Oscilloscope'
import {trace,usePlot} from '../components/usePlot'
import {defaultDab as defaults,simulateDab,type DabInput} from '../engine/dab'

function PowerCurve({op,phi,tune}:{op:ReturnType<typeof simulateDab>,phi:number,tune:(phi:number)=>void}){
  const ref=usePlot((c,w,h)=>{
    if(w<100||h<70)return
    const limit=op.curve[180]
    const x=(deg:number)=>48+(w-68)*(deg+90)/180
    const y=(p:number)=>h/2-p/limit*(h/2-28)
    c.font='11px monospace'
    c.fillStyle='#b9cee3'
    c.textAlign='center'
    for(let d=-90;d<=90;d+=30){
      c.strokeStyle=d?'#304559':'#8aa8bc'
      c.beginPath();c.moveTo(x(d),y(limit));c.lineTo(x(d),y(-limit));c.stroke()
      c.fillText(d+'°',x(d),h-8)
    }
    c.textAlign='right'
    for(const t of [-1,-0.5,0,0.5,1]){
      c.strokeStyle=t?'#304559':'#8aa8bc'
      c.beginPath();c.moveTo(x(-90),y(t*limit));c.lineTo(x(90),y(t*limit));c.stroke()
      c.fillText((t*limit/1000).toFixed(2),43,y(t*limit)+4)
    }
    c.fillText('kW',43,13)
    c.beginPath()
    op.curve.forEach((v,i)=>c.lineTo(x(i-90),y(v)))
    trace(c,'#51e9fc',2.5)
    c.setLineDash([4,4])
    c.strokeStyle='#ffcc50'
    c.beginPath();c.moveTo(x(-90),y(op.power));c.lineTo(x(phi),y(op.power));c.lineTo(x(phi),y(-limit));c.stroke()
    c.fillStyle='#ffcc50'
    c.beginPath();c.arc(x(phi),y(op.power),5,0,2*Math.PI);c.fill()
  })
  return <article className="glass instrument">
    <h2><ChartSpline/>移相功率曲线 <em>P(φ)</em></h2>
    <div className="chart-area"><canvas ref={ref} aria-label="移相功率曲线" onClick={e=>{
      const r=e.currentTarget.getBoundingClientRect()
      tune(Math.max(-90,Math.min(90,Math.round((e.clientX-r.left-48)*180/(r.width-68)-90))))
    }}/></div>
    <footer>φ = {phi}° · P = {op.power.toFixed(1)} W · M = {op.m.toFixed(3)}</footer>
    <small>点击曲线调移相 · 左侧回馈，右侧充电</small>
  </article>
}

export function dabLab(p:DabInput,set:(p:DabInput)=>void){
  const change=(patch:Partial<DabInput>)=>set({...p,...patch})
  const op=simulateDab(p),s=op.switching
  const tune=(phiDeg:number)=>change({phiDeg})
  const zvs=(yes:boolean)=>yes?'ZVS':'失去 ZVS'
  return {
    canvas:<Monitor initial={['Vab','Vcd′','ILk']} scopeName="桥臂波形" label="功率曲线"
      pcb={<DabBoard op={op} v1={p.v1} v2={p.v2}/>}
      scope={<Oscilloscope syncPhase title="桥臂波形" duration={1000/p.fswKhz} unit="μs" info={p.fswKhz+' kHz'}
        channels={[
          {label:'Vab',unit:'V',data:s.map(x=>x.vAb)},
          {label:'Vcd′',unit:'V',data:s.map(x=>x.vCd)},
          {label:'ILk',unit:'A',data:s.map(x=>x.iLk),initialDiv:5},
          {label:'Vgs(Q1)',unit:'V',data:s.map(x=>x.vgsQ1),enabled:false},
          {label:'Vgs(Q5)',unit:'V',data:s.map(x=>x.vgsQ5),enabled:false},
          {label:'Vbulk',unit:'V',data:s.map(x=>x.vBulk),reference:p.v1,enabled:false}
        ]}/>}
      chart={<PowerCurve op={op} phi={p.phiDeg} tune={tune}/>}/>,
    panel:<>
      <Tuning reset={()=>set(defaults)} presets={{
        '正向传能 +25° (M=1 满 ZVS)':()=>set(defaults),
        '反向回馈 -25° (V2→V1)':()=>set({...defaults,phiDeg:-25}),
        '最大功率点 +90°':()=>set({...defaults,phiDeg:90}),
        '电压失配轻载丢失 ZVS':()=>set({...defaults,v2:36,phiDeg:5})
      }}>
        <Slider label="单移相角 φ" value={p.phiDeg} min={-90} max={90} unit="°" change={tune}/>
        <Toggle labels={['400 V ↔ 48 V','400 V ↔ 12 V']} selected={p.v2===12?1:p.v2===48?0:-1}
          change={i=>change({v1:400,v2:i?12:48,turnsRatioN:400/(i?12:48)})}/>
        <Slider label="原边 V1" value={p.v1} min={250} max={450} unit="V" change={v1=>change({v1})}/>
        <Slider label="副边 V2" value={p.v2} min={12} max={60} unit="V" change={v2=>change({v2})}/>
        <Slider label="原副边匝比 n" value={p.turnsRatioN} min={4} max={40} step={0.1} digits={3} unit=": 1" change={turnsRatioN=>change({turnsRatioN})}/>
        <Slider label="移相电感 Lk" value={p.lkUh} min={15} max={150} unit="μH" change={lkUh=>change({lkUh})}/>
        <Slider label="开关频率" value={p.fswKhz} min={40} max={200} unit="kHz" change={fswKhz=>change({fswKhz})}/>
      </Tuning>
      <Telemetry values={[['传输功率',Math.abs(op.power)>=10000?(op.power/1000).toFixed(1)+'kW':op.power.toFixed(0)+' W'],
        ['变比 M',op.m.toFixed(3)],['估算效率',op.power?op.efficiency.toFixed(2)+'%':'—']]}>
        <p>原边 {zvs(op.primaryZvs)} · 副边 {zvs(op.secondaryZvs)} · 回流占比 {op.backflowPct.toFixed(1)}%</p>
        <p>Lk 有效值 {op.iRms.toFixed(2)} A · 原边回流 {op.backflow.toFixed(1)} W</p>
      </Telemetry>
      <Theory title="单移相双向传能"
        math="\begin{aligned}d&=\phi/\pi,\quad M=nV_2/V_1\\P&=\frac{nV_1V_2}{2f_sL_k}d(1-|d|)\\L_k\dot i&=v_{AB}-nv_{CD}\end{aligned}"
        description="像两个人轮流推秋千。两座全桥都以一半占空比切换，谁先动作，谁就向另一侧送出净能量。"
        cycle="原边领先时，V1 给 V2 充电。移相角变负，副边领先，功率和净能量箭头一起反转。方波相减决定电感电流的斜率。"
        tip="把角度拖到零，再改变 V2。即使净功率为零，电压失配也会产生环流。点击功率曲线试试两个方向的峰值。"
        detail="φ 用弧度。按两桥上升沿的电流极性判断理想 ZVS，M = 1 时任意非零移相均满足，零电流无换相裕量。忽略死区与输出电容。回流占比为原边逆净流向能量除以双向总能量。效率用折算导阻 55 mΩ 和示例换相能量估算。"/>
    </>
  }
}
