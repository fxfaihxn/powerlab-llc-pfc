import {Conductor,Mosfet,Source,coil as winding} from './PowerSymbols'; import {Board} from './SchematicLightbox'; import {chargingPhase,pfcGuide,llcGuide} from '../data/circuitModes'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'; import { X } from 'lucide-react'; import { Formula } from './Formula'
import {usePhase,useProbes} from './Microscope'; import { getLlcPhaseState,type simulateLlc } from '../engine/llc'
import { getPfcPhaseState,type simulatePfc } from '../engine/pfc'; import type {LabState} from './LabControls'
type Model = {lab:'llc', op:ReturnType<typeof simulateLlc>} | {lab:'pfc', half:1|-1, setHalf:(half:1|-1)=>void, op:ReturnType<typeof simulatePfc>}
type Props = Model & {state:LabState, title:string, action?:ReactNode}
const tips = { Lr:['谐振电感 Lr','像飞轮一样存储能量，限制电流变化。','f_r=1/(2\\pi\\sqrt{L_rC_r})'], Cr:['谐振电容 Cr','与电感轮流储能，并隔断直流分量。','Z_C=1/(j\\omega C_r)'],
  Lm:['励磁电感 Lm','建立磁通，换流时也能为开关电容提供电荷。','k=L_m/L_r,\\quad f_m=f_r/\\sqrt{1+k}'], L:['Boost 电感','开关接通时储能，关断时向母线释放能量。','\\Delta I_L=|v_{in}|D/(Lf_s)'],
  Q:['功率开关','像高速阀门一样交替导通，控制能量流向。','P_{cond}=I_{rms}^2R_{DS(on)}'], HF:['高频桥臂 · GaN / SiC','两个开关交替工作，电流绕过传统整流桥。','P_{bridge}\\approx 2V_F\\langle|i_{in}|\\rangle'],
  C:['母线电容','储能缓冲池，平滑两倍工频的功率起伏。','E=CV^2/2'], SR:['次级同步整流','图中 D1、D2 表示单向整流通路。损耗按导通电阻合计 2 mΩ 估算。','P_{SR}\\approx I_{sec,rms}^2R_{eq}'],
  D:['整流二极管','像单向阀，让电流沿指定方向流动。','P_D\\approx V_F I_{avg}'], T:['隔离变压器','用磁场传递能量，并按匝数比例变压。','n=N_p/N_s=V_p/V_s'], }
type Part=keyof typeof tips
type Open=(id:Part)=>void
function hitTarget(label:string,activate:()=>void){
  return {className:'hit',role:'button',tabIndex:0,'aria-label':label,onClick:activate,
    onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate()}}} }
function targets(open:Open){ return (id:Part,x:number,y:number,w=104,h=100)=><rect x={x-w/2} y={y-h/2} width={w} height={h} rx="8" {...hitTarget(tips[id][0],()=>open(id))}/> }
type CircuitState={amps:Record<string,number>,gates:boolean[],energy:number,level:number,description:string}
const Circuit=createContext<CircuitState>(null!)
function useWiring(){
  const {amps}=useContext(Circuit)
  return (flow:string,d:string,gold=false)=>d.split(/(?=M)/).map(path=><Conductor key={path} d={path} current={amps[flow]??0} flow={flow} gold={gold}/>) }
function Meter({x,y,bulk=false}:{x:number,y:number,bulk?:boolean}){
  const {energy,level,amps}=useContext(Circuit), height=bulk?36:10, fill=bulk?level:energy
  return <g transform={`translate(${x} ${y})`}><rect x="-30" y={-height/2} width="60" height={height} rx="4" fill="#091421" stroke="#658398"/>
    <rect x="-30" y={bulk?height*(0.5-fill):-5} width={bulk?60:60*fill} height={bulk?height*fill:10} fill={bulk?'#00bde1':'#ffc449'} stroke="none" rx="3"/>
    {bulk?<text y="8" className="charge">{amps.cap>0?'↑充':amps.cap<0?'↓放':'稳'}</text>:<text x="-64" y="7">储能</text>}</g> }
