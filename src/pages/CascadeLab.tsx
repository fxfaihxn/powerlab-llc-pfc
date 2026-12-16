import { defaultCascade,simulateCascade } from '../engine/cascade'
import { Monitor, Slider, Telemetry, Theory, Toggle, Tuning, type LabProps } from '../components/LabControls'
import { PcbSchematic } from '../components/PcbSchematic'
import { Oscilloscope } from '../components/Oscilloscope'

export function cascadeLab({state,level,update,reset}:LabProps){
  const {pfc,sagVacRms,loadFactor}=state
  const op=simulateCascade(state)
  const w=op.waveforms
  const last=w.at(-1)!
  const pfcLoss=op.losses.pfcConduction+op.losses.pfcSwitching
  const ratio=100*pfcLoss/(pfcLoss+op.losses.llc)
  const events:[number,string][]=[]
  if(pfc.vacRms>sagVacRms)events.push([40,'跌落'])
  if(loadFactor!==1)events.push([100,'阶跃'])
  const base=Math.round(300/state.llc.rLoadOhm)
  return {
    canvas:<Monitor label="调频补偿"
      pcb={<PcbSchematic state={state} op={op} lab="cascade" level={level} title="两级串联 · AC / DC"
        action={<Toggle labels={['Boost CCM','图腾柱']} selected={+(pfc.mode==='totem-pole')}
          change={i=>update({pfc:{...pfc,mode:i?'totem-pole':'boost-ccm'}})}/>}/>}
      scope={<Oscilloscope title="母线稳压" info="V · 200 ms" duration={200} unit="ms" events={events} channels={[
        {label:'Vbus',unit:'V',center:true,data:w.map(x=>x.bus)},
        {label:'Vac',unit:'V',center:true,data:w.map(x=>x.vacRms)},
        {label:'Vout',unit:'V',center:true,data:w.map(x=>x.vOut),enabled:false},
      ]}/>}
      chart={<Oscilloscope title="LLC 自动补偿" info={last.fswKhz.toFixed(1)+' kHz'} duration={200} unit="ms" events={events}
        channels={[
          {label:'fs',unit:'kHz',center:true,data:w.map(x=>x.fswKhz)},
          {label:'Pout',unit:'W',center:true,data:w.map(x=>x.powerOut)},
          {label:'M',unit:'×',center:true,data:w.map(x=>x.gain),enabled:false},
        ]}/>}/>,
    panel:<>
      <Tuning reset={reset} presets={{
        '电网跌落 220→110V':()=>update({...defaultCascade,loadFactor:1}),
        '负载突增 20→100%':()=>update({...defaultCascade,sagVacRms:220,loadFactor:5,llc:{...defaultCascade.llc,rLoadOhm:15}}),
      }}>
        <Slider label="电网输入" min={85} max={265} value={pfc.vacRms} unit="V"
          change={vacRms=>update({pfc:{...pfc,vacRms},sagVacRms:Math.min(sagVacRms,vacRms)})}/>
        <Slider label="跌落后输入" min={85} max={pfc.vacRms} value={sagVacRms} unit="V" change={sagVacRms=>update({sagVacRms})}/>
        <Slider label="母线目标值" min={380} max={420} value={pfc.vBusTarget} unit="V" change={vBusTarget=>update({pfc:{...pfc,vBusTarget}})}/>
        <Slider label={'负载倍率 · 起始 '+base+'%'} min={1} max={base===20?5:2} step={0.05} value={loadFactor} unit="×" change={loadFactor=>update({loadFactor})}/>
      </Tuning>
      <Telemetry values={[['总效率',op.efficiency.toFixed(1)+'%'],['输出功率',op.powerOut.toFixed(0)+' W'],['输出电压',last.vOut.toFixed(2)+' V']]}>
        <p>母线 {Math.min(...w.map(x=>x.bus)).toFixed(1)} – {Math.max(...w.map(x=>x.bus)).toFixed(1)} V · 末段增益 {last.gain.toFixed(3)}</p>
        <div className="loss-bar"><div style={{width:ratio+'%'}}/></div>
        <div className="comparison"><span>PFC {pfcLoss.toFixed(1)} W · {ratio.toFixed(0)}%</span>
          <span>LLC {op.losses.llc.toFixed(1)} W · {(100-ratio).toFixed(0)}%</span></div>
      </Telemetry>
      <Theory level={level} title="能量平衡与级联效率" math="\eta=\eta_{PFC}\eta_{LLC},\quad E_{bus}=\frac12 CV_{bus}^2"
        description="母线电容先补充能量，PFC 随后调节输入功率。LLC 改变开关频率，让输出回到 48 V。"
        detail="40 ms 更新交流输入，100 ms 更新负载。母线前馈与输出反馈共同调频。效率按最后 50 ms 计算。"/>
    </>
  }
}
