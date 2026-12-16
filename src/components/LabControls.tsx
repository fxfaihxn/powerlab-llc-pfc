import { useState, type CSSProperties, type ReactNode } from 'react'
import { Gauge, Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { LabState } from '../engine/missions'
import type { Level } from './LayoutShell'
import { Formula } from './Formula'

export interface LabProps {
  state:LabState
  update:(patch:Partial<LabState>)=>void
  level:Level
  reset:()=>void
}

export function Monitor({pcb,scope,chart,label='增益曲线'}:{
  pcb:ReactNode,scope:ReactNode,chart:ReactNode,label?:string
}){
  const [tab,setTab]=useState(0)
  return <>
    <div className={'monitor '+(tab===0?'selected':'')}>{pcb}</div>
    <div className="charts">
      <div className={tab===1?'selected':''}>{scope}</div>
      <div className={tab===2?'selected':''}>{chart}</div>
    </div>
    <div className="view-switch segments">
      {['电路动画','示波器',label].map((name,i)=><button key={name} aria-pressed={tab===i} onClick={()=>setTab(i)}>{name}</button>)}
    </div>
  </>
}

export function Toggle({labels,selected,change}:{labels:string[],selected:number,change:(i:number)=>void}){
  return <div className="switches">{labels.map((text,i)=>
    <button key={text} aria-pressed={selected===i} onClick={()=>change(i)}>{text}</button>)}</div>
}

export function Slider({label,value,min,max,change,unit,step=1}:{
  label:string,value:number,min:number,max:number,change:(v:number)=>void,unit:string,step?:number
}){
  const shift=(dir:number)=>change(Math.max(min,Math.min(max,+(value+dir*step).toFixed(3))))
  return <div className="slider">
    <span>{label}</span>
    <button aria-label={'减小'+label} disabled={value<=min} onClick={()=>shift(-1)}><Minus/></button>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
      disabled={max<=min} onChange={e=>change(e.target.valueAsNumber)}
      style={{'--fill': (value-min)*100/(max-min||1)+'%'} as CSSProperties}/>
    <button aria-label={'增大'+label} disabled={value>=max} onClick={()=>shift(1)}><Plus/></button>
    <output>{value.toFixed(step<0.1?2:step<1?1:0)} {unit}</output>
  </div>
}

export function Tuning({children,presets,reset}:{children:ReactNode,presets:Record<string,()=>void>,reset:()=>void}){
  return <article className="glass tuning">
    <h2><SlidersHorizontal/>参数调节 <em>Converter Tuning</em>
      <button aria-label="重置参数" className="icon ml-auto" onClick={reset}><RotateCcw/></button>
    </h2>
    <div className="presets">{Object.entries(presets).map(([label,apply])=>
      <button onClick={apply} key={label}>{label}</button>)}</div>
    {children}
  </article>
}

export function Telemetry({values,children}:{values:[string,string][],children?:ReactNode}){
  return <article className="glass telemetry">
    <h2><Gauge/>实时遥测 <em>Live Telemetry</em></h2>
    <dl>{values.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {children}
  </article>
}

export function Theory({level,title,math,description,detail}:{
  level:Level,title:string,math:string,description:string,detail:string
}){
  return <article className="glass theory">
    <h2>{level==='advanced'?title:'入门直觉'}</h2>
    {level==='advanced'&&<Formula math={math} block/>}
    <p>{level==='advanced'?detail:description}</p>
  </article>
}