type Probe=[label:string,x:number,y:number,nodeX:number,nodeY:number,compact?:boolean]
const probes=(...rows:Probe[])=>rows.map(row=><TP key={row[0]} point={row}/>)
function TP({point:[label,x,y,nx,ny,compact]}:{point:Probe}){
  const {active,probe}=useProbes(), w=compact?68:126, h=compact?22:36
  return <g transform={`translate(${x} ${y})`} className={'tp '+(active.includes(label)?'lit':'')}><path d={'M0 0L'+(nx-x)+' '+(ny-y)}/><circle cx={nx-x} cy={ny-y} r="6"/>
    <rect className="badge" width={w} height={h} x={-w/2} y={-h/2} rx={compact?7:10}/>
    <text y={compact?5:8} style={compact?{fontSize:'14px'}:undefined}>TP·{label.split('(')[0]}</text>
    <rect {...hitTarget('TP: '+label,()=>probe(label))} aria-pressed={active.includes(label)} x={-w/2-2} y={-25} width={w+4} height="50"/></g> }
const node=(x:number,y:number)=><circle cx={x} cy={y} r="4" fill="currentColor" stroke="none"/>
function Diode({x,y,angle=0,flow}:{x:number,y:number,angle?:number,flow:string}){
  const active=!!useContext(Circuit).amps[flow]
  return <g data-diode={flow} className={active?"conduct":"idle"} transform={`translate(${x} ${y}) rotate(${angle})`}>
    <path d="M-10 -12L10 0L-10 12Z" fill="currentColor"/><path d="M11 -14V14"/></g> }
function Leg({x,start=1,open,hf=false,slow=false}:{x:number,start?:number,open:Open,hf?:boolean,slow?:boolean}){
  const wire=useWiring(), hit=targets(open), {gates,amps}=useContext(Circuit)
  return <g transform={`translate(${x} 0)`}>{[103,217].map((y,i)=>{
      const id=start+i, on=gates[id-1], name=slow?'SL'+(i+1):hf?(i?'QL':'QH'):'Q'+id, key='q'+id, body='body'+id, coss='coss'+id, terminal=amps[coss]?coss:amps[body]?body:key
      return <g key={y} data-device={name} data-on={on} transform={`translate(0 ${y})`}>{wire(terminal,'M0 -57V-32')}{wire(terminal,'M0 32V57')}
      {wire(key,'M0 -32V-23H-17V23H0V32')}{!amps[coss]&&wire(body,'M0 -32H19V-12M19 12V32H0')}<path d="M-24 -22V22M-24 0H-42" className={on?'gate':'idle'}/>{amps[coss]?<>
        {wire(coss,'M0 -32H19V-6M19 6V32H0',true)}<path d="M8 -6H30M8 6H30" stroke="var(--gold)"/></>:<Diode x={19} y={0} angle={-90} flow={body}/>}
      <circle cx="-44" r="4" stroke="var(--gold)"/>{start===3&&!slow? <text className={on?'on':'off'} x="-44" y="-21">{name}<tspan x="-44" y="30">{on?'ON':'OFF'}</tspan></text>:
        <text className={on?'on':'off'} x={hf?(i?-72:72):82} y={hf?(i?36:-17):slow||i?6:-10}>{name} {on?'ON':'OFF'}</text>}{hit(hf?'HF':'Q',start===3?-6:6,0,106)}</g>})}
    {node(0,160)}</g> }
function Load({open,top=65,bottom=266,bulk=false}:{open:Open,bulk?:boolean,top?:number,bottom?:number}){
  const wire=useWiring(), hit=targets(open), mid=(top+bottom)/2
  return <>{wire('load',`M708 ${top}H800M800 ${bottom}H708`)}{wire('cap',`M708 ${top}V${mid-7}M708 ${mid+7}V${bottom}`)}
    {wire('load',`M800 ${top}V${mid-34}M800 ${mid+34}V${bottom}`)}<path d={`M686 ${mid-7}h44M686 ${mid+7}h44`}/><rect x="789" y={mid-34} width="22" height="68" fill="#182b38"/>
    {bulk?<Meter x={753} y={mid} bulk/>:<text x="753" y={mid+6}>C</text>}<text x="834" y={mid+6}>R</text>{node(708,top)}{node(708,bottom)}{bulk&&hit("C",708,mid)}</> }
