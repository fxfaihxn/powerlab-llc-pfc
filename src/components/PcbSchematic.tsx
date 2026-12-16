import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircuitBoard, Pause, Play, X } from 'lucide-react'
import { Formula } from './Formula'
import type { Level } from './LayoutShell'
import type { simulateLlc } from '../engine/llc'
import type { simulatePfc } from '../engine/pfc'
import type { simulateCascade } from '../engine/cascade'
import type { LabState } from '../engine/missions'

type Model = {lab:'llc', op:ReturnType<typeof simulateLlc>} |
  {lab:'pfc', op:ReturnType<typeof simulatePfc>} |
  {lab:'cascade', op:ReturnType<typeof simulateCascade>}
type Props = Model & {state:LabState, level:Level, title:string, action?:ReactNode}

const tips = {
  Lr:['谐振电感 Lr','像飞轮一样存储能量，限制电流变化。','f_r=1/(2\\pi\\sqrt{L_rC_r})'],
  Cr:['谐振电容 Cr','与电感轮流储能，并隔断直流分量。','Z_C=1/(j\\omega C_r)'],
  Lm:['励磁电感 Lm','建立磁通，换流时也能为开关电容提供电荷。','k=L_m/L_r,\\quad f_m=f_r/\\sqrt{1+k}'],
  L:['Boost 电感','开关接通时储能，关断时向母线释放能量。','\\Delta I_L=|v_{in}|D/(Lf_s)'],
  Q:['功率开关','像高速阀门一样交替导通，控制能量流向。','P_{cond}=I_{rms}^2R_{DS(on)}'],
  HF:['高频桥臂 · GaN / SiC','两个开关交替工作，电流绕过传统整流桥。','P_{bridge}\\approx 2V_F\\langle|i_{in}|\\rangle'],
  C:['母线电容','储能缓冲池，平滑两倍工频的功率起伏。','E=CV^2/2'],
  D:['整流二极管','像单向阀，让电流沿指定方向流动。','P_D\\approx V_F I_{avg}'],
  T:['隔离变压器','用磁场传递能量，并按匝数比例变压。','n=N_p/N_s=V_p/V_s'],
  PFC:['功率因数校正','让输入电流跟随电网电压，减小谐波。','PF=P_{in}/(V_{rms}I_{rms})'],
  LLC:['隔离谐振级','调节开关频率，抵消母线电压的波动。','V_o=MV_{bus}/(2n)'],
}
type Part=keyof typeof tips
type Open=(id:Part)=>void
function Hit({x,y,id,open,w=104,h=100}:{x:number,y:number,id:Part,open:Open,w?:number,h?:number}) {
  return <rect x={x-w/2} y={y-h/2} width={w} height={h} rx="8" role="button" tabIndex={0}
    aria-label={tips[id][0]} className="hit" onClick={()=>open(id)}
    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(id)}}}/>
}

