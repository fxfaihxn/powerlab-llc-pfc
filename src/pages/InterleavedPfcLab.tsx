import {patchInput, Monitor, Slider, Telemetry, Theory, Toggle, Tuning } from '../components/LabControls'
import { Oscilloscope, type Channel } from '../components/Oscilloscope'
import { MultiBoard } from '../components/RectifierBoard'
import { defaultInterleavedPfc as defaults, simulateInterleavedPfc } from '../engine/interleavedPfc'
import { multiInputPair, type MultiInput } from './pfcSampling'

const modes=['ccm','crm','tcm'] as const
export function interleavedPfcLab(p:MultiInput,set:(p:MultiInput)=>void){
  const change=patchInput(p,set)
  const op=simulateInterleavedPfc(p)
  const s=op.switching
  const duration=1000/op.fswKhz
  const info=op.fswKhz.toFixed(1)+' kHz · '+p.phases+' 相'
  const currents:Channel[]=[
    {label:'IL1',unit:'A',data:s.map(x=>x.iL1)},
    {label:'IL2',unit:'A',data:s.map(x=>x.iL2)},
    ...(p.phases===3?[{label:'IL3',unit:'A',data:s.map(x=>x.iL3!)}]:[]),
    {label:'Itotal',unit:'A',data:s.map(x=>x.iTotal)}
  ]
  const volts:Channel[]=[
    {label:'Vgs1',unit:'V',data:s.map(x=>x.vgs1)},
    {label:'Vgs2',unit:'V',data:s.map(x=>x.vgs2)},
    {label:'Vbulk',unit:'V',reference:p.vBusTarget,data:s.map(x=>x.vBulk)},
    ...multiInputPair(p,op).map(channel=>({...channel,enabled:false}))
  ]
  const actions=<><Toggle labels={['CCM','CrM','TCM']} selected={modes.indexOf(p.mode)} change={i=>change({mode:modes[i]})}/>
    <Toggle labels={['正半周','负半周']} selected={+(p.acHalfCycle<0)} change={i=>change({acHalfCycle:i?-1:1})}/></>
  return {
    canvas:<Monitor initial={currents.map(c=>c.label)}
      pcb={<MultiBoard p={p} op={op} actions={actions}/>}
      scope={<Oscilloscope key={p.phases+p.mode} syncPhase title="交错电流" duration={duration} unit="μs" info={info} channels={currents}/>}
      chart={<Oscilloscope key={p.mode} syncPhase title="驱动与母线" duration={duration} unit="μs" info={info} channels={volts}/>}/>,
    panel:<>
      <Tuning reset={()=>set(defaults)} presets={{
        '2相 CCM 满载':()=>set(defaults),
        '2相 CrM 纹波对消':()=>set({...defaults,mode:'crm',vacRms:200}),
        '2相 TCM 负电流 ZVS':()=>set({...defaults,mode:'tcm',powerOut:1200,inductanceUh:70}),
        '3相 120° 6kW 大功率':()=>set({...defaults,phases:3,powerOut:6000})
      }}>
        <Toggle labels={['2 相 · 180°','3 相 · 120°']} selected={p.phases-2} change={i=>change({phases:i?3:2})}/>
        <Toggle labels={['50 Hz','60 Hz']} selected={+(p.freqLine===60)} change={i=>change({freqLine:i?60:50})}/>
        <Slider label="交流输入 Vac" min={85} max={265} value={p.vacRms} unit="V" change={vacRms=>change({vacRms})}/>
        <Slider label="输出功率 Pout" min={500} max={6000} step={100} value={p.powerOut} unit="W" change={powerOut=>change({powerOut})}/>
        <Slider label="母线目标值" min={380} max={420} value={p.vBusTarget} unit="V" change={vBusTarget=>change({vBusTarget})}/>
        <Slider label="电感 L" min={30} max={300} step={5} value={p.inductanceUh} unit="μH" change={inductanceUh=>change({inductanceUh})}/>
        <Slider label="CCM 设定频率" min={40} max={200} value={p.fswKhz} unit="kHz" change={fswKhz=>change({fswKhz})}/>
      </Tuning>
      <Telemetry values={[['估算效率',op.efficiency.toFixed(2)+'%'],['纹波对消率',op.cancellationPct.toFixed(1)+'%'],
        [p.phases+' 相 · 开通',op.zvsAchieved?'ZVS':p.mode==='crm'?'ZCS':'硬开关']]}>
        <p>单相 ΔIL {op.phaseRipple.toFixed(2)} A · 合计 ΔI {op.totalRipple.toFixed(2)} A · 谷值 {op.valley.toFixed(2)} A</p>
        <p>实际 {op.fswKhz.toFixed(1)} kHz · {p.mode!=='ccm'?'谷值控制变频':op.fswKhz>p.fswKhz+0.01?'轻载提频保持连续':'固定频率'} · 同工况 CCM {op.ccmEfficiency.toFixed(2)}%</p>
      </Telemetry>
      <Theory title="交错与软开关"
        math="K=1-\frac{\Delta I_{total}}{N\Delta I_L},\quad \tfrac12LI_{neg}^2\ge\tfrac12C_{oss}V_{bus}^2"
        description="几路电感轮流储能。一路电流上升时，另一路正在下降，输入端只看到它们的和。"
        cycle={<>{p.mode==='ccm'?'CCM 谷值保持为正，换相时仍有电流。':p.mode==='crm'?'CrM 谷值刚好到零，此时开通实现 ZCS，理想情况下无反向恢复。':'TCM 让电流短暂反向，先给开关输出电容放电，再以零电压开通。'}负半周慢管换向，IL 按整流方向计。</>}
        tip={p.phases===2?'试试 CrM 预设，再改变 Vac。占空比恰为一半时，两条斜坡完全抵消。':'试试把母线调到 390 V，交流输入调到 260 V 或 130 V。D 为 1/3 或 2/3 时，三路理想电感纹波相互抵消。'}
        detail="各相延迟 360°/N。CCM 谷值至少保留均值的 5%，CrM 过零开通，TCM 以等效 200 pF 和 15% 反向电流裕量覆盖设定范围。ZVS 为理想能量判据，实际还需校核死区时间。效率按示例导阻与开关能量估算。"/>
    </>
  }
}