const coil=winding(10)
function Resonant({full,open}:{full:boolean,open:Open}){
  const wire=useWiring(), hit=targets(open)
  return <>{wire(full?'supply':'dcSupply','M33 160V46H115M115 274H33V160')}{!full&&<>{wire('topCap','M115 160V110M115 96V46')}{wire('bottomCap','M115 274V224M115 210V160')}
      <path d="M94 96H136M94 110H136M94 210H136M94 224H136"/>{node(115,46)}{node(115,160)}{node(115,274)}</>}{wire('top','M115 46H210')}{wire('bottom','M210 274H115')}
    <Source small x={33} y={160} dc/><Meter x={347} y={188}/><Leg x={210} open={open}/>{full && <><Leg x={115} start={3} open={open}/>{node(115,46)}{node(115,274)}</>}
    {probes(['Vbulk',72,-10,115,46],['Vds(Q1)',363,-10,210,46],['Vgs(Q1)',171,62,166,103,true],['Ir',449,75,434,160],['Isec',723,35,708,96])}
    {wire('tank','M210 160H268')}
    {wire('tank','M268 160'+coil+'H372M386 160H434',true)}<path d="M372 141V179M386 141V179" stroke="var(--gold)"/><text x="324" y="131">Lr</text><text x="381" y="131">Cr</text>
    {hit("Lr",301,140,86)}{hit("Cr",385,135,82,90)}{wire('mag','M434 160V180q-27 10 0 20-27 10 0 20-27 10 0 20V274',true)}
    <text x="384" y="221">Lm</text>{hit("Lm",407,227,110,94)}{wire('primary','M434 160H490V178q-28 10 0 20-28 10 0 20-28 10 0 20-28 10 0 20V274H434',true)}
    {wire('tank','M434 274H269V305H157V284q17-10 0-20V160H115')}{node(434,160)}{node(434,274)}<path d="M512 171V265M521 171V265"/>{node(476,168)}{node(556,168)}
    <text x="509" y="133">T₁</text>{wire('d1','M543 218q28-10 0-20 28-10 0-20V96H611M632 96H651V169')}{wire('d2','M543 218q28 10 0 20 28 10 0 20H611M632 258H651V169')}
    {wire('rectified','M651 169H676V96H708')}{wire('rectified','M708 295H595V268q-17-10 0-20V218H543')}{hit("T",515,189,106,160)}{node(543,218)}{node(651,169)}
    <text x="621" y="71">D1</text><text x="624" y="236">D2</text><Diode x={621} y={96} flow="d1"/><Diode x={621} y={258} flow="d2"/>{hit("SR",621,96)}{hit("SR",621,258)}
    <Load open={open} top={96} bottom={295}/></> }
