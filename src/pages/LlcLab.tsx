import {TermTip} from '../components/TermTip'; import { deadTimeUs, defaultLlc, operatingPoint, simulateLlc, type LlcInput } from '../engine/llc'
import { Monitor, Slider,sliders, Telemetry, Theory, Toggle, Tuning, type LabProps } from '../components/LabControls'; import { PcbSchematic } from '../components/PcbSchematic'
import { channels,Oscilloscope } from '../components/Oscilloscope'; import { GainCurveChart } from '../components/GainCurveChart'
export function llcLab({state,update,reset,cause}:LabProps) {
  const {llc}=state, op=simulateLlc(llc), full=llc.topology==='full-bridge', halfOp=full?operatingPoint({...llc,topology:'half-bridge'}):op
  const fullOp=full?op:operatingPoint({...llc,topology:'full-bridge'}), adjust=(patch:Partial<LlcInput>)=>update({llc:{...llc,...patch}}), controls=sliders(llc,adjust)
  const tune=(fswKhz:number)=>adjust({fswKhz}), preset=(fswKhz:number,rLoadOhm=defaultLlc.rLoadOhm)=>update({llc:{...defaultLlc,topology:llc.topology,fswKhz,rLoadOhm}})
  const w=op.switching, period=w.at(-1)!.timeUs, commutation=-w[0].iResonant, required=2*150e-12*llc.vInDc/(deadTimeUs*1e-6)
  const compare=(p:typeof halfOp)=>(p.iPeak/Math.SQRT2).toFixed(2)+' A / '+p.loss.toFixed(1)+' W'
  return { canvas:<Monitor initial={['Vgs(Q1)','Vds(Q1)','Ir']} period={4000*100/llc.fswKhz} pcb={<PcbSchematic lab="llc" state={state} op={op}
        title={'LLC '+(full?'全桥':'半桥')+'谐振变换器'} action={<Toggle labels={['半桥 LLC','全桥 LLC']} selected={+full} change={i=>adjust({topology:i?'full-bridge':'half-bridge'})}/>}/>}
      scope={<Oscilloscope title="实时波形" info={llc.fswKhz+' kHz · '+op.phaseDeg.toFixed(1)+'°'} duration={period}
        unit="μs" linked zones={op.overlapZone} channels={channels(w,['Vgs(Q1)','vgsQ1'], ['Vds(Q1)','vdsQ1'], ['Ir','iResonant'],
          ['Vbulk','vBulk',{center:true,reference:llc.vInDc}], ['Vgs(Q2)','vgsQ2'], ['Vds(Q2)','vdsQ2'], ['Im','iMagnetizing'], ['Isec','iSecondary'],)}/>}
      chart={<GainCurveChart op={op} tune={tune}/>}/>, panel:<><Tuning cause={cause} reset={reset} presets={{ '谐振点 ZVS':()=>preset(100),'升压增益':()=>preset(85),
        '轻载上飘':()=>preset(210,2),'容性失谐':()=>preset(50), }}>{controls(['fswKhz','开关频率 fs',40,250,'kHz'], ['rLoadOhm','负载电阻 RL',0.08,2.5,'Ω',0.02,4])}
        <Slider label="电感比 k (Lm / Lr)" value={op.k} min={2} max={10} step={0.1} unit="" change={k=>adjust({lmUh:k*llc.lrUh})}/><details><summary>谐振腔与输入参数</summary>
          {controls(['vInDc','直流输入 Vin',340,420,'V'], ['turnsRatioN','变压器匝比 n',8,32,'',0.01])}
          <Slider label="谐振电感 Lr" min={25} max={55} value={llc.lrUh} unit="μH" change={lrUh=>adjust({lrUh,lmUh:lrUh*op.k})}/>{controls(['crNf','谐振电容 Cr',40,90,'nF',0.01])}
        </details></Tuning><Telemetry values={[['效率 η',op.efficiency.toFixed(1)+'%'],['电压增益 M',op.gain.toFixed(3)],
        ['开关状态',op.region==='light-load-drift'?'轻载上飘':op.zvs?'ZVS':op.phaseDeg<=0?'容性区':'硬开关']]}>
        <p>直流供电 {w[0].dcSupply.toFixed(2)} A（平均） · 输出 {op.vOut.toFixed(2)} V · {op.powerOut.toFixed(0)} W　换流 {commutation.toFixed(2)} A / 需 {required.toFixed(2)} A</p>
        <div className="comparison"><span>半桥 {compare(halfOp)}</span><span>全桥 {compare(fullOp)}</span></div><small>同匝比、同负载 · 谐振电流 RMS / 估算损耗</small></Telemetry>
      <Theory title="基波等效分析 · FHA" math="M=\frac{1}{\sqrt{[1+\frac{1}{k}(1-f_n^{-2})]^2+Q^2(f_n-f_n^{-1})^2}}"
        detail={<>次级按 2 mΩ 同步整流通路估算损耗。按 <TermTip id="FHA"/>，<TermTip id="fn"/> = fs / fr，<TermTip id="Q"/> = √(Lr / Cr) / Rac，<TermTip id="k"/> = Lm / Lr。
        {op.phaseDeg<=0?'电流超前，换流方向错误。':'电流滞后，还要校核换流电荷。'}要达到 <TermTip id="ZVS"/>，换流电流乘以死区时间应至少为 2 × <TermTip id="Coss"/> × Vin。当前需 {required.toFixed(2)} A。</>}
        description={<><TermTip id="LLC"/> 把直流变成高频交流，经变压器隔离后再整流。调节频率就能改变输出电压。</>}
        cycle={<>{full?'两对对角开关':'上下两只开关'}轮流给谐振腔加正、负电压。<TermTip id="死区时间"/>里，若电流能先把待开通管的 <TermTip id="Vds"/> 降到零，再升高 <TermTip id="Vgs"/>，就能实现 <TermTip id="ZVS"/>。</>}
        tip={<>从谐振点 {op.fr.toFixed(1)} kHz 附近慢慢调频。减小 <TermTip id="Lm"/> 能增加换流电流，也会让 <TermTip id="Id"/> 变大，增加导通损耗。</>}/></> } }
