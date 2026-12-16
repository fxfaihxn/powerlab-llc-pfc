import {TermTip} from '../components/TermTip'
import { defaultCascade,loadStepPreset,simulateCascade } from '../engine/cascade'
import { Monitor, Slider, Telemetry, Theory, Toggle, Tuning, type LabProps } from '../components/LabControls'
import { PcbSchematic } from '../components/PcbSchematic'
import { Oscilloscope } from '../components/Oscilloscope'

export function cascadeLab({state,level,update,reset,cause}:LabProps){
  const {pfc,sagVacRms,loadFactor}=state
  const op=simulateCascade(state)
  const w=op.waveforms
  const last=w.at(-1)!
  const pfcLoss=op.losses.pfcConduction+op.losses.pfcSwitching
  const ratio=100*pfcLoss/(pfcLoss+op.losses.llc)
  const events:[number,string][]=[]
  if(pfc.vacRms>sagVacRms)events.push([40,'跌落'])
  if(loadFactor!==1)events.push([100,'阶跃'])
  const base=Math.round(100*defaultCascade.llc.rLoadOhm/state.llc.rLoadOhm)
  return {
    canvas:<Monitor initial={['Vbulk','Vac']} period={6000} scopeName="母线稳压" label="调频补偿"
      pcb={<PcbSchematic state={state} op={op} lab="cascade" level={level} title="两级串联 · AC / DC"
        action={<Toggle labels={['Boost CCM','图腾柱']} selected={+(pfc.mode==='totem-pole')}
          change={i=>update({pfc:{...pfc,mode:i?'totem-pole':'boost-ccm'}})}/>}/>}
      scope={<Oscilloscope linked title="母线稳压" info="V · 200 ms" duration={op.durationMs} sampleStep={op.sampleMs} unit="ms" events={events} channels={[
        {label:'Vbulk',unit:'V',center:true,data:w.map(x=>x.bus)},
        {label:'Vac',unit:'V',center:true,data:w.map(x=>x.vacRms)},
        {label:'Vout',unit:'V',reference:state.targetVout,data:w.map(x=>x.vOut),enabled:false},
      ]}/>}
      chart={<Oscilloscope syncPhase title="调频补偿" info={last.fswKhz.toFixed(1)+' kHz'} duration={op.durationMs} sampleStep={op.sampleMs} unit="ms" events={events}
        channels={[
          {label:'fs',unit:'kHz',center:true,data:w.map(x=>x.fswKhz)},
          {label:'Pout',unit:'W',center:true,data:w.map(x=>x.powerOut)},
          {label:'M',unit:'×',center:true,data:w.map(x=>x.gain),enabled:false},
        ]}/>}/>,
    panel:<>
      <Tuning cause={cause} reset={reset} presets={{
        '电网跌落 220→110V':()=>update({...defaultCascade,loadFactor:1}),
        '负载突增 20→100%':()=>update(loadStepPreset),
      }}>
        <Slider label="电网输入" min={85} max={265} value={pfc.vacRms} unit="V"
          change={vacRms=>update({pfc:{...pfc,vacRms},sagVacRms:Math.min(sagVacRms,vacRms)})}/>
        <Slider label="跌落后输入" min={85} max={pfc.vacRms} value={sagVacRms} unit="V" change={sagVacRms=>update({sagVacRms})}/>
        <Slider label="母线目标值" min={380} max={420} value={pfc.vBusTarget} unit="V" change={vBusTarget=>update({pfc:{...pfc,vBusTarget}})}/>
        <Slider label={'负载 '+base+'% → '+Math.round(base*loadFactor)+'%'} min={base} max={base===20?100:200} step={base/20} value={Math.round(base*loadFactor)} unit="%" change={value=>update({loadFactor:value/base})}/>
      </Tuning>
      <Telemetry values={[['总效率',op.efficiency.toFixed(1)+'%'],['输出功率',op.powerOut.toFixed(0)+' W'],['输出电压均值',op.meanVout.toFixed(2)+' V']]}>
        <p><TermTip id="Vbulk"/> {Math.min(...w.map(x=>x.bus)).toFixed(1)} – {Math.max(...w.map(x=>x.bus)).toFixed(1)} V · 末段增益 {last.gain.toFixed(3)}</p>
        <p>末段母线误差 {op.busError.toFixed(3)} V · 输出误差 {op.outputError.toFixed(3)} V</p>
        <div className="loss-bar"><div style={{width:ratio+'%'}}/></div>
        <div className="comparison"><span>PFC {pfcLoss.toFixed(1)} W · {ratio.toFixed(0)}%</span>
          <span>LLC {op.losses.llc.toFixed(1)} W · {(100-ratio).toFixed(0)}%</span></div>
      </Telemetry>
      <Theory level={level} title="能量平衡与级联效率" math="\eta=\eta_{PFC}\eta_{LLC},\quad E_{bus}=\frac12 CV_{bus}^2"
        description={<><TermTip id="PFC"/> 从电网取电，<TermTip id="LLC"/> 把母线电压变成负载需要的 {state.targetVout} V。中间的大电容负责缓冲。</>}
        cycle={<>每个工频周期，输入功率有两次起伏。送来的能量多就充电，少就放电。后级跟着 <TermTip id="Vbulk"/> 的变化调频稳压。</>}
        tip={<>先单独试电网跌落，再试负载突增。看母线最低点和输出恢复过程，只看末段 <TermTip id="η"/> 会漏掉短时波动。</>}
        detail={<>40 ms 更新输入，100 ms 更新负载。母线前馈与输出反馈共同调频，工作在感性侧，频率上限 250 kHz。{w.some(x=>x.saturated)?'本次已触及调频边界，检查输出偏差。':'本次未触及调频边界。'}核算保持时间时只计 <TermTip id="Vbulk"/> 降到允许下限前释放的能量。<TermTip id="η"/> 按最后 50 ms 计算。</>}/>
    </>
  }
}
