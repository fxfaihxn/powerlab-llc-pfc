import {type CSSProperties,type ReactNode,useContext,useEffect,useState} from 'react'
import { Gauge, RotateCcw, SlidersHorizontal } from 'lucide-react'; import {defaultLlc} from '../engine/llc'; import {defaultPfc} from '../engine/pfc'
import { Stage } from './LayoutShell'; import {TermTip} from './TermTip'; import { Formula } from './Formula'
export const defaultLab={pfc:defaultPfc,llc:defaultLlc}
export type LabState=typeof defaultLab
export const patchInput=<T,>(p:T,set:(next:T)=>void)=>(patch:Partial<T>)=>set({...p,...patch})
export interface LabProps { cause?:string, half:1|-1, setHalf:(half:1|-1)=>void, state:LabState, update:(patch:Partial<LabState>)=>void, reset:()=>void }
export {Monitor} from './Microscope'
export function Toggle({labels,selected,change}:{labels:string[],selected:number,change:(i:number)=>void}){
  return <div className="switches">{labels.map((text,i)=><button key={text} aria-pressed={selected===i} onClick={()=>change(i)}>{text}</button>)}</div> }
export function Slider({label,value,min,max,change,unit,step=1,digits=step<0.1?2:step<1?1:0,format}:{
  format?:(value:number)=>string, label:string,value:number,min:number,max:number,change:(v:number)=>void,unit:string,step?:number,digits?:number }){
  const display=format?format(value):(value.toFixed(digits)+' '+unit).trim()
  return <div className="slider"><span>{label}</span><input type="range" aria-label={label} aria-valuetext={display} min={min} max={max} step={step} value={value}
      disabled={max<=min} onChange={e=>change(e.target.valueAsNumber)} style={{'--fill': (value-min)*100/(max-min||1)+'%'} as CSSProperties}/><output>{display}</output></div> }
export function Tuning({children,presets,reset,cause,title}:{title?:string,cause?:string,children:ReactNode,presets:Record<string,()=>void>,reset:()=>void}){
  const [lastInput,mark]=useState(0), explain=cause!==undefined
  useEffect(()=>{
    if(!lastInput||!explain)return
    const timer=setTimeout(()=>mark(0),4000); const hide=()=>{if(document.hidden)mark(0)}; document.addEventListener('visibilitychange',hide)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',hide)} },[lastInput,explain])
  return <article className="glass tuning" onInputCapture={()=>mark(Date.now())} onClickCapture={e=>{if((e.target as Element).closest('button'))mark(0)}}>
    <h2>{cause&&lastInput>0?<span className="cause" role="status">{cause}</span>:<><SlidersHorizontal/>{title??<>参数调节</>}</>}
      <button aria-label="重置参数" className="icon ml-auto" onClick={reset}><RotateCcw/></button></h2><div className="presets">{Object.entries(presets).map(([label,apply])=>
      <button onClick={apply} key={label}>{label}</button>)}</div>{children}</article> }
export function Telemetry({values,children}:{values:[string,string][],children?:ReactNode}){
  return <article className="glass telemetry"><h2><Gauge/>实时遥测</h2>
    <dl>{values.map(([label,value])=><div key={label}><dt>{label==='THD'?<TermTip id="THD"/>:label==='功率因数 PF'?<TermTip id="PF">{label}</TermTip>:label}</dt>
      <dd>{value==='ZVS'?<TermTip id="ZVS"/>:value}</dd></div>)}</dl>{children}</article> }
function CurrentStage(){ return <div className="current-stage">当前 · {useContext(Stage)}</div> }
export function Theory({title,math,description,cycle,tip,detail}:{title:string,math:string,description:ReactNode,cycle:ReactNode,tip:ReactNode,detail:ReactNode }){
  return <article className="glass theory"><h2>原理解析 <em>{title}</em></h2><section><h3>01　基本原理</h3><p>{description}</p></section>
    <section><h3>02　工作过程</h3><CurrentStage/><p>{cycle}</p></section><section><h3>03　核心公式</h3><Formula math={math} block/></section>
    <section><h3>04　调参与设计要点</h3><p>{tip}</p><p>{detail}</p></section></article> }
type NumericKey<T> = {[K in keyof T]-?:number extends T[K]?K:never}[keyof T]
type Setting<T> = [key:NumericKey<T>,label:string,min:number,max:number,unit:string,step?:number,digits?:number]
export function sliders<T extends object>(input:T,change:(patch:Partial<T>)=>void){
  return (...rows:Setting<T>[])=>rows.map(([key,label,min,max,unit,step,digits])=>
    <Slider key={String(key)} {...{label,min,max,unit,step,digits}} value={Number(input[key])} change={v=>change({[key]:v} as Partial<T>)}/>) }
export function tuning<T extends object>(input:T,set:(value:T)=>void,defaults:NoInfer<T>){
  const change=patchInput(input,set)
  function options(rows:Record<string,Partial<T>|(()=>void)>){
    const presets=Object.fromEntries(Object.entries(rows).map(([label,v])=>[label,typeof v==='function'?v:()=>set({...defaults,...v})]))
    return {presets,reset:()=>set(defaults)}
  }
  return {change,controls:sliders(input,change),options}
}