function Wire({d,flow,gold=false}:{d:string,flow?:string,gold?:boolean}){
  return <g className={gold?'gold':'copper'}>
    <path d={d}/>
    {flow && <path className="particles" data-flow={flow} d={d}/>}
  </g>
}
function Node({x,y}:{x:number,y:number}){
  return <circle cx={x} cy={y} r="4" fill="currentColor" stroke="none"/>
}
function Diode({x,y,angle=0}:{x:number,y:number,angle?:number}){
  return <g transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d="M-10 -12L10 0L-10 12Z" fill="currentColor"/><path d="M11 -14V14"/>
  </g>
}
function Source({x,y,dc=false}:{x:number,y:number,dc?:boolean}){
  return <g transform={`translate(${x} ${y})`}>
    <circle r="24" fill="#101b28"/>
    <path d={dc?'M-7 -8H7M0 -15V-1M-7 10H7':'M-17 0q8-24 17 0t17 0'}/>
  </g>
}
function Leg({x,start=1,open,hf=false}:{x:number,start?:number,open:Open,hf?:boolean}){
  return <g transform={`translate(${x} 0)`}>
    <Wire d="M0 46V80H-17V126H0V160" flow={'q'+start}/>
    <Wire d="M0 160V194H-17V240H0V274" flow={'q'+(start+1)}/>
    {[103,217].map((y,i)=><g key={y} transform={`translate(0 ${y})`}>
      <path d="M-24 -22V22M-24 0H-42M0 -32H19V32H0"/>
      <Diode x={19} y={0} angle={-90}/>
      <circle cx="-44" r="4" stroke="var(--gold)"/>
      <text x={start===3?-26:55} y={start===3?-30:6}>Q{start+i}</text>
      <Hit x={start===3?-6:6} y={0} open={open} id={hf?'HF':'Q'} w={106}/>
    </g>)}
    <Node x={0} y={160}/>
  </g>
}
function Load({open,top=65,bottom=266}:{open:Open,top?:number,bottom?:number}){
  const mid=(top+bottom)/2
  return <>
    <Wire d={`M708 ${top}V${mid-7}M708 ${mid+7}V${bottom}`} flow="cap"/>
    <Wire d={`M800 ${top}V${bottom}`} flow="load"/>
    <path d={`M686 ${mid-7}h44M686 ${mid+7}h44`}/>
    <rect x="789" y={mid-34} width="22" height="68" fill="#182b38"/>
    <text x="753" y={mid+6}>C</text><text x="834" y={mid+6}>R</text>
    <Node x={708} y={top}/><Node x={708} y={bottom}/>
    <Hit x={708} y={mid} id="C" open={open}/>
  </>
}
const coil='a10 10 0 0 1 20 0 10 10 0 0 1 20 0 10 10 0 0 1 20 0 10 10 0 0 1 20 0'
function Resonant({full,open}:{full:boolean,open:Open}){
  return <>
    <Wire d={'M53 160V46H210M210 274H53V160'} flow="supply"/>
    <Source x={53} y={160} dc/>
    <Leg x={210} open={open}/>
    {full && <>
      <Leg x={115} start={3} open={open}/>
      <Node x={115} y={46}/><Node x={115} y={274}/>
    </>}
    <Wire d="M210 160H268" flow="tank"/>
    <Wire d={'M268 160'+coil+'H372M386 160H434'} flow="tank" gold/>
    <path d="M372 141V179M386 141V179" stroke="var(--gold)"/>
    <text x="307" y="130">Lr</text><text x="380" y="130">Cr</text>
    <Hit x={301} y={140} id="Lr" open={open} w={86}/><Hit x={385} y={135} id="Cr" open={open} w={82} h={90}/>
    <Wire d="M434 160V180q-27 10 0 20-27 10 0 20-27 10 0 20V274" flow="mag" gold/>
    <text x="384" y="221">Lm</text><Hit x={407} y={227} id="Lm" open={open} w={110} h={94}/>
    <Wire d="M434 160H490V178q-28 10 0 20-28 10 0 20-28 10 0 20-28 10 0 20V274H434" flow="primary" gold/>
    <Wire d={full?'M434 274H269V305H157V284q17-10 0-20V160H115':'M434 274H210'} flow="tank"/>
    <Node x={434} y={160}/><Node x={434} y={274}/>
    <path d="M512 171V265M521 171V265"/>
    <Node x={476} y={168}/><Node x={556} y={168}/>
    <text x="517" y="133">T₁</text>
    <Wire d="M543 218q28-10 0-20 28-10 0-20V96H651V169" flow="d1"/>
    <Wire d="M543 218q28 10 0 20 28 10 0 20H651V169" flow="d2"/>
    <Wire d="M651 169H676V96H800" flow="load"/>
    <Wire d="M800 295H595V268q-17-10 0-20V218H543" flow="load"/>
    <Hit x={515} y={189} id="T" open={open} w={106} h={160}/>
    <Node x={543} y={218}/><Node x={651} y={169}/>
    <Diode x={621} y={96}/><Diode x={621} y={258}/>
    <Hit x={621} y={96} id="D" open={open}/><Hit x={621} y={258} id="D" open={open}/>
    <Load open={open} top={96} bottom={295}/>
  </>
}

