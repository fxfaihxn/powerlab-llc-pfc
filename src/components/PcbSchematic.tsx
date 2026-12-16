import {ReportStage} from './LayoutShell'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CircuitBoard, Pause, Play, X } from 'lucide-react'
import { Formula } from './Formula'
import type { Level } from './LayoutShell'
import {usePhase,useProbes} from './Microscope'
import { getLlcPhaseState,type simulateLlc } from '../engine/llc'
import { getPfcPhaseState,type simulatePfc } from '../engine/pfc'
import type { simulateCascade } from '../engine/cascade'
import type { LabState } from '../engine/missions'

type Model = {lab:'llc', op:ReturnType<typeof simulateLlc>} |
  {lab:'pfc', half:1|-1, setHalf:(half:1|-1)=>void, op:ReturnType<typeof simulatePfc>} |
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
  SR:['次级同步整流','图中 D1、D2 表示单向整流通路。损耗按导通电阻合计 2 mΩ 估算。','P_{SR}\\approx I_{sec,rms}^2R_{eq}'],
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

type CircuitState={amps:Record<string,number>,gates:boolean[],energy:number,level:number,description:string}
const Circuit=createContext<CircuitState>(null!)
// Each continuous conductor gets its own arrows. SVG time is paused with
// the microscope, so pausing never removes the instantaneous direction.
function Conductor({d,current}:{d:string,current:number}){
  const line=useRef<SVGPathElement>(null)
  const [length,setLength]=useState(0)
  useLayoutEffect(()=>{setLength(line.current!.getTotalLength())},[d])
  const count=length<52?0:Math.max(1,Math.round(length/135))
  const {slow}=usePhase()
  const duration=length/(slow?100:200)
  return <>
    <path ref={line} d={d}/>
    {!!current&&length>=38&&length<52&&<path className="arrow" d="M-5 -4L5 0L-5 4L-2 0Z">
      <animateMotion path={d} rotate={current>0?'auto':'auto-reverse'} keyPoints="0.5;0.5" keyTimes="0;1" calcMode="linear" dur="1s" repeatCount="indefinite"/>
    </path>}
    {!!current&&Array.from({length:count},(_,i)=>
      <path key={i} className="arrow" d="M-6 -5L6 0L-6 5L-3 0Z">
        <animateMotion path={d} rotate={current>0?'auto':'auto-reverse'}
          keyPoints={current>0?'0;1':'1;0'} keyTimes="0;1" calcMode="linear"
          dur={duration+'s'} begin={-duration*(i+0.5)/count+'s'} repeatCount="indefinite"/>
      </path>)}
  </>
}
function Wire({d,flow,gold=false}:{d:string,flow:string,gold?:boolean}){
  const current=useContext(Circuit).amps[flow]??0
  return <g data-flow={flow} data-amps={current} className={!current?'idle':gold?'gold':'copper'}>
    {d.split(/(?=M)/).map(segment=><Conductor key={segment} d={segment} current={current}/>)}
  </g>
}
function Meter({x,y,bulk=false}:{x:number,y:number,bulk?:boolean}){
  const {energy,level,amps}=useContext(Circuit)
  const height=bulk?36:10
  const fill=bulk?level:energy
  return <g transform={`translate(${x} ${y})`}>
    <rect x="-30" y={-height/2} width="60" height={height} rx="4" fill="#091421" stroke="#658398"/>
    <rect x="-30" y={bulk?height*(0.5-fill):-5} width={bulk?60:60*fill} height={bulk?height*fill:10}
      fill={bulk?'#00bde1':'#ffc449'} stroke="none" rx="3"/>
    {bulk?<text y="8" className="charge">{amps.cap>0?'↑充':amps.cap<0?'↓放':'稳'}</text>:<text x="-64" y="7">储能</text>}
  </g>
}
function TP({x,y,label,node:[nx,ny],compact=false}:{x:number,y:number,label:string,node:[number,number],compact?:boolean}){
  const {active,probe}=useProbes()
  const w=compact?68:126, h=compact?22:36
  return <g transform={`translate(${x} ${y})`} className={'tp '+(active.includes(label)?'lit':'')}>
    <path d={'M0 0L'+(nx-x)+' '+(ny-y)}/>
    <circle cx={nx-x} cy={ny-y} r="6"/>
    <rect className="badge" width={w} height={h} x={-w/2} y={-h/2} rx={compact?7:10}/>
    <text y={compact?5:8} style={compact?{fontSize:'14px'}:undefined}>TP·{label.split('(')[0]}</text>
    <rect className="hit" role="button" tabIndex={0} aria-label={'TP: '+label} aria-pressed={active.includes(label)}
      x={-w/2-2} y={-25} width={w+4} height="50" onClick={()=>probe(label)}
      onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();probe(label)}}}/>
  </g>
}
function Node({x,y}:{x:number,y:number}){
  return <circle cx={x} cy={y} r="4" fill="currentColor" stroke="none"/>
}
function Diode({x,y,angle=0,flow}:{x:number,y:number,angle?:number,flow:string}){
  const active=!!useContext(Circuit).amps[flow]
  return <g data-diode={flow} className={active?"conduct":"idle"} transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d="M-10 -12L10 0L-10 12Z" fill="currentColor"/><path d="M11 -14V14"/>
  </g>
}
function Source({x,y,dc=false}:{x:number,y:number,dc?:boolean}){
  return <g transform={`translate(${x} ${y})`}>
    <circle r="24" fill="#101b28"/>
    <path d={dc?'M-7 -8H7M0 -15V-1M-7 10H7':'M-17 0q8-24 17 0t17 0'}/>
  </g>
}
function Leg({x,start=1,open,hf=false,slow=false}:{x:number,start?:number,open:Open,hf?:boolean,slow?:boolean}){
  const {gates,amps}=useContext(Circuit)
  return <g transform={`translate(${x} 0)`}>
    {[103,217].map((y,i)=>{
      const id=start+i, on=gates[id-1]
      const name=slow?'SL'+(i+1):hf?(i?'QL':'QH'):'Q'+id
      const key='q'+id, body='body'+id, coss='coss'+id
      const terminal=amps[coss]?coss:amps[body]?body:key
      return <g key={y} data-device={name} data-on={on} transform={`translate(0 ${y})`}>
      <Wire d="M0 -57V-32" flow={terminal}/>
      <Wire d="M0 32V57" flow={terminal}/>
      <Wire d="M0 -32V-23H-17V23H0V32" flow={key}/>
      {!amps[coss]&&<Wire d="M0 -32H19V-12M19 12V32H0" flow={body}/>}
      <path d="M-24 -22V22M-24 0H-42" className={on?'gate':'idle'}/>
      {amps[coss]?<>
        <Wire d="M0 -32H19V-6M19 6V32H0" flow={coss} gold/>
        <path d="M8 -6H30M8 6H30" stroke="var(--gold)"/>
      </>:<Diode x={19} y={0} angle={-90} flow={body}/>}
      <circle cx="-44" r="4" stroke="var(--gold)"/>
      {start===3&&!slow?
        <text className={on?'on':'off'} x="-44" y="-21">{name}<tspan x="-44" y="30">{on?'ON':'OFF'}</tspan></text>:
        <text className={on?'on':'off'} x={hf?(i?-72:72):82} y={hf?(i?36:-17):slow||i?6:-10}>{name} {on?'ON':'OFF'}</text>}
      <Hit x={start===3?-6:6} y={0} open={open} id={hf?'HF':'Q'} w={106}/>
    </g>})}
    <Node x={0} y={160}/>
  </g>
}
function Load({open,top=65,bottom=266,bulk=false}:{open:Open,bulk?:boolean,top?:number,bottom?:number}){
  const mid=(top+bottom)/2
  return <>
    <Wire d={`M708 ${top}H800M800 ${bottom}H708`} flow="load"/>
    <Wire d={`M708 ${top}V${mid-7}M708 ${mid+7}V${bottom}`} flow="cap"/>
    <Wire d={`M800 ${top}V${mid-34}M800 ${mid+34}V${bottom}`} flow="load"/>
    <path d={`M686 ${mid-7}h44M686 ${mid+7}h44`}/>
    <rect x="789" y={mid-34} width="22" height="68" fill="#182b38"/>
    {bulk?<Meter x={753} y={mid} bulk/>:<text x="753" y={mid+6}>C</text>}<text x="834" y={mid+6}>R</text>
    <Node x={708} y={top}/><Node x={708} y={bottom}/>
    {bulk&&<Hit x={708} y={mid} id="C" open={open}/>}
  </>
}
const coil='a10 10 0 0 1 20 0 10 10 0 0 1 20 0 10 10 0 0 1 20 0 10 10 0 0 1 20 0'
function Resonant({full,open}:{full:boolean,open:Open}){
  return <>
    <Wire d="M33 160V46H115M115 274H33V160" flow={full?'supply':'dcSupply'}/>
    {!full&&<>
      <Wire d="M115 160V110M115 96V46" flow="topCap"/>
      <Wire d="M115 274V224M115 210V160" flow="bottomCap"/>
      <path d="M94 96H136M94 110H136M94 210H136M94 224H136"/>
      <Node x={115} y={46}/><Node x={115} y={160}/><Node x={115} y={274}/>
    </>}
    <Wire d="M115 46H210" flow="top"/>
    <Wire d="M210 274H115" flow="bottom"/>
    <Source x={33} y={160} dc/>
    <Meter x={347} y={188}/>
    <Leg x={210} open={open}/>
    {full && <>
      <Leg x={115} start={3} open={open}/>
      <Node x={115} y={46}/><Node x={115} y={274}/>
    </>}
    <TP x={72} y={-10} label="Vbulk" node={[115,46]}/>
    <TP x={363} y={-10} label="Vds(Q1)" node={[210,46]}/>
    <TP x={171} y={62} label="Vgs(Q1)" node={[166,103]} compact/>
    <TP x={449} y={75} label="Ir" node={[434,160]}/>
    <TP x={723} y={35} label="Isec" node={[708,96]}/>
    <Wire d="M210 160H268" flow="tank"/>
    <Wire d={'M268 160'+coil+'H372M386 160H434'} flow="tank" gold/>
    <path d="M372 141V179M386 141V179" stroke="var(--gold)"/>
    <text x="324" y="131">Lr</text><text x="381" y="131">Cr</text>
    <Hit x={301} y={140} id="Lr" open={open} w={86}/><Hit x={385} y={135} id="Cr" open={open} w={82} h={90}/>
    <Wire d="M434 160V180q-27 10 0 20-27 10 0 20-27 10 0 20V274" flow="mag" gold/>
    <text x="384" y="221">Lm</text><Hit x={407} y={227} id="Lm" open={open} w={110} h={94}/>
    <Wire d="M434 160H490V178q-28 10 0 20-28 10 0 20-28 10 0 20-28 10 0 20V274H434" flow="primary" gold/>
    <Wire d="M434 274H269V305H157V284q17-10 0-20V160H115" flow="tank"/>
    <Node x={434} y={160}/><Node x={434} y={274}/>
    <path d="M512 171V265M521 171V265"/>
    <Node x={476} y={168}/><Node x={556} y={168}/>
    <text x="509" y="133">T₁</text>
    <Wire d="M543 218q28-10 0-20 28-10 0-20V96H611M632 96H651V169" flow="d1"/>
    <Wire d="M543 218q28 10 0 20 28 10 0 20H611M632 258H651V169" flow="d2"/>
    <Wire d="M651 169H676V96H708" flow="rectified"/>
    <Wire d="M708 295H595V268q-17-10 0-20V218H543" flow="rectified"/>
    <Hit x={515} y={189} id="T" open={open} w={106} h={160}/>
    <Node x={543} y={218}/><Node x={651} y={169}/>
    <text x="621" y="71">D1</text><text x="624" y="236">D2</text>
    <Diode x={621} y={96} flow="d1"/><Diode x={621} y={258} flow="d2"/>
    <Hit x={621} y={96} id="SR" open={open}/><Hit x={621} y={258} id="SR" open={open}/>
    <Load open={open} top={96} bottom={295}/>
  </>
}

