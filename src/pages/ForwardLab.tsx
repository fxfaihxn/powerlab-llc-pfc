import {Monitor,Slider,Telemetry,Theory,Tuning} from '../components/LabControls'
import {ForwardBoard} from '../components/IsolatedBoard'
import {Oscilloscope} from '../components/Oscilloscope'
import {defaultForward as defaults,simulateForward,type ForwardInput} from '../engine/forward'

export function forwardLab(p:ForwardInput,set:(p:ForwardInput)=>void){
  const change=(patch:Partial<ForwardInput>)=>set({...p,...patch})
  const op=simulateForward(p),s=op.switching
  const scope={syncPhase:true,duration:1000/p.fswKhz,unit:'μs',info:p.fswKhz+' kHz'}
  return {
    canvas:<Monitor initial={['Vgs(Q1)','Vds(Q1)']} scopeName="同步驱动" label="磁复位"
      pcb={<ForwardBoard op={op} vin={p.vInDc}/>}
      scope={<Oscilloscope {...scope} title="同步驱动" channels={[
        {label:'Vgs(Q1)',unit:'V',data:s.map(x=>x.vgsQ1)},
        {label:'Vgs(Q2)',unit:'V',data:s.map(x=>x.vgsQ2)},
        {label:'Vds(Q1)',unit:'V',data:s.map(x=>x.vdsQ1)},
        {label:'Vds(Q2)',unit:'V',data:s.map(x=>x.vdsQ2)},
        {label:'Vbulk',unit:'V',data:s.map(x=>x.vBulk),reference:p.vInDc,enabled:false}
      ]}/>}
      chart={<Oscilloscope {...scope} title="磁复位" channels={[
        {label:'Ipri',unit:'A',data:s.map(x=>x.iPri)},
        {label:'Ireset',unit:'A',data:s.map(x=>x.iReset)},
        {label:'ILout',unit:'A',data:s.map(x=>x.iLout)}
      ]}/>}/>,
    panel:<>
      <Tuning reset={()=>set(defaults)} presets={{
        '400V→12V 300W 额定':()=>set(defaults),
        '低压大占空比逼近 0.5':()=>set({...defaults,vInDc:292}),
        '轻载续流观察':()=>set({...defaults,powerOut:50,lOutUh:40}),
        '磁复位临界预警':()=>set({...defaults,vInDc:280})
      }}>
        <Slider label="输入 Vin" value={p.vInDc} min={200} max={420} unit="V" change={vInDc=>change({vInDc})}/>
        <Slider label="12V 额定负载" value={p.powerOut} min={50} max={600} step={10} unit="W" change={powerOut=>change({powerOut})}/>
        <Slider label="原副边匝比 n" value={p.turnsRatioN} min={8} max={16} unit=": 1" change={turnsRatioN=>change({turnsRatioN})}/>
        <Slider label="输出电感 Lo" value={p.lOutUh} min={40} max={300} step={5} unit="μH" change={lOutUh=>change({lOutUh})}/>
        <Slider label="励磁电感 Lm" value={p.lmUh} min={500} max={5000} step={50} unit="μH" change={lmUh=>change({lmUh})}/>
        <Slider label="开关频率" value={p.fswKhz} min={50} max={150} unit="kHz" change={fswKhz=>change({fswKhz})}/>
      </Tuning>
      <Telemetry values={[['输出电压',op.vOut.toFixed(2)+' V'],['实际占空比',(op.duty*100).toFixed(1)+'%'],['Vds 钳位',p.vInDc+' V']]}>
        <p>稳压所需 D = {op.requestedDuty.toFixed(3)} · 励磁回馈 {op.resetPower.toFixed(2)} W · 输出 {op.powerOut.toFixed(1)} W</p>
        {op.requestedDuty>op.duty&&<p role="alert" className="warn">{op.saturationWarning?'磁饱和预警 · 所需 D ≥ 0.5':'磁复位余量不足'}，已限至 0.495，输出低于 12 V。</p>}
      </Telemetry>
      <Theory title="同步传能与磁复位"
        math="\begin{aligned}V_o&=DV_{in}/n\\t_{reset}&=DT_s\lt (1-D)T_s\\V_{DS,max}&=V_{in},\quad D\lt 0.5\end{aligned}"
        description="像传送带直接送货，两管开通时就给负载传能。输出电感 Lo 像飞轮，在开关关断时维持电流。"
        cycle="① Q1、Q2 同开，D3 向 Lo 送电。② 两管同关，D1、D2 把励磁能量送回母线，D4 续流。③ 复位结束后原边截止，D4 继续续流。"
        tip="降输入电压，看占空比逐渐逼近一半。原边需要和开通一样长的时间复位，否则每周期都会留下磁通。"
        detail="等幅反向复位使两管 Vds 峰值各为 Vin。复位后按对称寄生电容分压，空档各约 Vin/2。闭环限制 D ≤ 0.495，保留至少 1% 周期的余量。负载按 12 V 额定功率折算为电阻，忽略二极管压降。"/>
    </>
  }
}
