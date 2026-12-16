import {Conductor as Wire,Junction,Mosfet,PowerDiode,useCircuitClock} from './PowerSymbols'
import { useContext, useEffect, type ReactNode } from 'react'
import { CircuitBoard, Pause, Play } from 'lucide-react'
import { SpeedButton,usePhase } from './Microscope'
import { ReportStage } from './LayoutShell'
import { getInterleavedPhaseState, type InterleavedPfcInput, type simulateInterleavedPfc } from '../engine/interleavedPfc'
import { getViennaPhaseState, type ViennaInput } from '../engine/vienna'

export function Board({title,badge,stage,actions,children,warning=false,zvsPhase,sector}:{
  sector?:number
  title:string,badge:string,stage:string,actions:ReactNode,children:ReactNode,warning?:boolean,zvsPhase?:number
}){
  const report=useContext(ReportStage)
  useEffect(()=>report(stage),[stage,report])
  const {phase,playing,play,seek}=usePhase()
  const svg=useCircuitClock(playing)
  return <article className="glass pcb rectifier">
    <h2><CircuitBoard/>{title}<b className={'ml-auto '+(warning?'warn':'good')}>{badge}</b></h2>
    {sector!==undefined&&<div className="sector-picker" role="group" aria-label="定位扇区">
      {[1,2,3,4,5,6].map(n=><button key={n} aria-pressed={sector===n}
        onClick={()=>seek((n-0.5)/6)}>扇区 {n}</button>)}
    </div>}
    <div className="drawing">
      <div className="readout">{stage}</div>
      <svg ref={svg} viewBox="0 0 1000 400" aria-label={title}>{children}</svg>
      <div className="pcb-foot">{actions}</div>
    </div>
    <div className="microscope">
      {zvsPhase===undefined?<strong>相位</strong>:
        <button className="good" title="定位到 L1 反向电流经体二极管续流的死区" onClick={()=>seek(zvsPhase)}>看 ZVS</button>}
      <button className="icon" onClick={()=>play(!playing)} aria-label={playing?'暂停动画':'播放动画'}>{playing?<Pause/>:<Play/>}</button>
      <SpeedButton/>
      <input type="range" aria-label="相位游标" min="0" max="360" step="0.001" value={phase*360}
        style={{'--fill':phase*100+'%'} as React.CSSProperties}
        onPointerDown={()=>play(false)} onChange={e=>seek(e.target.valueAsNumber/360)}/>
      <span>{Math.round(phase*360)}°</span>
    </div>
  </article>
}

function Source({x,y}:{x:number,y:number}){
  return <g transform={`translate(${x} ${y})`}>
    <circle r="25" fill="#102436"/><path d="M-16 0 Q-8 -21 0 0 T16 0"/>
  </g>
}

const sum=(a:number[])=>a.reduce((x,y)=>x+y,0)
const coil='a12 12 0 0 1 24 0'.concat(' a12 12 0 0 1 24 0'.repeat(3))