function FrontEnd({open,passive,totem}:{open:Open,passive:boolean,totem:boolean}){
  const {gates,amps}=useContext(Circuit)
  return <>
    <Source x={55} y={160}/>
    {totem?<>
      <Wire d={'M55 136V86H154'+coil+'H277V160H349'} flow="line" gold/>
      <Wire d="M511 160H431V264q-16 10 0 20V295H55V184" flow="line"/>
      <Wire d="M349 46H511" flow="upperRail"/>
      <Wire d="M511 46H708M708 274H511" flow="out"/>
      <Wire d="M349 274H511" flow="lowerRail"/>
      <Leg x={349} open={open} hf/><Leg x={511} start={3} open={open} slow/>
      <text x="194" y="59">L</text>
      <text x="349" y="20">高频臂</text><text x="511" y="20">工频臂</text>
      <Hit x={194} y={86} id="L" open={open} w={100}/>
    </>:<>
      <Wire d="M55 136V106H106V160H142M302 160H332V296H55V184" flow="line"/>
      <Wire d="M142 160L174 128M190 112L222 80" flow="dBridge1"/><Wire d="M222 240L254 208M270 192L302 160" flow="dBridge4"/>
      <Wire d="M302 160L270 128M254 112L222 80" flow="dBridge2"/><Wire d="M222 240L190 208M174 192L142 160" flow="dBridge3"/>
      <Diode x={182} y={120} angle={-45} flow="dBridge1"/><Diode x={262} y={200} angle={-45} flow="dBridge4"/>
      <Diode x={262} y={120} angle={-135} flow="dBridge2"/><Diode x={182} y={200} angle={-135} flow="dBridge3"/>
      <Hit x={222} y={160} id="D" open={open} w={154} h={164}/>
      <text x={222} y={166}>AC</text>
      <text x={148} y={99}>D1</text><text x={296} y={99}>D2</text>
      <text x={148} y={231}>D3</text><text x={296} y={231}>D4</text>
        <Wire d="M708 266H490" flow="out"/>
        <Wire d="M490 266H343q-11-18-22 0H222V240" flow={passive?'out':'ind'}/>
      {passive?<>
        <Wire d="M222 80V65H708" flow="out"/>
        <path stroke="var(--color-alarm)" d="M380 179h40l8-64 10 64h80l10 64 9-64h70"/>
        <text x="531" y="143">{amps.out?"峰值充电":"整流桥截止"}</text>
      </>:<>
        <Wire d={'M222 80V65H365'+coil+'H490'} flow="ind" gold/>
        <Wire d="M490 65H580M601 65H708" flow="out"/>
        <Wire d="M490 65V144H470V190H490V266" flow="sw"/>
        <Node x={490} y={65}/><Node x={490} y={266}/>
        <path className={gates[0]?"gate":"idle"} d="M462 145V189M462 167H435"/>
        <text x="405" y="37">L</text><text className={gates[0]?"on":"off"} x="562" y="177">Q1 {gates[0]?"ON":"OFF"}</text>
        <Diode x={590} y={65} flow="out"/><text x="590" y="37">D5</text>
        <Hit x={405} y={65} id="L" open={open} w={100}/>
        <Hit x={489} y={167} id="Q" open={open}/><Hit x={590} y={65} id="D" open={open}/>
      </>}
    </>}
    <TP x={738} y={0} label="Vbulk" node={[708,totem?46:65]}/>
    {passive?<><TP x={78} y={22} label="Vin" node={[55,106]}/><TP x={244} y={10} label="Iin" node={[283,65]}/></>:<>
      <TP x={totem?89:315} y={totem?7:3} label="IL" node={totem?[123,86]:[332,65]}/>
      <TP x={totem?172:403} y={totem?220:215} node={totem?[305,217]:[435,167]} label={totem?'Vgs(Ql)':'Vgs(Q1)'}/>
      <TP x={totem?175:579} y={totem?168:115} node={totem?[277,160]:[490,65]} label={totem?'Vds(Ql)':'Vds(Q1)'}/>
      <Meter x={totem?223:426} y={totem?121:105}/>
    </>}
    <Load bulk open={open} top={totem?46:65} bottom={totem?274:266}/>
    <text x="752" y="216">Cbus</text>
  </>
}

