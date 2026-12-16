import {Monitor,Slider,Telemetry,Theory,Tuning} from '../components/LabControls'
import {FlybackBoard} from '../components/IsolatedBoard'
import {Oscilloscope} from '../components/Oscilloscope'
import {defaultFlyback as defaults,simulateFlyback,type FlybackInput} from '../engine/flyback'

export function flybackLab(p:FlybackInput,set:(p:FlybackInput)=>void){
  const change=(patch:Partial<FlybackInput>)=>set({...p,...patch})
  const op=simulateFlyback(p),s=op.switching
  const duration=1000/p.fswKhz
  const scope={syncPhase:true,duration,unit:'μs',info:p.fswKhz+' kHz · '+op.mode}
  return {
    canvas:<Monitor slowWindow={{start:op.duty,width:op.clampTime}} initial={['Vds(Q1)','Vgs(Q1)']} pcb={<FlybackBoard op={op} vin={p.vInDc} power={p.powerOut}/>}
      label="绕组电流" scopeName="开关应力"
      scope={<Oscilloscope {...scope} title="开关应力" channels={[
        {label:'Vds(Q1)',unit:'V',data:s.map(x=>x.vdsQ1)},
        {label:'Vgs(Q1)',unit:'V',data:s.map(x=>x.vgsQ1)},
        {label:'Vbulk',unit:'V',reference:p.vInDc,data:s.map(x=>x.vBulk),enabled:false}
      ]}/>}
      chart={<Oscilloscope {...scope} title="绕组电流" channels={[
        {label:'Ipri',unit:'A',data:s.map(x=>x.iPri)},
        {label:'Isec',unit:'A',data:s.map(x=>x.iSec)}
      ]}/>}/>,
    panel:<>
      <Tuning reset={()=>set(defaults)} presets={{
        'CCM 满载 65W':()=>set(defaults),
        'DCM 轻载振铃':()=>set({...defaults,powerOut:10}),
        '大漏感高尖峰警告':()=>set({...defaults,llkUh:35,rcdClampV:320}),
        '低压 120V 输入大占空比':()=>set({...defaults,vInDc:120})
      }}>
        <Slider label="输入 Vin" value={p.vInDc} min={100} max={420} unit="V" change={vInDc=>change({vInDc})}/>
        <Slider label="输出功率" value={p.powerOut} min={10} max={150} unit="W" change={powerOut=>change({powerOut})}/>
        <Slider label="原副边匝比 n" value={p.turnsRatioN} min={4} max={12} unit=": 1" change={turnsRatioN=>change({turnsRatioN})}/>
        <Slider label="励磁电感 Lm" value={p.lmUh} min={200} max={2000} step={10} unit="μH" change={lmUh=>change({lmUh})}/>
        <Slider label="漏感 Llk" value={p.llkUh} min={0} max={40} step={0.5} unit="μH" change={llkUh=>change({llkUh})}/>
        <Slider label="RCD 钳位（对 Vin）" value={p.rcdClampV} min={155} max={350} step={5} unit="V" change={rcdClampV=>change({rcdClampV})}/>
        <Slider label="开关频率" value={p.fswKhz} min={40} max={150} unit="kHz" change={fswKhz=>change({fswKhz})}/>
      </Tuning>
      <Telemetry values={[[op.mode+' · D',(op.duty*100).toFixed(1)+'%'],['Vds 峰值',op.vdsPeak.toFixed(0)+' V'],['原边峰值',op.peak.toFixed(2)+' A']]}>
        <p>反射平台 {p.vInDc+op.vOr} V · 漏感尖峰 +{op.vSpike.toFixed(1)} V · 输出 12 V</p>
        {op.vdsPeak>=600&&<p className="warn" role="alert">高尖峰警告 · 峰值达到 600 V 教学警戒线，请核对器件耐压裕量。</p>}
      </Telemetry>
      <Theory title="先储能，再释放"
        math="\begin{aligned} V_{or}&=n(V_o+V_f)\\ D_{CCM}&\approx V_{or}/(V_{in}+V_{or})\\ V_{DS,pk}&=V_{in}+V_{or}+V_{spike}\end{aligned}"
        description="像先压紧弹簧再松手。磁芯气隙储存能量，原副边分时工作。圆点标出两绕组的同名端。"
        cycle="Q1 开通时 D1 反偏，Co 单独供电。关断时 RCD 吸收漏感能量，D1 接手供电。DCM 中磁能提前释放完，剩余时间两侧截止。"
        tip="试试轻载预设并点「振铃」。Vds 从反射平台回落，在 Vin 附近摆动。增大漏感则主要抬高关断尖峰。"
        detail="按 Vf = 0.5 V 计算反射电压。DCM 每周期传递 ½Lm Ipk²，谷值升至正值即进入 CCM。以 500 pF 等效漏极电容估算漏感尖峰，RCD 限制相对输入母线的电压。振铃为阻尼近似，稳压计算忽略钳位损耗。"/>
    </>
  }
}
