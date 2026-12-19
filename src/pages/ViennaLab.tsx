import {tuning, Monitor, Telemetry, Theory, Toggle, Tuning } from '../components/LabControls'
import { channels,Oscilloscope } from '../components/Oscilloscope'; import { ViennaBoard } from '../components/RectifierBoard'
import { defaultVienna as defaults, simulateVienna, type ViennaInput } from '../engine/vienna'
export function viennaLab(p:ViennaInput,set:(p:ViennaInput)=>void){
  const {change,controls,options}=tuning(p,set,defaults), op=simulateVienna(p), w=op.waveforms, duration=1000/p.freqLine, half=p.vBusTarget/2
  const offsetPeak=Math.max(...w.map(x=>x.vNeutralOffset)), info=p.freqLine+' Hz · '+p.fswKhz+' kHz'
  const actions=<><Toggle labels={['中点失衡','平衡控制']} selected={+p.neutralBalance} change={i=>change({neutralBalance:!!i})}/>
    <Toggle labels={['50 Hz','60 Hz']} selected={+(p.freqLine===60)} change={i=>change({freqLine:i?60:50})}/></>
  const events:[number,string][]=Array.from({length:6},(_,i)=>[duration*i/6,'S'+(i+1)])
  return { canvas:<Monitor initial={['Va','Vb','Vc']} period={36000} defaultSpeed={0.35} pcb={<ViennaBoard p={p} actions={actions}/>}
      scope={<Oscilloscope syncPhase title="三相输入" unit="ms" duration={duration} info={info} events={events} channels={channels(w,['Va','va'],['Vb','vb'],['Vc','vc'],
          ['Ia','ia',{enabled:false}],['Ib','ib',{enabled:false}],['Ic','ic',{enabled:false}])}/>}
      chart={<Oscilloscope key={String(p.neutralBalance)} syncPhase title="三电平母线" duration={duration} unit="ms" info={info} channels={[
          {label:'Van',unit:'V',data:op.van,stepped:true}, ...channels(w,['ΔN','vNeutralOffset'], ['Vbus+','vBusPos',{reference:half}],
          ['Vbus−','vBusNeg',{reference:-half}])]}/>}/>,
    panel:<><Tuning {...options({ '380V 15kW 充电桩额定':{},
        '800V 高压平台':{vBusTarget:800,powerOut:25000,fswKhz:80}, '中点电位失衡演示':()=>change({neutralBalance:false}), '中点平衡控制开启':()=>change({neutralBalance:true}) })}>
        {controls(['vLineRms','线电压 RMS',300,440,'V'], ['powerOut','输出功率 Pout',3000,30000,'W',500], ['vBusTarget','分裂母线总压',650,900,'V',5], ['fswKhz','开关频率',20,100,'kHz'])}
      </Tuning><Telemetry values={[['功率因数 PF',op.pf.toFixed(3)],['THD',op.thd.toFixed(1)+'%'],['相电流 RMS',op.iRms.toFixed(1)+' A']]}>
        <p>中点峰值偏移 {offsetPeak.toFixed(1)} V · 单管峰值约 {(half+offsetPeak).toFixed(0)} V</p><small>理想同相正弦跟踪，未计开关纹波和电网畸变。</small></Telemetry><Theory title="三电平钳位"
        math="I_{rms}=\frac{P}{\sqrt{3}V_{LL}},\quad V_{\pm}=\pm\frac{V_{bus}}{2}-\Delta V_N" description="三相电流跟随各自相电压，相邻相错开 120°。上下电容分担母线电压，中点 N 提供第三个电平。"
        cycle="每 60° 有一相换向。双向开关闭合时桥臂接 N，断开后正电流走上二极管，负电流经下二极管返回。" tip="在 Van 上放大时基细节看 PWM，再关闭平衡控制。总电压不变，一只电容的电压升高，另一只降低。"
        detail="平衡时双向开关只承受半母线电压。二极管限制能量单向流动，不能回馈电网。每相只有一组中点开关，没有上下有源管同时导通的直通风险。失衡用偏置叠加三次谐波模拟，反馈抑制中点漂移。"/></> } }