function Stages({open,state}:{open:Open,state:LabState}){
  return <>
    <Wire d="M59 136V97H163M163 235H59V184" flow="line"/>
    <Source x={59} y={160}/>
    <Wire d="M298 97H413M413 235H298" flow="out" gold/>
    <Wire d="M413 97H538M538 235H413" flow="demand" gold/>
    <Wire d="M413 97V157M413 172V235" flow="cap"/>
    <TP x={413} y={286} label="Vbulk" node={[413,235]}/>
    <TP x={80} y={286} label="Vac" node={[80,235]}/>
    <TP x={755} y={286} label="Vout" node={[755,235]}/>
    <Wire d="M662 97H800V134M800 194V235H662" flow="load"/>
    <rect x="788" y="134" width="24" height="60" fill="#101b28"/>
    <path stroke="var(--gold)" d="M386 157H440M386 172H440"/>
    <Meter bulk x={479} y={165}/>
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

function currents(model:Props,t:number):CircuitState{
  if(model.lab==='llc'){
    const x=getLlcPhaseState(model.state.llc,model.op,t)
    const {iResonant:tank,iMagnetizing:mag,secondaryBranch:s,bridgeBranch:supply}=x
    const load=model.op.vOut/model.state.llc.rLoadOhm
    const amps:Record<string,number>={tank,mag,primary:tank-mag,d1:Math.max(0,s),d2:Math.max(0,-s),
      // Both capacitor paths point upwards, opposite to the charging current.
      dcSupply:x.dcSupply,topCap:x.q1Branch-x.dcSupply,bottomCap:x.q2Branch-x.dcSupply,
      supply,top:x.q1Branch,bottom:x.q2Branch,
      load,rectified:Math.abs(s),cap:Math.abs(s)-load}
    ;[x.q1Branch,x.q2Branch,x.q3Branch,x.q4Branch].forEach((current,i)=>{
      amps[(x.commutating?'coss':x.deadTime?'body':'q')+(i+1)]=current
    })
    return {amps,gates:[x.q1On,x.q2On,x.q2On,x.q1On],description:x.description,energy:x.inductorEnergy01,level:x.bulkLevel01}
  }
  if(model.lab==='cascade'){
    const x=model.op.waveforms[Math.min(model.op.waveforms.length-1,Math.floor(t*model.op.waveforms.length))]
    const sin=Math.sin(x.timeMs*model.state.pfc.freqLine*Math.PI/500)
    const out=2*x.delivered*sin**2/x.bus
    const demand=(x.powerOut+model.op.losses.llc)/x.bus
    return {amps:{line:x.delivered/x.vacRms*Math.SQRT2*sin,out,demand,cap:out-demand,load:x.powerOut/x.vOut},
      gates:[],energy:0,level:Math.min(1,(x.bus/430)**2),
      description:x.timeMs+' ms · '+(out>demand?'PFC 补充母线能量':'母线放电支持 LLC')+' · '+x.bus.toFixed(1)+' V'}
  }
  const passive=model.state.pfc.mode==='rectifier'
  const half=passive?(t%1<0.5?1:-1):model.half
  const x=getPfcPhaseState(model.state.pfc,model.op,t,half)
  const {iIn:line,iSwitch:sw,iRectifier:out}=x
  const bridge=Object.fromEntries(x.bridgeDiodes.map((on,i)=>['dBridge'+(i+1),on?Math.abs(line):0]))
  // Leg currents are positive downwards. The slow leg clamps the AC return
  // to the negative rail on + and the positive rail on −.
  const pos=half===1
  const amps={...bridge,line,ind:x.inductorBranch,sw,out,load:x.loadBranch,cap:x.capBranch,
    upperRail:pos?out:-sw,lowerRail:pos?sw:-out,
    q1:x.qhOn?(pos?-out:sw):0,q2:x.qlOn?(pos?sw:-out):0,
    body1:pos?-x.diodeBranch:0,body2:pos?0:-x.diodeBranch,
    q3:x.sl1On?line:0,q4:x.sl2On?-line:0}
  const path=passive?(out?pos?'D1 + D4 导通':'D2 + D3 导通':'整流桥截止'):
    (model.state.pfc.mode==='totem-pole'?(pos?'SL2 · ':'SL1 · '):'')+x.name.replace('D1 导通','D5 导通')
  return {amps,gates:[model.state.pfc.mode==='totem-pole'?x.qhOn:x.q1On,x.qlOn,x.sl1On,x.sl2On],
    description:(pos?'正半周':'负半周')+' · '+path+' · '+(x.capBranch>0?'母线充电':'母线放电'),
    energy:x.inductorEnergy01,level:x.bulkLevel01}
}

export function PcbSchematic(props:Props) {
  const {state,lab,level,title}=props
  const [part,open]=useState<Part>()
  const {phase,playing,play,slow,setSlow,seek}=usePhase()
  const circuit=currents(props,phase)
  const report=useContext(ReportStage)
  useLayoutEffect(()=>report(circuit.description),[report,circuit.description])
  const svg=useRef<SVGSVGElement>(null)
  const half=props.lab==='pfc'&&state.pfc.mode!=='rectifier'?props.half:phase%1<0.5?1:-1
  const bad=props.lab==='llc'?props.op.phaseDeg<=0:props.lab==='pfc'&&props.op.pf<0.9
  const full=state.llc.topology==='full-bridge'
  const passive=state.pfc.mode==='rectifier',totem=state.pfc.mode==='totem-pole'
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
  useLayoutEffect(()=>{
    const drawing=svg.current!
    if(playing)drawing.unpauseAnimations()
    else drawing.pauseAnimations()
  },[playing])
  function selectHalf(next:1|-1){
    if(props.lab!=='pfc')return
    props.setHalf(next)
    if(passive){
      // The bridge is normally off. Seek the charging pulse of the chosen half.
      const samples=props.op.waveforms
      const peak=samples.reduce((best,s)=>s.acHalfCycle===next&&Math.abs(s.iIn)>Math.abs(best.iIn)?s:best,samples[0])
      seek(samples.indexOf(peak)/(samples.length-1))
    }
  }
  const total=props.lab==='cascade'?props.op.durationMs:360
  return <article className="glass pcb">
    <h2><CircuitBoard/>{title}
      <b className={'ml-auto '+(bad||(props.lab==='llc'&&!props.op.zvs)?'warn':'good')}>{badge}</b>
    </h2>
    <div className="drawing">
      <div className="readout">{circuit.description}</div>
      <Circuit.Provider value={circuit}>
      <svg viewBox="0 -36 860 354" ref={svg} aria-label={title}>
        {lab==='llc'?<Resonant full={full} open={open}/>:lab==='pfc'?
          <FrontEnd passive={passive} totem={totem} open={open}/>:<Stages open={open} state={state}/>}
      </svg>
      </Circuit.Provider>
      <div className="pcb-foot">{props.action}<small>点元件看原理</small></div>
      {part&&<div className="part-backdrop" onClick={e=>{if(e.target===e.currentTarget)open(undefined)}}>
        <div className="part-info" role="dialog" aria-label={tips[part][0]}>
          <h2>{tips[part][0]}<button className="ml-auto icon" aria-label="关闭说明" onClick={()=>open(undefined)}><X/></button></h2>
          <p>{tips[part][1]}</p>
          {level==='advanced'&&<Formula math={tips[part][2]} block/>}
        </div>
      </div>}
    </div>
    <div className="microscope">
      {lab==='pfc'?<div className="half-cycle" role="group" aria-label="AC 半周">
        {([1,-1] as const).map(h=><button key={h} aria-pressed={half===h} onClick={()=>selectHalf(h)}>
          {h===1?'正半周(+)':'负半周(-)'}</button>)}
      </div>:<strong>{lab==='cascade'?'瞬态回放':'时间显微镜'}</strong>}
      <button className="icon" onClick={()=>play(!playing)} aria-label={playing?'暂停动画':'播放动画'}>{playing?<Pause/>:<Play/>}</button>
      <button className="icon" onClick={()=>setSlow(!slow)} aria-label="切换速度">{slow?'慢':'中'}</button>
      <input type="range" aria-label={lab==='cascade'?'回放时间 ms':'相位游标'} min="0" max={total} step={lab==='cascade'?0.25:0.1} value={phase*total}
        style={{'--fill':phase*100+'%'} as React.CSSProperties}
        onPointerDown={()=>play(false)} onChange={e=>seek(e.target.valueAsNumber/total)}/>
      <span>{lab==='cascade'?Number((phase*total).toFixed(2))+' ms':Math.round(phase*360)+'°'}</span>
    </div>
  </article>
}
