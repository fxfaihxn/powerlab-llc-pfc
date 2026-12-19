import {coil,wire,junction,Source,Junction,Conductor as Wire,Mosfet,PowerDiode} from './PowerSymbols'; import type {ReactNode} from 'react'; import {usePhase} from './Microscope'
import {Board} from './SchematicLightbox'; import {multiGuide,viennaGuide} from '../data/circuitModes'
import {getInterleavedPhaseState,type InterleavedPfcInput,type simulateInterleavedPfc} from '../engine/interleavedPfc'
import {getViennaPhaseState,getViennaModeState,viennaModes,type ViennaInput} from '../engine/vienna'
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0)
export function MultiBoard({p,op,actions}:{p:InterleavedPfcInput & {freqLine?:50|60},op:ReturnType<typeof simulateInterleavedPfc>,actions:ReactNode}){
  const {phase}=usePhase(), s=getInterleavedPhaseState(p,op,phase), guide=multiGuide(p.mode,op,phase,s)
  const legs=guide.legs.map((leg,k)=>({...leg,x:320+k*166,y:140+k*86/(p.phases-1)}))
  const arms=[...legs,{x:818,y:262,i:-s.iIn,high:s.sl1On,dead:false,qh:'SL1',ql:'SL2',state:'工频'}]
  const stage=[s.sl1On?'SL1 负半周':'SL2 正半周',...legs.map(l=>l.id+' '+l.state)].join(' · '), bus=sum(arms.map(l=>l.high?l.i:0))
  return <Board inspect={t=>{
    const row=multiGuide(p.mode,op,t,getInterleavedPhaseState(p,op,t))
    const purpose=row.legs.some(l=>l.dead)?'负电流给寄生电容换流，准备零电压开通':
      row.legs.some(l=>l.zero)?'电流刚好回零，准备零电流开通':row.why.split('。')[1]
    return [row,row.legs.map(l=>l.id+' '+(l.dead?'换流':l.zero?'过零':l.state)).join('、'),purpose]
  }} title="交错并联图腾柱 PFC" stage={stage} badge={p.mode.toUpperCase()+' · '+360/p.phases+'°'} actions={actions} guide={guide}><Source x={42} y={200}/>
    {wire('M42 175V140H103',s.iIn)}{legs.map(({x,y,i},k)=>{
      const rest=sum(legs.slice(k).map(l=>l.i))
      return <g key={x}>{k>0&&wire(`M103 ${legs[k-1].y}V${y}`,rest)}{junction(103,y)}{wire(`M103 ${y}H166 ${coil()}`,i)}
        <text x="136" y={y-21.5} dominantBaseline="central" style={{fontSize:20}}>{'L'+(k+1)}</text></g> })}{arms.map(({x,y,i,high,dead,qh,ql},k)=>{
      const top=high?-i:0,bottom=high?0:i, upper=sum(arms.slice(0,k+1).map(a=>a.high?a.i:0)), lower=sum(arms.slice(0,k+1).map(a=>a.high?0:a.i)), next=arms[k+1]?.x??952
      const lead=k===p.phases?'M42 225V262':'M262 '+y, hops=legs.slice(0,k).map(l=>`H${l.x-9}q9 -17 18 0`).join('')
      return <g key={qh}>{wire(lead+hops+'H'+x,i,k===p.phases)}{wire(`M${x} 20H${next}`,upper)}{wire(`M${x} 380H${next}`,lower,true)}{wire(`M${x} 20V42`,top)}
        <Mosfet x={x} y={78} name={qh} current={top} on={high&&!dead} body={dead&&high}/>{wire(`M${x} 114V${y}`,top)}{wire(`M${x} ${y}V288`,bottom,true)}
        <Mosfet x={x} y={324} name={ql} current={bottom} on={!high&&!dead} body={dead&&!high}/>{wire(`M${x} 360V380`,bottom,true)}{junction(x,y)}{junction(x,20)}{junction(x,380)}
      </g> })}<text x="159" y="305">{p.freqLine??50} Hz</text>{wire('M952 20V188',bus)}{wire('M952 212V380',bus,true)}<path d="M929 188H975 M929 212H975"/>
    <text x="877" y="165">Cbus</text><text x="877" y="208">{s.vBulk.toFixed(0)}V</text></Board> }
// Signed current injected at each tap. The part beyond the last conducting tap carries zero current, even when another phase feeds the same rail.
function Rail({x,ys,amps,out}:{x:number,ys:number[],amps:number[],out:number}){
  const ysSorted=[...new Set([...ys,out])].sort((a,b)=>a-b), net=sum(amps)
  return <>{ysSorted.slice(0,-1).map((y,k)=>{
      const current=sum(amps.filter((_,i)=>ys[i]<=y))-(out<=y?net:0); return <Wire key={y} d={`M${x} ${y}V${ysSorted[k+1]}`} current={current} gold={out===388}/> })}
    {ys.map(y=><Junction key={y} x={x} y={y}/>)}{wire(`M${x} ${out}`+(out===200?'H755q9 -17 18 0':'')+'H858',net,out===388)}</> }