function FrontEnd({open,passive,totem}:{open:Open,passive:boolean,totem:boolean}){
  return <>
    <Source x={55} y={160}/>
    {totem?<>
      <Wire d={'M55 136V86H154'+coil+'H277V160H349'} flow="line" gold/>
      <Wire d="M511 160H431V264q-16 10 0 20V295H55V184" flow="line"/>
      <Wire d="M349 46H800M800 274H349" flow="out"/>
      <Leg x={349} open={open} hf/><Leg x={511} start={3} open={open}/>
      <text x="194" y="59">L</text>
      <text x="328" y="29">GaN / SiC</text><text x="530" y="29">50 / 60 Hz</text>
      <Hit x={194} y={86} id="L" open={open} w={100}/>
    </>:<>
      <Wire d="M55 136V106H106V160H142M302 160H332V296H55V184" flow="line"/>
      <Wire d="M142 160L222 80M222 240L302 160" flow="pos"/>
      <Wire d="M302 160L222 80M222 240L142 160" flow="neg"/>
      <Diode x={182} y={120} angle={-45}/><Diode x={262} y={200} angle={-45}/>
      <Diode x={262} y={120} angle={-135}/><Diode x={182} y={200} angle={-135}/>
      <Hit x={222} y={160} id="D" open={open} w={154} h={164}/>
      <text x={222} y={166}>AC</text>
        <Wire d="M800 266H490" flow="out"/>
        <Wire d="M490 266H343q-11-18-22 0H222V240" flow={passive?'out':'ind'}/>
      {passive?<>
        <Wire d="M222 80V65H800" flow="out"/>
        <path stroke="var(--color-alarm)" d="M380 179h40l8-64 10 64h80l10 64 9-64h70"/>
        <text x="490" y="145">尖峰电流</text>
      </>:<>
        <Wire d={'M222 80V65H365'+coil+'H490'} flow="ind" gold/>
        <Wire d="M490 65H800" flow="out"/>
        <Wire d="M490 65V144H470V190H490V266" flow="sw"/>
        <Node x={490} y={65}/><Node x={490} y={266}/>
        <path d="M462 145V189M462 167H435"/>
        <text x="405" y="37">L</text><text x="532" y="170">Q1</text>
        <Diode x={590} y={65}/><text x="590" y="37">D1</text>
        <Hit x={405} y={65} id="L" open={open} w={100}/>
        <Hit x={489} y={167} id="Q" open={open}/><Hit x={590} y={65} id="D" open={open}/>
      </>}
    </>}
    <Load open={open} top={totem?46:65} bottom={totem?274:266}/>
    <text x="709" y="218">Cbus</text>
  </>
}

