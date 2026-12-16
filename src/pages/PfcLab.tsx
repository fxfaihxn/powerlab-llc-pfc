import {TermTip} from '../components/TermTip'
import { useLayoutEffect, useRef } from 'react'
import { useProbes } from '../components/Microscope'
import { defaultPfc, simulatePfc, type PfcInput, type PfcMode } from '../engine/pfc'
import { Monitor, Slider, Telemetry, Theory, Toggle, Tuning, type LabProps } from '../components/LabControls'
import { PcbSchematic } from '../components/PcbSchematic'
import { Oscilloscope, type Channel } from '../components/Oscilloscope'

const modes:PfcMode[]=['rectifier','boost-ccm','boost-crm','totem-pole']
const titles=['桥式整流 · 无 PFC','Boost PFC · CCM','Boost PFC · CrM','图腾柱无桥 PFC']
export function lineBusChannel(pfc:PfcInput,op:ReturnType<typeof simulatePfc>):Channel{
  // vBusRipple is the absolute capacitor voltage in both bridge and active models.
  // Only the display reference changes, never the sampled voltages.
  const reference=pfc.mode==='rectifier' ? (op.minBus+op.maxBus)/2 : pfc.vBusTarget
  return {label:'Vbulk',unit:'V',data:op.waveforms.map(x=>x.vBusRipple),reference,enabled:false}
}

function SyncPfcChannels({mode}:{mode:PfcMode}){
  const {active,choose}=useProbes()
  const previous=useRef(mode)
  useLayoutEffect(()=>{
    if(previous.current===mode)return
    const wasPassive=previous.current==='rectifier'
    previous.current=mode
    const totem=mode==='totem-pole'
    if(wasPassive){
      choose(totem?['Vgs(Ql)','Vds(Ql)','IL']:['Vgs(Q1)','Vds(Q1)','IL'])
      return
    }
    const mapped=active.map(label=>label.replace(/Q[1hl]/,totem?'Ql':'Q1'))
    const available=mode==='rectifier'?mapped.filter(label=>['Vbulk','Vin','Iin'].includes(label)):mapped
    choose(available.length?[...new Set(available)]:['Vbulk','Iin'])
  },[mode,active,choose])
  return null
}