export function ViennaBoard({p,actions}:{p:ViennaInput,actions:ReactNode}){
  const {phase,snapshot}=usePhase(), live=getViennaPhaseState(p,phase), mode=viennaModes.find(id=>id===snapshot), s=mode?getViennaModeState(p,live.sector,mode):live
  const stage='扇区 '+s.sector+' / 6 · '+s.legs.map((l,k)=>'ABC'[k]+(l.on?(l.i<0?' ← N':' → N'):l.upper?' → +':' ← −')).join('　'), ys=[76,200,324]
  const upper=s.legs.map(l=>l.upper?l.i:0),lower=s.legs.map(l=>l.lower?l.i:0), neutral=s.legs.map(l=>l.on?l.i:0), load=p.powerOut/p.vBusTarget
  const topCap=sum(upper)-load,bottomCap=-sum(lower)-load
  return <Board inspect={(t,id)=>{
    const point=getViennaModeState(p,getViennaPhaseState(p,t).sector,viennaModes.find(m=>m===id)!)
    const row=viennaGuide(point)
    return [row,['三相电感','上母线电容','下母线电容','分裂电容再平衡'][row.current]]
  }} title="三相维也纳整流器" sector={s.sector} guide={viennaGuide(s)} stage={stage} badge={'ΔN '+s.vNeutralOffset.toFixed(1)+' V'} actions={actions}>
    <Rail x={624} ys={ys.map(y=>y-48)} amps={upper} out={12}/><Rail x={694} ys={ys} amps={neutral} out={200}/><Rail x={764} ys={ys.map(y=>y+48)} amps={lower} out={388}/>
    {s.legs.map((l,k)=>{
      const a='abc'[k],y=ys[k]
      return <g key={k}>{k>0&&wire(`M18 ${ys[k-1]}V${y}`,sum(s.legs.slice(k).map(v=>v.i)))}{junction(18,y)}{wire(`M18 ${y}H61`,l.i)}
        <Source x={86} y={y}/><text x={86} y={y-35}>{a.toUpperCase()}</text>{wire(`M111 ${y}H150 ${coil()}H284`,l.i)}<text x={198} y={y-36}>{'L'+a}</text>{junction(284,y)}
        {wire(`M284 ${y}H346`,neutral[k])}<Mosfet compact angle={-90} x={373} y={y} name={'S'+a+'1'} on={l.on} current={neutral[k]}/>
        <Mosfet compact angle={90} x={427} y={y} name={'S'+a+'2'} on={l.on} current={-neutral[k]}/>{junction(400,y)}{wire(`M454 ${y}H615q9 -17 18 0H694`,neutral[k])}
        <text className={l.on?'on':'off'} x={556} y={y-24} dominantBaseline="central" style={{fontSize:21}}>{'S'+a+(l.on?' ON':' OFF')}</text>{[-1,1].map(sign=>{
          const top=sign===-1,amp=top?upper[k]:lower[k],name='D'+a+(top?'+':'−'), level=y+sign*48
          return <g key={sign}>{wire(`M284 ${y}V${level}H458`,amp,!top)}<PowerDiode x={476} y={level} name={name} current={amp} angle={top?0:180}/>
            {wire(`M494 ${level}`+(top?'H624':'H615q9 -17 18 0H685q9 -17 18 0H764'),amp,!top)}
            <text x="325" y={y+sign*24} dominantBaseline="central" style={{fontSize:21}}>{name}</text></g> })}</g> })}{wire('M858 12V94',topCap)}{wire('M858 118V200',topCap)}
    {wire('M858 200V282',bottomCap,true)}{wire('M858 306V388',bottomCap,true)}{wire('M858 12H979V157',load)}<path d="M979 157l-10 12 20 16 -20 16 20 16 -10 14"/>
    {wire('M979 231V388H858',load,true)}<text x="932" y="205">负载</text>{junction(858,12)}{junction(858,388)}<path d="M834 94H882 M834 118H882 M834 282H882 M834 306H882"/>
    {junction(858,200)}<text x="810" y="176">N</text><text x="936" y="112">Cbus+</text><text x="936" y="300">Cbus−</text><text x="916" y="39">+{s.vBusPos.toFixed(0)}V</text>
    <text x="916" y="377">{s.vBusNeg.toFixed(0)}V</text></Board> }
