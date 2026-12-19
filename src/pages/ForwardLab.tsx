import {tuning,Monitor,Telemetry,Theory,Tuning} from '../components/LabControls'; import {ForwardBoard} from '../components/IsolatedBoard'
import {channels,Oscilloscope} from '../components/Oscilloscope'; import {defaultForward as defaults,simulateForward,type ForwardInput} from '../engine/forward'
export function forwardLab(p:ForwardInput,set:(p:ForwardInput)=>void){
  const {controls,options}=tuning(p,set,defaults), op=simulateForward(p),s=op.switching
  const scope={syncPhase:true,duration:1000/p.fswKhz,unit:'μs',info:p.fswKhz+' kHz'}
  return { canvas:<Monitor initial={['Vgs(Q1)','Vds(Q1)']} pcb={<ForwardBoard op={op} vin={p.vInDc}/>}
      scope={<Oscilloscope {...scope} title="同步驱动" channels={channels(s,['Vgs(Q1)','vgsQ1'], ['Vgs(Q2)','vgsQ2'], ['Vds(Q1)','vdsQ1'], ['Vds(Q2)','vdsQ2'],
        ['Vbulk','vBulk',{reference:p.vInDc,enabled:false}])}/>} chart={<Oscilloscope {...scope} title="磁复位" channels={channels(s,['Ipri','iPri'], ['Ireset','iReset'],
        ['ILout','iLout'])}/>}/>,
    panel:<><Tuning {...options({ '400V→12V 300W 额定':{}, '低压大占空比逼近 0.5':{vInDc:292},
        '轻载续流观察':{powerOut:50,lOutUh:40}, '磁复位临界预警':{vInDc:280} })}>
        {controls(['vInDc','输入 Vin',200,420,'V'], ['powerOut','12V 额定负载',50,600,'W',10],
          ['turnsRatioN','原副边匝比 n',8,16,': 1'], ['lOutUh','输出电感 Lo',40,300,'μH',5], ['lmUh','励磁电感 Lm',500,5000,'μH',50], ['fswKhz','开关频率',50,150,'kHz'])}</Tuning>
      <Telemetry values={[['输出电压',op.vOut.toFixed(2)+' V'],['实际占空比',(op.duty*100).toFixed(1)+'%'],['Vds 钳位',p.vInDc+' V']]}>
        <p>稳压所需 D = {op.requestedDuty.toFixed(3)} · 励磁回馈 {op.resetPower.toFixed(2)} W · 输出 {op.powerOut.toFixed(1)} W</p>
        {op.requestedDuty>op.duty&&<p role="alert" className="warn">{op.saturationWarning?'磁饱和预警 · 所需 D ≥ 0.5':'磁复位余量不足'}，已限至 0.495，输出低于 12 V。</p>}</Telemetry>
      <Theory title="同步传能与磁复位" math="\begin{aligned}V_o&=DV_{in}/n\\t_{reset}&=DT_s\lt (1-D)T_s\\V_{DS,max}&=V_{in},\quad D\lt 0.5\end{aligned}"
        description="像传送带直接送货，两管开通时就给负载传能。输出电感 Lo 像飞轮，在开关关断时维持电流。" cycle="① Q1、Q2 同开，D3 向 Lo 送电。② 两管同关，D1、D2 把励磁能量送回母线，D4 续流。③ 复位结束后原边截止，D4 继续续流。"
        tip="降输入电压，看占空比逐渐逼近一半。原边需要和开通一样长的时间复位，否则每周期都会留下磁通。" detail="等幅反向复位使两管 Vds 峰值各为 Vin。复位后按对称寄生电容分压，空档各约 Vin/2。闭环限制 D ≤ 0.495，保留至少 1% 周期的余量。负载按 12 V 额定功率折算为电阻，忽略二极管压降。"/></> }
}
