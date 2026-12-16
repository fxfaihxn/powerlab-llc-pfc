import { type CSSProperties, type ReactNode } from 'react'
import { useContext, useEffect, useState } from 'react'
import { Gauge, Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { LabState } from '../engine/missions'
import { Stage, type Level } from './LayoutShell'
import {TermTip} from './TermTip'
import { Formula } from './Formula'

export interface LabProps {
  cause?:string
  half:1|-1
  setHalf:(half:1|-1)=>void
  state:LabState
  update:(patch:Partial<LabState>)=>void
  level:Level
  reset:()=>void
}

export {Monitor} from './Microscope'

export function Toggle({labels,selected,change}:{labels:string[],selected:number,change:(i:number)=>void}){
  return <div className="switches">{labels.map((text,i)=>
    <button key={text} aria-pressed={selected===i} onClick={()=>change(i)}>{text}</button>)}</div>
}

export function Slider({label,value,min,max,change,unit,step=1,digits=step<0.1?2:step<1?1:0}:{
  label:string,value:number,min:number,max:number,change:(v:number)=>void,unit:string,step?:number,digits?:number
}){
  const display=(value.toFixed(digits)+' '+unit).trim()
  // An exact preset (e.g. 0.1728 Ω) can fall between two manual steps.
  function shift(dir:number){
    const index=+((value-min)/step).toFixed(8)
    const next=dir>0?Math.floor(index)+1:Math.ceil(index)-1
    change(Math.max(min,Math.min(max,+(min+next*step).toFixed(4))))
  }
  return <div className="slider">
    <span>{label}</span>
    <button aria-label={'减小'+label} disabled={value<=min} onClick={()=>shift(-1)}><Minus/></button>
    <input type="range" aria-label={label} aria-valuetext={display} min={min} max={max} step={step} value={value}
      disabled={max<=min} onChange={e=>change(e.target.valueAsNumber)}
      style={{'--fill': (value-min)*100/(max-min||1)+'%'} as CSSProperties}/>
    <button aria-label={'增大'+label} disabled={value>=max} onClick={()=>shift(1)}><Plus/></button>
    <output>{display}</output>
  </div>
}

export function Tuning({children,presets,reset,cause}:{cause?:string,children:ReactNode,presets:Record<string,()=>void>,reset:()=>void}){
  const [lastInput,mark]=useState(0)
  useEffect(()=>{
    if(!lastInput)return
    const timer=setTimeout(()=>mark(0),4000)
    return ()=>clearTimeout(timer)
  },[lastInput])
  return <article className="glass tuning" onInputCapture={()=>mark(Date.now())}
    onClickCapture={e=>{if((e.target as Element).closest('button'))mark(0)}}>
    <h2>{cause&&lastInput>0?<span className="cause" role="status">{cause}</span>:<><SlidersHorizontal/>参数调节 <em>Converter Tuning</em></>}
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
    <dl>{values.map(([label,value])=><div key={label}><dt>{label==='THD'?<TermTip id="THD"/>:label==='功率因数 PF'?<TermTip id="PF">{label}</TermTip>:label}</dt>
      <dd>{value==='ZVS'?<TermTip id="ZVS"/>:value}</dd></div>)}</dl>
    {children}
  </article>
}

function CurrentStage(){
  return <div className="current-stage">当前 · {useContext(Stage)}</div>
}

export function Theory({level,title,math,description,cycle,tip,detail}:{
  level:Level,title:string,math:string,description:ReactNode,cycle:ReactNode,tip:ReactNode,detail:ReactNode
}){
  return <article className="glass theory">
    <h2>原理解析 <em>{title}</em></h2>
    {level==='advanced'?<>
      <Formula math={math} block/>
      <CurrentStage/>
      <h3>边界条件与设计要点</h3>
      <p>{detail}</p>
    </>:<>
      <section><h3>① 它是干什么的</h3><p>{description}</p></section>
      <section><h3>② 一个周期怎么工作</h3><CurrentStage/><p>{cycle}</p></section>
      <section><h3>③ 调参口诀与常见误区</h3><p>{tip}</p></section>
    </>}
  </article>
}
