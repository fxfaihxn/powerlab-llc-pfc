import { defaultLlc, operatingPoint, simulateLlc, type LlcInput } from '../engine/llc'
import { Monitor, Slider, Telemetry, Theory, Toggle, Tuning, type LabProps } from '../components/LabControls'
import { PcbSchematic } from '../components/PcbSchematic'
import { Oscilloscope } from '../components/Oscilloscope'
import { GainCurveChart } from '../components/GainCurveChart'

export function llcLab({state,level,update,reset}:LabProps) {
  const {llc}=state
  const op=simulateLlc(llc)
  const full=llc.topology==='full-bridge'
  const halfOp=full?operatingPoint({...llc,topology:'half-bridge'}):op
  const fullOp=full?op:operatingPoint({...llc,topology:'full-bridge'})
  const adjust=(patch:Partial<LlcInput>)=>update({llc:{...llc,...patch}})
  const tune=(fswKhz:number)=>adjust({fswKhz})
  const preset=(fswKhz:number,rLoadOhm=3)=>update({llc:{...defaultLlc,topology:llc.topology,fswKhz,rLoadOhm}})
  const w=op.waveforms
  const period=1000/llc.fswKhz
  // Low-side switch Vds is the pole voltage, not the AC-coupled tank excitation.
  const deadTimeUs=0.15
  const commutation=-w[0].iResonant
  const required=2*150e-12*llc.vInDc/(deadTimeUs*1e-6)
  // Constant-current Coss transition during dead time; hard clamp on turn-on.
  const vds=w.map((x,i)=>{
    const elapsed=(i%128)*period/256
    const fraction=elapsed>=deadTimeUs?1:Math.max(0,Math.min(1,elapsed/deadTimeUs*commutation/required))
    return llc.vInDc*(x.vBridge>0?fraction:1-fraction)
  })
  const compare=(p:typeof halfOp)=>(p.iPeak/Math.SQRT2).toFixed(2)+' A / '+p.loss.toFixed(1)+' W'
  return {
    canvas:<Monitor
      pcb={<PcbSchematic key={llc.topology} lab="llc" state={state} op={op} level={level}
        title={'LLC '+(full?'全桥':'半桥')+'谐振变换器'}
        action={<Toggle labels={['半桥 LLC','全桥 LLC']} selected={+full}
          change={i=>adjust({topology:i?'full-bridge':'half-bridge'})}/>}/>}
      scope={<Oscilloscope title="实时波形" info={llc.fswKhz+' kHz · '+op.phaseDeg.toFixed(1)+'°'} duration={period}
        unit="μs" deadTime={deadTimeUs} channels={[
          {label:'Vds',unit:'V',data:vds,center:true},
          {label:'Ir',unit:'A',data:w.map(x=>x.iResonant)},
          {label:'Im',unit:'A',data:w.map(x=>x.iMagnetizing)},
          {label:'Is',unit:'A',data:w.map(x=>x.iSecondary),enabled:false},
        ]}/>}
      chart={<GainCurveChart op={op} tune={tune}/>}/>,
    panel:<>
      <Tuning reset={reset} presets={{
        '谐振点 ZVS':()=>preset(100),'升压增益':()=>preset(85),
        '轻载上飘':()=>preset(210,32),'容性失谐':()=>preset(50),
      }}>
        <Slider label="开关频率 fs" value={llc.fswKhz} min={40} max={250} unit="kHz" change={tune}/>
        <Slider label="负载电阻 RL" value={llc.rLoadOhm} min={1} max={40} step={0.5} unit="Ω" change={rLoadOhm=>adjust({rLoadOhm})}/>
        <Slider label="电感比 k (Lm / Lr)" value={op.k} min={2} max={10} step={0.1} unit="" change={k=>adjust({lmUh:k*llc.lrUh})}/>
        <details><summary>谐振腔与输入参数</summary>
          <Slider label="直流输入 Vin" min={340} max={420} value={llc.vInDc} unit="V" change={vInDc=>adjust({vInDc})}/>
          <Slider label="谐振电感 Lr" min={25} max={55} value={llc.lrUh} unit="μH" change={lrUh=>adjust({lrUh,lmUh:lrUh*op.k})}/>
          <Slider label="谐振电容 Cr" min={40} max={90} value={llc.crNf} step={0.01} unit="nF" change={crNf=>adjust({crNf})}/>
        </details>
      </Tuning>
      <Telemetry values={[['效率 η',op.efficiency.toFixed(1)+'%'],['电压增益 M',op.gain.toFixed(3)],
        ['开关状态',op.region==='light-load-drift'?'轻载上飘':op.zvs?'ZVS':op.phaseDeg<=0?'容性区':'硬开关']]}>
        <p>输出 {op.vOut.toFixed(2)} V · {op.powerOut.toFixed(0)} W　换流 {commutation.toFixed(2)} A / 需 {required.toFixed(2)} A</p>
        <div className="comparison"><span>半桥 {compare(halfOp)}</span><span>全桥 {compare(fullOp)}</span></div>
        <small>固定匝比及负载 · 谐振电流 RMS / 估算损耗</small>
      </Telemetry>
      <Theory level={level} title="基波等效分析 · FHA"
        math="M=\frac{1}{\sqrt{[1+\frac{1}{k}(1-f_n^{-2})]^2+Q^2(f_n-f_n^{-1})^2}}"
        detail={'fₙ = fs / fr，Q = √(Lr / Cr) / Rac。'+(op.phaseDeg<=0?'电流超前，换流方向不满足 ZVS。':'感性区还需足够电流完成死区换流。')}
        description="像推秋千一样，频率接近谐振点时，能量传递顺畅。把频率调到感性区，再观察换流电流是否足够。"/>
    </>
  }
}