function Stages({open,state}:{open:Open,state:LabState}){
  return <>
    <Wire d="M59 136V97H163M163 235H59V184" flow="line"/>
    <Source x={59} y={160}/>
    <Wire d="M298 97H538M538 235H298" flow="out" gold/>
    <Wire d="M662 97H800V235H662" flow="load"/>
    <rect x="788" y="134" width="24" height="60" fill="#101b28"/>
    <path stroke="var(--gold)" d="M413 97V157M413 172V235M386 157H440M386 172H440"/>
    <Node x={413} y={97}/><Node x={413} y={235}/>
    <Hit x={413} y={160} id="C" open={open}/>
    {(['PFC','LLC'] as const).map((id,i)=><g key={id} transform={`translate(${i?600:230} 166)`}>
      <rect x="-67" y="-92" width="134" height="184" rx="12" fill="#102637"/>
      <text y="-44">{id}</text>
      {i?<path d="M-23 -22q22 9 0 18 22 9 0 18 22 9 0 18M-4 -22v54M4 -22v54M23 -22q-22 9 0 18-22 9 0 18-22 9 0 18"/>:
        <path d="M-49 10h9a10 10 0 0 1 20 0 10 10 0 0 1 20 0h46M12 -4l19 14-19 14zM32 -4v28"/>}
      <text y="68">{i?'隔离调频':'升压稳压'}</text>
      <Hit x={0} y={0} id={id} open={open} w={134} h={184}/>
    </g>)}
    <text x="137" y="52">{state.pfc.vacRms}{state.sagVacRms<state.pfc.vacRms?' → '+state.sagVacRms:''} V AC</text>
    <text x="413" y="52">{state.pfc.vBusTarget} V BUS</text>
    <text x="765" y="52">{state.targetVout} V DC</text>
  </>
}

function currents(model:Props,t:number):Record<string,number>{
  const samples=model.op.waveforms
  const i=Math.floor(t*(samples.length-1))
  if(model.lab==='llc'){
    const {iResonant:r,iMagnetizing:mag,iSecondary:s}=model.op.waveforms[i]
    const high=t<0.5
    return {tank:r,mag,primary:r-mag,d1:Math.max(0,s),d2:Math.max(0,-s),load:Math.abs(s),
      supply:high?r:model.state.llc.topology==='full-bridge'?-r:0,
      q1:high?r:0,q2:high?0:-r,q3:high?0:-r,q4:high?r:0}
  }
  if(model.lab==='cascade'){
    const x=model.op.waveforms[i]
    return {line:x.delivered/x.vacRms*Math.SQRT2*Math.sin(x.timeMs*model.state.pfc.freqLine*Math.PI/500),
      out:x.delivered/x.bus,load:x.powerOut/x.vOut}
  }
  const b=model.op.waveforms[i].branches
  const pos=Math.max(0,b.line),neg=Math.max(0,-b.line)
  return {line:b.line,pos,neg,ind:b.inductor,sw:b.switch,out:b.rectifier,load:b.load,cap:b.capacitor,
    q1:pos?-b.rectifier:b.switch,q2:pos?b.switch:-b.rectifier,q3:neg,q4:-pos}
}

function MiniScope({model}:{model:Props}){
  const traces=model.lab==='llc'?
    [model.op.waveforms.map(x=>x.iResonant),model.op.waveforms.map(x=>x.iMagnetizing)]:
    model.lab==='pfc'?[model.op.waveforms.map(x=>x.vIn),model.op.waveforms.map(x=>x.iIn)]:
    [model.op.waveforms.map(x=>x.bus),model.op.waveforms.map(x=>x.fswKhz)]
  return <div className="mini-scope">
    <small>{model.lab==='llc'?'Ir / Im':model.lab==='pfc'?'Vin / Iin':'Vbus / fs'}</small>
    <svg viewBox="0 0 300 40" preserveAspectRatio="none" aria-hidden>
      {traces.map((series,i)=>{
        const min=Math.min(...series), max=Math.max(...series)
        const stride=Math.max(1,Math.floor(series.length/500))
        const points=[]
        for(let j=0;j<series.length;j+=stride)
          points.push(300*j/(series.length-1)+','+(37-34*(series[j]-min)/(max-min||1)))
        return <polyline key={i} points={points.join(' ')} fill="none" stroke={i?'var(--gold)':'var(--cyan)'} strokeWidth="1.6"/>
      })}
    </svg>
  </div>
}