export function pfcLab({state,level,update,reset,cause,half,setHalf}:LabProps){
  const {pfc}=state
  const op=simulatePfc(pfc,half)
  const index=modes.indexOf(pfc.mode)
  const adjust=(patch:Partial<PfcInput>)=>update({pfc:{...pfc,...patch}})
  const preset=(mode:PfcMode,powerOut=1000)=>update({pfc:{...defaultPfc,mode,powerOut}})
  const baseline=pfc.mode==='boost-ccm'
  const reference=baseline?op:simulatePfc({...pfc,mode:'boost-ccm'})
  const delta=reference.powerIn-op.powerIn
  const w=op.waveforms,s=op.switching
  const duration=w.at(-1)!.timeMs
  return {
    canvas:<Monitor scopeName={index?'开关周期':'整流脉冲'} label="工频波形"
      period={index?Math.max(1800,Math.min(9000,400000/op.ref.fswKhz)):6000}
      initial={index===3?['Vgs(Ql)','Vds(Ql)','IL']:index?['Vgs(Q1)','Vds(Q1)','IL']:['Vbulk','Iin']}
      pcb={<PcbSchematic state={state} op={op} lab="pfc" half={half} setHalf={setHalf} level={level} title={titles[index]}
        action={<Toggle labels={['无 PFC','Boost CCM','Boost CrM','图腾柱']} selected={index} change={i=>adjust({mode:modes[i]})}/>}/>}
      scope={<><SyncPfcChannels mode={pfc.mode}/><Oscilloscope key={pfc.mode} linked title={index?'开关周期':'整流脉冲'} duration={index?s.at(-1)!.timeUs:duration}
        unit={index?'μs':'ms'} info={index?op.ref.fswKhz.toFixed(1)+' kHz · 工频 '+(half===1?'45°':'225°'):'无 PFC'}
        channels={[
          ...(index===3?[
            {label:'Vgs(Ql)',unit:'V',data:s.map(x=>x.vgsQl)},
            {label:'Vds(Ql)',unit:'V',data:s.map(x=>x.vdsQl)},
            {label:'Vgs(Qh)',unit:'V',data:s.map(x=>x.vgsQh)},
            {label:'Vds(Qh)',unit:'V',data:s.map(x=>x.vdsQh)},
          ]:index?[
            {label:'Vgs(Q1)',unit:'V',data:s.map(x=>x.vgsQ1)},
            {label:'Vds(Q1)',unit:'V',data:s.map(x=>x.vdsQ1)},
          ]:[]),
          ...(index?[{label:'IL',unit:'A',data:s.map(x=>x.inductorBranch)},
            {label:'IQ',unit:'A',data:s.map(x=>x.iSwitch)},
            {label:'ID',unit:'A',data:s.map(x=>x.iRectifier)}]:[]),
          {label:'Vbulk',unit:'V',center:true,reference:index?pfc.vBusTarget:(op.minBus+op.maxBus)/2,data:s.map(x=>x.vBulk)},
          {label:'Vin',unit:'V',data:s.map(x=>x.vIn)},
          {label:'Iin',unit:'A',data:s.map(x=>x.iIn)},
        ]}/></>}
      chart={<Oscilloscope key={index===0?'passive':'active'} syncPhase={!index} events={index?[[duration*(half===1?1:5)/8,half===1?'45°':'225°']]:[]} title="工频波形" duration={duration} unit="ms" info={pfc.freqLine+' Hz · PF '+op.pf.toFixed(3)}
        channels={[
          {label:'Vin',unit:'V',data:w.map(x=>x.vIn)},
          {label:'Iin',unit:'A',data:w.map(x=>x.iIn)},
          ...(index?[
            {label:'IL+',unit:'A',data:w.map(x=>x.iInductorEnvelopeHigh),enabled:false},
            {label:'IL−',unit:'A',data:w.map(x=>x.iInductorEnvelopeLow),enabled:false},
          ]:[]),
          lineBusChannel(pfc,op),
        ]}/>}
      />,
    panel:<>
      <Tuning cause={cause} reset={reset} presets={{
        '无 PFC 畸变':()=>preset('rectifier'),'220V 满载':()=>preset('boost-ccm',3000),
        'CrM 临界':()=>preset('boost-crm'),'图腾柱高效':()=>preset('totem-pole'),
      }}>
        <Slider label="交流输入 Vac" min={85} max={265} value={pfc.vacRms} unit="V" change={vacRms=>adjust({vacRms})}/>
        <Slider label="输出功率 Pout" min={100} max={3000} step={50} value={pfc.powerOut} unit="W" change={powerOut=>adjust({powerOut})}/>
        {index!==0&&<Slider label="母线目标值" min={380} max={420} value={pfc.vBusTarget} unit="V" change={vBusTarget=>adjust({vBusTarget})}/>}
        <details><summary>电网与开关参数</summary>
          <Toggle labels={['50 Hz','60 Hz']} selected={+(pfc.freqLine===60)} change={i=>adjust({freqLine:i?60:50})}/>
          {index!==0&&<Slider label="电感 L" min={50} max={1000} step={10} value={pfc.inductanceUh} unit="μH" change={inductanceUh=>adjust({inductanceUh})}/>}
          {(index===1||index===3)&&<Slider label="开关频率" min={40} max={250} value={pfc.fswKhz} unit="kHz" change={fswKhz=>adjust({fswKhz})}/>}
        </details>
      </Tuning>
      <Telemetry values={[['效率 η',op.efficiency.toFixed(2)+'%'],['THD',op.thd.toFixed(1)+'%'],['功率因数 PF',op.pf.toFixed(4)]]}>
        <p>ΔVbus {op.deltaVBus.toFixed(2)} V　Ipk {op.iPeak.toFixed(1)} A　ΔIL {op.deltaIL.toFixed(2)} A</p>
        <p>{baseline?'基准方案 · 传统桥式 Boost PFC 参考工况':
          index?'较桥式 Boost CCM '+(delta>=0?'节省 ':'增加 ')+Math.abs(delta).toFixed(2)+' W · 效率差 '+(op.efficiency-reference.efficiency).toFixed(2)+' 个百分点':'未升压 · 母线峰值 '+op.maxBus.toFixed(1)+' V'}</p>
      </Telemetry>
      <Theory level={level} title="功率因数与谐波"
        math="PF=\frac{P_{in}}{V_{rms} I_{rms}},\quad THD=\frac{\sqrt{\sum_{n\ge2} I_n^2}}{I_1}"
        detail={<>{['电容只在输入峰值附近充电，电流尖峰抬高 RMS。','CCM 指令下轻载可能进入断续模式，观察 IL 下包络。','CrM 每周期电流回到零，开关频率随工频相位改变。','省去整流桥两只二极管的导通压降，低压大电流时收益更高。'][index]} 比较 <TermTip id="THD"/> 时使用同一工频周期，I₁ 为基波有效值。{index!==0&&<>升压目标需超过交流峰值 {(pfc.vacRms*Math.SQRT2).toFixed(1)} V，低线满载还要校核峰值电流。</>}</>}
        description={index?<><TermTip id="PFC"/> 让输入电流跟着电网电压起伏，同时把 <TermTip id="Vbulk"/> 稳在目标附近。</>:<>整流桥把交流变成单向脉冲，电容靠储存的能量维持 <TermTip id="Vbulk"/>。</>}
        cycle={index?<>{index===3?<><TermTip id="图腾柱"/> 的慢桥臂选方向，快桥臂交替储能和送电。</>:<>看 <TermTip id="Vgs"/>，高电平时开关导通，电感储能。关断时电感通过 D5 给母线送电。</>}{index===2&&<>在 <TermTip id="CrM"/> 下，IL 刚回零就重新储能。</>}</>:<>输入电压绝对值足够高时，一对二极管导通补电。波峰过后整流桥截止，电容继续供电。</>}
        tip={index?<>固定输出功率，切换拓扑看 <TermTip id="PF"/> 和 <TermTip id="THD"/>。电流越接近同相正弦越好，PF 高也要单独看效率。</>:<>拉高功率看充电脉冲。电流集中在波峰附近，即使电压很平稳，<TermTip id="THD"/> 也可能很高。</>}/>
    </>
  }
}