function FrontEnd({open,passive,totem}:{open:Open,passive:boolean,totem:boolean}){
  const wire=useWiring(), hit=targets(open), {gates,amps}=useContext(Circuit)
  return <><Source small x={55} y={160}/>{totem?<>{wire('line','M55 136V86H154'+coil+'H277V160H349',true)}{wire('line','M511 160H431V264q-16 10 0 20V295H55V184')}
      {wire('upperRail','M349 46H511')}{wire('out','M511 46H708M708 274H511')}{wire('lowerRail','M349 274H511')}
      <Leg x={349} open={open} hf/><Leg x={511} start={3} open={open} slow/><text x="194" y="59">L</text><text x="349" y="20">高频臂</text><text x="511" y="20">工频臂</text>
      {hit("L",194,86,100)}</>:<>{wire('line','M55 136V106H106V160H142M302 160H332V296H55V184')}
      {['M142 160L174 128M190 112L222 80','M302 160L270 128M254 112L222 80','M222 240L190 208M174 192L142 160','M222 240L254 208M270 192L302 160'].map((d,i)=>{
        const flow='dBridge'+(i+1), right=i%2===1, bottom=i>1
        return <g key={flow}>{wire(flow,d)}<Diode x={right?262:182} y={bottom?200:120} angle={right===bottom?-45:-135} flow={flow}/>
          <text x={right?296:148} y={bottom?231:99}>D{i+1}</text></g>})}
      {hit("D",222,160,154,164)}<text x={222} y={166}>AC</text>{wire('out','M708 266H490')}
        {wire(passive?'out':'ind','M490 266H343q-11-18-22 0H222V240')}{passive?<>{wire('out','M222 80V65H708')}
        <path stroke="var(--color-alarm)" d="M380 179h40l8-64 10 64h80l10 64 9-64h70"/><text x="531" y="143">{amps.out?"峰值充电":"整流桥截止"}</text></>:<>
        {wire('ind','M222 80V65H365'+coil+'H490',true)}{wire('out','M490 65H580M601 65H708')}{wire('sw','M490 65V131M490 203V266')}{node(490,65)}{node(490,266)}
        <Mosfet x={490} y={167} name="Q1" on={gates[0]} current={amps.sw}/><text x="405" y="37">L</text><Diode x={590} y={65} flow="out"/><text x="590" y="37">D5</text>
        {hit("L",405,65,100)}{hit("Q",489,167)}{hit("D",590,65)}</>}</>}
    {probes(['Vbulk',738,0,708,totem?46:65])}
    {passive?probes(['Vin',78,22,55,106],['Iin',244,10,283,65]):totem?
      probes(['IL',89,7,123,86],['Vgs(Ql)',172,220,305,217],['Vds(Ql)',175,168,277,160]):
      probes(['IL',315,3,332,65],['Vgs(Q1)',403,215,448,167],['Vds(Q1)',579,115,490,65])}
    {!passive&&<Meter x={totem?223:426} y={totem?121:105}/>}
    <Load bulk open={open} top={totem?46:65} bottom={totem?274:266}/><text x="752" y="216">Cbus</text></> }
function currents(model:Props,t:number):CircuitState{
  if(model.lab==='llc'){
    const x=getLlcPhaseState(model.state.llc,model.op,t), {iResonant:tank,iMagnetizing:mag,secondaryBranch:s,bridgeBranch:supply}=x
    const load=model.op.vOut/model.state.llc.rLoadOhm, amps:Record<string,number>={tank,mag,primary:tank-mag,d1:Math.max(0,s),d2:Math.max(0,-s),
      dcSupply:x.dcSupply,topCap:x.q1Branch-x.dcSupply,bottomCap:x.q2Branch-x.dcSupply, supply,top:x.q1Branch,bottom:x.q2Branch, load,rectified:Math.abs(s),cap:Math.abs(s)-load}
    ;[x.q1Branch,x.q2Branch,x.q3Branch,x.q4Branch].forEach((current,i)=>{ amps[(x.commutating?'coss':x.deadTime?'body':'q')+(i+1)]=current })
    return {amps,gates:[x.q1On,x.q2On,x.q2On,x.q1On],description:x.description,energy:x.inductorEnergy01,level:x.bulkLevel01} }
  const passive=model.state.pfc.mode==='rectifier', half=passive?(t%1<0.5?1:-1):model.half, x=getPfcPhaseState(model.state.pfc,model.op,t,half)
  const {iIn:line,iSwitch:sw,iRectifier:out}=x, bridge=Object.fromEntries(x.bridgeDiodes.map((on,i)=>['dBridge'+(i+1),on?Math.abs(line):0]))
  // Leg currents are positive downwards. The slow leg clamps the AC return to the negative rail on + and the positive rail on −.
  const pos=half===1, amps={...bridge,line,ind:x.inductorBranch,sw,out,load:x.loadBranch,cap:x.capBranch, upperRail:pos?out:-sw,lowerRail:pos?sw:-out,
    q1:x.qhOn?(pos?-out:sw):0,q2:x.qlOn?(pos?sw:-out):0, body1:pos?-x.diodeBranch:0,body2:pos?0:-x.diodeBranch, q3:x.sl1On?line:0,q4:x.sl2On?-line:0}
  const path=passive?(out?pos?'D1 + D4 导通':'D2 + D3 导通':'整流桥截止'): (model.state.pfc.mode==='totem-pole'?(pos?'SL2 · ':'SL1 · '):'')+x.name.replace('D1 导通','D5 导通')
  return {amps,gates:[model.state.pfc.mode==='totem-pole'?x.qhOn:x.q1On,x.qlOn,x.sl1On,x.sl2On], description:(pos?'正半周':'负半周')+' · '+path+' · '+(x.capBranch>0?'母线充电':'母线放电'),
    energy:x.inductorEnergy01,level:x.bulkLevel01} }