export function MultiBoard({p,op,actions}:{p:InterleavedPfcInput & {freqLine?:50|60},op:ReturnType<typeof simulateInterleavedPfc>,actions:ReactNode}){
  const {phase}=usePhase()
  const s=getInterleavedPhaseState(p,op,phase)
  // Display at most 80 ns of commutation, bounded by the negative-current
  // interval. This is a visualization of the ideal model's ZVS assumption.
  const deadFraction=p.mode==='tcm'?Math.min(80e-6*op.fswKhz,op.iNeg*(1-op.duty)/op.phaseRipple):0
  const legs=s.legs.map((leg,k)=>{
    const local=(phase-k/p.phases+1)%1
    // Illustrate the final part of the reverse ramp as dead time. Current
    // commutates to the incoming device's body diode before its gate rises.
    const dead=leg.current<0&&local>1-deadFraction
    const high=dead?p.acHalfCycle<0:leg.highOn
    const i=p.acHalfCycle*leg.current
    return {x:320+k*166,y:140+k*86/(p.phases-1),i,dead,high,
      qh:'QH'+(k+1),ql:'QL'+(k+1),state:dead?'体二极管 ZVS':leg.current<0?'反向':leg.on?'储能':'同步续流'}
  })
  const arms=[...legs,{x:818,y:262,i:-s.iIn,high:s.sl1On,dead:false,qh:'SL1',ql:'SL2',state:'工频'}]
  const commutating=legs.find(l=>l.dead)
  const stage=commutating?(commutating.high?commutating.qh:commutating.ql)+' · 反向电流经体二极管续流，准备 ZVS':
    [s.sl1On?'SL1 负半周':'SL2 正半周',...legs.map((l,k)=>'L'+(k+1)+' '+l.state)].join(' · ')
  const bus=sum(arms.map(l=>l.high?l.i:0))
  return <Board title="交错并联图腾柱 PFC" stage={stage} badge={p.mode.toUpperCase()+' · '+360/p.phases+'°'} actions={actions}
    zvsPhase={deadFraction?1-deadFraction/2:undefined}>
    <Source x={42} y={200}/>
    <Wire d="M42 175V140H103" current={s.iIn}/>
    {legs.map(({x,y,i},k)=>{
      const rest=sum(legs.slice(k).map(l=>l.i))
      return <g key={x}>
        {k>0&&<Wire d={`M103 ${legs[k-1].y}V${y}`} current={rest}/>}
        <Junction x={103} y={y}/>
        <Wire d={`M103 ${y}H166 ${coil}`} current={i}/>
        <text x="136" y={y-21.5} dominantBaseline="central" style={{fontSize:20}}>{'L'+(k+1)}</text>
      </g>
    })}
    {arms.map(({x,y,i,high,dead,qh,ql},k)=>{
      const top=high?-i:0,bottom=high?0:i
      const upper=sum(arms.slice(0,k+1).map(a=>a.high?a.i:0))
      const lower=sum(arms.slice(0,k+1).map(a=>a.high?0:a.i))
      const next=arms[k+1]?.x??952
      // Arched crossings have no connection. Only the tapped junction
      // at the end of each input line connects to the half bridge.
      const lead=k===p.phases?'M42 225V262':'M262 '+y
      const hops=legs.slice(0,k).map(l=>`H${l.x-9}q9 -17 18 0`).join('')
      return <g key={qh}>
        <Wire d={lead+hops+'H'+x} current={i} gold={k===p.phases}/>
        <Wire d={`M${x} 20H${next}`} current={upper}/>
        <Wire d={`M${x} 380H${next}`} current={lower} gold/>
        <Wire d={`M${x} 20V42`} current={top}/>
        <Mosfet x={x} y={78} name={qh} current={top} on={high&&!dead} body={dead&&high}/>
        <Wire d={`M${x} 114V${y}`} current={top}/>
        <Wire d={`M${x} ${y}V288`} current={bottom} gold/>
        <Mosfet x={x} y={324} name={ql} current={bottom} on={!high&&!dead} body={dead&&!high}/>
        <Wire d={`M${x} 360V380`} current={bottom} gold/>
        <Junction x={x} y={y}/><Junction x={x} y={20}/><Junction x={x} y={380}/>
      </g>
    })}
    <text x="159" y="305">{p.freqLine??50} Hz</text>
    <Wire d="M952 20V188" current={bus}/><Wire d="M952 212V380" current={bus} gold/>
    <path d="M929 188H975 M929 212H975"/>
    <text x="877" y="165">Cbus</text><text x="877" y="208">{s.vBulk.toFixed(0)}V</text>
  </Board>
}

// Signed current injected at each tap. The part beyond the last conducting
// tap carries zero current, even when another phase feeds the same rail.
function Rail({x,ys,amps,out}:{x:number,ys:number[],amps:number[],out:number}){
  const ysSorted=[...new Set([...ys,out])].sort((a,b)=>a-b)
  const net=sum(amps)
  return <>
    {ysSorted.slice(0,-1).map((y,k)=>{
      const current=sum(amps.filter((_,i)=>ys[i]<=y))-(out<=y?net:0)
      return <Wire key={y} d={`M${x} ${y}V${ysSorted[k+1]}`} current={current} gold={out===388}/>
    })}
    {ys.map(y=><Junction key={y} x={x} y={y}/>)}
    <Wire d={`M${x} ${out}`+(out===200?'H755q9 -17 18 0':'')+'H858'} current={net} gold={out===388}/>
  </>
}

