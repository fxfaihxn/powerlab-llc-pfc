import { defaultPfc, simulatePfc, type PfcInput, type PfcMode } from '../engine/pfc'
import { Monitor, Slider, Telemetry, Theory, Toggle, Tuning, type LabProps } from '../components/LabControls'
import { PcbSchematic } from '../components/PcbSchematic'
import { Oscilloscope } from '../components/Oscilloscope'

const modes:PfcMode[]=['rectifier','boost-ccm','boost-crm','totem-pole']
const titles=['桥式整流 · 无 PFC','Boost PFC · CCM','Boost PFC · CrM','图腾柱无桥 PFC']
export function pfcLab({state,level,update,reset}:LabProps){
  const {pfc}=state
  const op=simulatePfc(pfc)
  const index=modes.indexOf(pfc.mode)
  const adjust=(patch:Partial<PfcInput>)=>update({pfc:{...pfc,...patch}})
  const preset=(mode:PfcMode,powerOut=1000)=>update({pfc:{...defaultPfc,mode,powerOut}})
  const baseline=pfc.mode==='boost-ccm'
  const reference=baseline?op:simulatePfc({...pfc,mode:'boost-ccm'})
  const delta=reference.powerIn-op.powerIn
  const w=op.waveforms,s=op.switching
  const duration=1000/pfc.freqLine
  return {
    canvas:<Monitor label={index?'开关周期':'母线纹波'}
      pcb={<PcbSchematic state={state} op={op} lab="pfc" level={level} title={titles[index]}
        action={<Toggle labels={['无 PFC','Boost CCM','Boost CrM','图腾柱']} selected={index} change={i=>adjust({mode:modes[i]})}/>}/>}
      scope={<Oscilloscope title="工频波形" duration={duration} unit="ms" info={pfc.freqLine+' Hz · PF '+op.pf.toFixed(3)}
        channels={[
          {label:'Vin',unit:'V',data:w.map(x=>x.vIn)},
          {label:'Iin',unit:'A',data:w.map(x=>x.iIn)},
          ...(index?[
            {label:'IL+',unit:'A',data:w.map(x=>x.iInductorEnvelopeHigh),enabled:false},
            {label:'IL−',unit:'A',data:w.map(x=>x.iInductorEnvelopeLow),enabled:false},
          ]:[]),
          {label:'Vbus',unit:'V',data:w.map(x=>x.vBusRipple),center:true,enabled:false},
        ]}/>}
      chart={index?<Oscilloscope title="开关周期" duration={s.at(-1)!.timeUs} unit="μs"
        info={(1000/s.at(-1)!.timeUs).toFixed(1)+' kHz · 45°'} channels={[
          {label:'IL',unit:'A',data:s.map(x=>x.iInductor)},
          {label:'IQ',unit:'A',data:s.map(x=>x.iSwitch)},
          {label:'ID',unit:'A',data:s.map(x=>x.iRectifier)},
        ]}/>:<Oscilloscope title="母线电压" duration={duration} unit="ms" info={2*pfc.freqLine+' Hz'}
          channels={[{label:'Vbus',unit:'V',center:true,data:w.map(x=>x.vBusRipple)}]}/>}/>,
    panel:<>
      <Tuning reset={reset} presets={{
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
        detail={['电容只在输入峰值附近充电，电流尖峰抬高 RMS。','CCM 指令下轻载可能进入断续模式，观察 IL 下包络。','CrM 每周期电流回到零，开关频率随工频相位改变。','省去整流桥两只二极管的导通压降，低压大电流时收益更高。'][index]}
        description={index?'让电流随着电压起伏，避免只在电压最高时集中取电。切换图腾柱，观察整流损耗。':'储能电容像水箱，只在电压高于水位时补充电荷，因此电流集中在波峰附近。'}/>
    </>
  }
}
