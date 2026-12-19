import {tuning,Monitor,Telemetry,Theory,Tuning} from '../components/LabControls'; import {FlybackBoard} from '../components/IsolatedBoard'
import {channels,Oscilloscope} from '../components/Oscilloscope'; import {defaultFlyback as defaults,simulateFlyback,type FlybackInput} from '../engine/flyback'
export function flybackLab(p:FlybackInput,set:(p:FlybackInput)=>void){
  const {controls,options}=tuning(p,set,defaults), op=simulateFlyback(p),s=op.switching, duration=1000/p.fswKhz
  const scope={syncPhase:true,duration,unit:'μs',info:p.fswKhz+' kHz · '+op.mode}
  return { canvas:<Monitor slowWindow={{start:op.duty,width:op.clampTime}} initial={['Vds(Q1)','Vgs(Q1)']} pcb={<FlybackBoard op={op} vin={p.vInDc} power={p.powerOut}/>}
      scope={<Oscilloscope {...scope} title="开关应力" channels={channels(s,['Vds(Q1)','vdsQ1'], ['Vgs(Q1)','vgsQ1'], ['Vbulk','vBulk',{reference:p.vInDc,enabled:false}])}/>}
      chart={<Oscilloscope {...scope} title="绕组电流" channels={channels(s,['Ipri','iPri'], ['Isec','iSec'])}/>}/>, panel:<>
      <Tuning {...options({ 'CCM 满载 65W':{}, 'DCM 轻载振铃':{powerOut:10}, '大漏感高尖峰警告':{llkUh:35,rcdClampV:320},
        '低压 120V 输入大占空比':{vInDc:120} })}>
        {controls(['vInDc','输入 Vin',100,420,'V'], ['powerOut','输出功率',10,150,'W'], ['turnsRatioN','原副边匝比 n',4,12,': 1'],
          ['lmUh','励磁电感 Lm',200,2000,'μH',10], ['llkUh','漏感 Llk',0,40,'μH',0.5], ['rcdClampV','RCD 钳位（对 Vin）',155,350,'V',5], ['fswKhz','开关频率',40,150,'kHz'])}</Tuning>
      <Telemetry values={[[op.mode+' · D',(op.duty*100).toFixed(1)+'%'],['Vds 峰值',op.vdsPeak.toFixed(0)+' V'],['原边峰值',op.peak.toFixed(2)+' A']]}>
        <p>反射平台 {p.vInDc+op.vOr} V · 漏感尖峰 +{op.vSpike.toFixed(1)} V · 输出 12 V</p>{op.vdsPeak>=600&&<p className="warn" role="alert">高尖峰警告 · 峰值达到 600 V 警戒线，请核对器件耐压裕量。</p>}
      </Telemetry><Theory title="先储能，再释放" math="\begin{aligned} V_{or}&=n(V_o+V_f)\\ D_{CCM}&\approx V_{or}/(V_{in}+V_{or})\\ V_{DS,pk}&=V_{in}+V_{or}+V_{spike}\end{aligned}"
        description="像先压紧弹簧再松手。磁芯气隙储存能量，原副边分时工作。圆点标出两绕组的同名端。" cycle="Q1 开通时 D1 反偏，Co 单独供电。关断时 RCD 吸收漏感能量，D1 接手供电。DCM 中磁能提前释放完，剩余时间两侧截止。"
        tip="试试轻载预设并点「振铃」。Vds 从反射平台回落，在 Vin 附近摆动。增大漏感则主要抬高关断尖峰。"
        detail="按 Vf = 0.5 V 计算反射电压。DCM 每周期传递 ½Lm Ipk²，谷值升至正值即进入 CCM。以 500 pF 等效漏极电容估算漏感尖峰，RCD 限制相对输入母线的电压。振铃为阻尼近似，稳压计算忽略钳位损耗。"/></> } }