export function ViennaBoard({p,actions}:{p:ViennaInput,actions:ReactNode}){
  const {phase}=usePhase()
  const s=getViennaPhaseState(p,phase)
  const stage='扇区 '+s.sector+' / 6 · '+s.legs.map((l,k)=>'ABC'[k]+(l.on?(l.i<0?' ← N':' → N'):l.upper?' → +':' ← −')).join('　')
  const ys=[76,200,324]
  const upper=s.legs.map(l=>l.upper?l.i:0),lower=s.legs.map(l=>l.lower?l.i:0)
  const neutral=s.legs.map(l=>l.on?l.i:0)
  return <Board title="三相维也纳整流器" sector={s.sector} stage={stage} badge={'ΔN '+s.vNeutralOffset.toFixed(1)+' V'} actions={actions}>
    <Rail x={624} ys={ys.map(y=>y-48)} amps={upper} out={12}/>
    <Rail x={694} ys={ys} amps={neutral} out={200}/>
    <Rail x={764} ys={ys.map(y=>y+48)} amps={lower} out={388}/>
    {s.legs.map((l,k)=>{
      const a='abc'[k],y=ys[k]
      return <g key={k}>
        {k>0&&<Wire d={`M18 ${ys[k-1]}V${y}`} current={sum(s.legs.slice(k).map(v=>v.i))}/>}
        <Junction x={18} y={y}/>
        <Wire d={`M18 ${y}H61`} current={l.i}/>
        <Source x={86} y={y}/><text x={86} y={y-35}>{a.toUpperCase()}</text>
        <Wire d={`M111 ${y}H150 ${coil}H284`} current={l.i}/>
        <text x={198} y={y-36}>{'L'+a}</text>
        <Junction x={284} y={y}/>
        <Wire d={`M284 ${y}H346`} current={neutral[k]}/>
        <Mosfet compact angle={-90} x={373} y={y} name={'S'+a+'1'} on={l.on} current={neutral[k]}/>
        <Mosfet compact angle={90} x={427} y={y} name={'S'+a+'2'} on={l.on} current={-neutral[k]}/>
        <Junction x={400} y={y}/>
        <Wire d={`M454 ${y}H615q9 -17 18 0H694`} current={neutral[k]}/>
        <text className={l.on?'on':'off'} x={556} y={y-24} dominantBaseline="central" style={{fontSize:21}}>{'S'+a+(l.on?' ON':' OFF')}</text>
        {[-1,1].map(sign=>{
          const top=sign===-1,amp=top?upper[k]:lower[k],name='D'+a+(top?'+':'−')
          const level=y+sign*48
          return <g key={sign}>
            <Wire d={`M284 ${y}V${level}H458`} current={amp} gold={!top}/>
            <PowerDiode x={476} y={level} name={name} current={amp} angle={top?0:180}/>
            <Wire d={`M494 ${level}`+(top?'H624':'H615q9 -17 18 0H685q9 -17 18 0H764')} current={amp} gold={!top}/>
            <text x="325" y={y+sign*24} dominantBaseline="central" style={{fontSize:21}}>{name}</text>
          </g>
        })}
      </g>
    })}
    <Wire d="M858 12V94" current={sum(upper)}/><Wire d="M858 118V200" current={sum(upper)}/>
    <Wire d="M858 200V282" current={-sum(lower)} gold/><Wire d="M858 306V388" current={-sum(lower)} gold/>
    <path d="M834 94H882 M834 118H882 M834 282H882 M834 306H882"/>
    <Junction x={858} y={200}/><text x="810" y="176">N</text>
    <text x="936" y="112">Cbus+</text><text x="936" y="300">Cbus−</text>
    <text x="930" y="39">+{s.vBusPos.toFixed(0)}V</text>
    <text x="930" y="377">{s.vBusNeg.toFixed(0)}V</text>
  </Board>
}