export function PcbSchematic(props:Props) {
  const {state,lab,level,title}=props
  const [part,open]=useState<Part>()
  const [paused,pause]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const svg=useRef<SVGSVGElement>(null)
  const phase=useRef(0.21)
  const bad=props.lab==='llc'?props.op.phaseDeg<=0:props.lab==='pfc'&&props.op.pf<0.9
  const full=state.llc.topology==='full-bridge'
  const passive=state.pfc.mode==='rectifier',totem=state.pfc.mode==='totem-pole'
  const caption=props.lab==='llc'?
    (full?'原边激励 ×2（同功率等效电流 ×½）':'Vin '+state.llc.vInDc+' V') :
    props.lab==='pfc'?(totem?'无二极管桥损耗':passive?'低 PF · 脉冲整流':'Boost · '+state.pfc.vBusTarget+' V'):'AC → DC → DC'
  const badge=props.lab==='llc'?props.op.zvs?'✓ ZVS 软开关达成':bad?'容性区 · 失谐':'换流电荷不足':
    props.lab==='pfc'?'PF '+props.op.pf.toFixed(4):'η '+props.op.efficiency.toFixed(2)+'%'
  useEffect(()=>{
    if(!part)return
    function dismiss(event:KeyboardEvent){
      if(event.key==='Escape')open(undefined)
    }
    window.addEventListener('keydown',dismiss)
    return ()=>window.removeEventListener('keydown',dismiss)
  },[part])
  useEffect(()=>{
    const preference=window.matchMedia('(prefers-reduced-motion: reduce)')
    const stop=()=>pause(preference.matches)
    preference.addEventListener('change',stop)
    return ()=>preference.removeEventListener('change',stop)
  },[])
  useEffect(()=>{
    const paths=Array.from(svg.current!.querySelectorAll<SVGPathElement>('[data-flow]'))
    let frame=0,previous=performance.now()
    function paint(now:number){
      const dt=paused?0:Math.min(50,now-previous)
      previous=now
      phase.current=(phase.current+dt/(props.lab==='cascade'?12000:3500))%1
      const flow=currents(props,phase.current)
      for(const path of paths){
        const amps=flow[path.dataset.flow!]??0
        const strength=Math.tanh(Math.abs(amps)/6)
        const offset=parseFloat(path.style.strokeDashoffset)||0
        path.style.strokeDashoffset=String((offset-Math.sign(amps)*(0.032+strength*0.15)*dt)%45)
        path.style.opacity=String(Math.min(1,3*Math.abs(amps))*(0.45+strength*0.55))
      }
      if(!paused)frame=requestAnimationFrame(paint)
    }
    paint(previous)
    return ()=>cancelAnimationFrame(frame)
  },[props,paused])
  return <article className={'glass pcb '+(bad?'alert ':'')+(paused?'paused':'')}>
    <h2><CircuitBoard/>{title}
      <button className="icon ml-auto" onClick={()=>pause(!paused)} aria-label={paused?'播放动画':'暂停动画'}>
        {paused?<Play/>:<Pause/>}
      </button>
    </h2>
    <div className="drawing">
      <div className="readout">
        <span>{caption}</span><b className={bad||(props.lab==='llc'&&!props.op.zvs)?'warn':'good'}>{badge}</b>
      </div>
      <svg viewBox="0 0 860 324" ref={svg} aria-label={title}>
        {lab==='llc'?<Resonant full={full} open={open}/>:lab==='pfc'?
          <FrontEnd passive={passive} totem={totem} open={open}/>:<Stages open={open} state={state}/>}
      </svg>
      <MiniScope model={props}/>
      <div className="pcb-foot">{props.action}<small>点元件看原理</small></div>
      {part&&<div className="part-backdrop" onClick={e=>{if(e.target===e.currentTarget)open(undefined)}}>
        <div className="part-info" role="dialog" aria-label={tips[part][0]}>
          <h2>{tips[part][0]}<button className="ml-auto icon" aria-label="关闭说明" onClick={()=>open(undefined)}><X/></button></h2>
          <p>{tips[part][1]}</p>
          {level==='advanced'&&<Formula math={tips[part][2]} block/>}
        </div>
      </div>}
    </div>
  </article>
}