export function PcbSchematic(props:Props) {
  const {state,lab,title}=props, [part,open]=useState<Part>(), {phase,seek}=usePhase(), circuit=currents(props,phase)
  const half=props.lab==='pfc'&&state.pfc.mode!=='rectifier'?props.half:phase%1<0.5?1:-1, bad=props.lab==='llc'?props.op.phaseDeg<=0:props.op.pf<0.9
  const full=state.llc.topology==='full-bridge', passive=state.pfc.mode==='rectifier',totem=state.pfc.mode==='totem-pole'
  const badge=props.lab==='llc'?props.op.zvs?'✓ ZVS 软开关达成':bad?'容性区 · 失谐':'换流电荷不足': 'PF '+props.op.pf.toFixed(4)
  useEffect(()=>{
    if(!part)return
    function dismiss(event:KeyboardEvent){ if(event.key==='Escape')open(undefined) }
    window.addEventListener('keydown',dismiss); return ()=>window.removeEventListener('keydown',dismiss) },[part])
  function selectHalf(next:1|-1){
    if(props.lab!=='pfc')return; props.setHalf(next)
    if(passive)seek(chargingPhase(props.op,next)) }
  const guide=props.lab==='llc'?llcGuide(props.op,state.llc.fswKhz,full,phase,circuit): pfcGuide(state.pfc.mode,props.op,half,props.setHalf,circuit)
  function inspect(t:number,_id?:string,i=0):[typeof guide,string]{
    if(props.lab==='llc'){
      const point=currents(props,t)
      return [llcGuide(props.op,state.llc.fswKhz,full,t,point),i%2?'桥臂寄生电容':point.amps.rectified?'副边与负载':'谐振腔']
    }
    const h=totem?i<3?1:-1:half, point=currents({...props,half:h},t)
    const row=pfcGuide(state.pfc.mode,props.op,h,props.setHalf,point)
    return [row,point.amps.out?'直流母线与负载':point.amps.ind?'电感储能':'母线供负载']
  }
  const controls=lab==='pfc'?<div className="half-cycle" role="group" aria-label="AC 半周">
        {([1,-1] as const).map(h=><button key={h} aria-pressed={half===h} onClick={()=>selectHalf(h)}>{h===1?'正半周(+)':'负半周(-)'}</button>)}</div>:undefined
  const overlay=part&&<div className="part-backdrop" onClick={e=>{if(e.target===e.currentTarget)open(undefined)}}>
        <div className="part-info" role="dialog" aria-label={tips[part][0]}>
          <h2>{tips[part][0]}<button className="ml-auto icon" aria-label="关闭说明" onClick={()=>open(undefined)}><X/></button></h2><p>{tips[part][1]}</p>
          <Formula math={tips[part][2]} block/></div></div>
  return <Board inspect={inspect} wide title={title} stage={circuit.description} badge={badge} warning={bad||(props.lab==='llc'&&!props.op.zvs)} guide={guide} controls={controls} overlay={overlay}
    actions={<>{props.action}<small>点元件看原理</small></>}><Circuit.Provider value={circuit}>{lab==='llc'?<Resonant full={full} open={open}/>:
          <FrontEnd passive={passive} totem={totem} open={open}/>}</Circuit.Provider></Board> }
