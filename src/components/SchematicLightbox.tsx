import {useContext,useLayoutEffect,useRef,useState,type ReactNode,type CSSProperties} from 'react'
import {CircuitBoard,Maximize2,Minus,Pause,Play,Plus,RotateCcw,X} from 'lucide-react'; import {usePhase} from './Microscope'; import {clamp} from '../engine/math'
import {Matrix,useModes,type Inspect} from './Modes'
import {TableProperties} from 'lucide-react'
import {useWheel} from './usePlot'; import {useCircuitClock} from './PowerSymbols'; import {ReportStage} from './LayoutShell'; import type {ModeGuide} from '../data/circuitModes'
export function Microscope({controls}:{controls?:ReactNode}){
  const {phase,play,playing,speed,setSpeed,seek}=usePhase(), fill=(value:number)=>({'--fill':value*100+'%'} as CSSProperties)
  return <div className="microscope">{controls??<strong>时间显微镜</strong>}
    <button className="icon" onClick={()=>play(!playing)} aria-label={playing?'暂停动画':'播放动画'}>{playing?<Pause/>:<Play/>}</button><label className="speed-control">速度
      <input type="range" aria-label="播放速度" min="0" max="2" step="0.05" value={speed} style={fill(speed/2)} onChange={e=>setSpeed(e.target.valueAsNumber)}/>
      <output>{speed.toFixed(2)}×</output></label><label className="phase-control">相位<input type="range" aria-label="相位游标" min="0" max="360" step="0.001"
        value={phase*360} style={fill(phase)} onChange={e=>{seek(e.target.valueAsNumber/360);play(true)}}/><span>{Math.round(phase*360)+'°'}</span></label></div> }
type Props={ title:string,badge:string,stage:string,warning?:boolean,actions?:ReactNode,controls?:ReactNode,
  children:ReactNode,overlay?:ReactNode,wide?:boolean,guide:ModeGuide,inspect:Inspect,sector?:number }
const origin={scale:1,x:0,y:0}
function Drawing({title,stage,actions,children,overlay,wide,expanded}:Props & {expanded:boolean}){
  const {playing}=usePhase(), svg=useCircuitClock(playing), [view,setView]=useState(origin), drag=useRef<{x:number,y:number,id:number}|null>(null)
  const units=()=>1/(svg.current?.getScreenCTM()?.a||1)
  function zoom(factor:number,dx=0,dy=0){
    setView(v=>{
      const scale=clamp(v.scale*factor,.8,3), ratio=scale/v.scale; return {scale,x:dx+(v.x-dx)*ratio,y:dy+(v.y-dy)*ratio} }) }
  useWheel(svg,(e,direction)=>{
    e.preventDefault(); const rect=svg.current!.getBoundingClientRect(); const unit=units()
    zoom(Math.exp(-direction*.14),(e.clientX-rect.left-rect.width/2)*unit,(e.clientY-rect.top-rect.height/2)*unit) },expanded)
  return <div className="drawing">{expanded&&<div className="zoom-tools"><button aria-label="缩小画布" onClick={()=>zoom(1/1.2)}><Minus/></button>
      <output>{Math.round(view.scale*100)}%</output><button aria-label="放大画布" onClick={()=>zoom(1.2)}><Plus/></button>
      <button onClick={()=>setView(origin)}><RotateCcw/>100% 复位</button></div>}<div className="readout">{stage}</div>
    <svg viewBox={wide?'0 -36 860 354':'0 0 1000 400'} ref={svg} aria-label={title} onPointerDown={e=>{
        if(!expanded||e.button!==0||(e.target as Element).closest('.hit'))return; e.currentTarget.setPointerCapture(e.pointerId)
        drag.current={x:e.clientX*units()-view.x,y:e.clientY*units()-view.y,id:e.pointerId} }} onPointerMove={e=>{
        const d=drag.current; if(d?.id===e.pointerId)setView({...view,x:e.clientX*units()-d.x,y:e.clientY*units()-d.y}) }} onLostPointerCapture={()=>{drag.current=null}}>
      <g style={{transformOrigin:'center',transform:'translate('+view.x+'px,'+view.y+'px) scale('+view.scale+')'}}>{children}</g></svg>
    {actions&&<div className="pcb-foot">{actions}</div>}{overlay}</div> }
export function Board(props:Props){
  const {title,stage,badge,warning,guide,sector}=props, [expanded,expand]=useState(false), report=useContext(ReportStage); useLayoutEffect(()=>report(stage),[stage,report])
  const model=useModes(guide,sector), [comparing,compare]=useState(false)
  const matrix=comparing&&(!model.dock||expanded)&&<Matrix guide={guide} inspect={props.inspect} model={model}/>
  const {seek,playing,snapshot}=usePhase(), dialog=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{ if(!expanded)return; const el=dialog.current!; el.showModal(); return ()=>el.close() },[expanded])
  const strip=useRef<HTMLDivElement>(null)
  useWheel(strip,e=>{ const row=strip.current!; if(!e.deltaY||row.scrollWidth<=row.clientWidth)return; e.preventDefault(); row.scrollLeft+=e.deltaY },!expanded)
  const sectors=sector&&<div className="sector-picker" role="group" aria-label="定位扇区">{[1,2,3,4,5,6].map(n=><button key={n} aria-pressed={sector===n}
      onClick={()=>seek((n-.5)/6,snapshot??'charge-all')}>扇区 {n}</button>)}</div>
  const modes=<div ref={strip} className="mode-list" role="group" aria-label="工作模态">{guide.items.map(({name},i)=><button key={name} aria-pressed={guide.current===i}
      onClick={()=>model.select(guide.items[i])}><small>{String(i+1).padStart(2,'0')}</small>{name}</button>)}</div>
  const name=guide.label??guide.items[guide.current]?.name, board=<article className={'glass pcb'+(props.wide?'':' rectifier')}>
    <h2><CircuitBoard/>{title}<b className={'ml-auto '+(warning?'warn':'good')}>{badge}</b>
      {!expanded&&<button className="expand-board" aria-haspopup="dialog" onClick={()=>expand(true)}><Maximize2/>放大</button>}</h2><Drawing {...props} expanded={expanded}/>
    {!expanded&&<div className="mode-strip"><div>{sectors}{modes}
      <button className="matrix-toggle" aria-pressed={comparing} onClick={()=>compare(!comparing)}><TableProperties/>模态对比</button></div><p title={guide.why}><b>{name}</b>{guide.why}</p></div>}<Microscope controls={props.controls}/></article>
  if(!expanded)return <>{board}{matrix}{model.dock}</>
  return <dialog className="schematic-lightbox" aria-label={title+' · 放大'} ref={dialog} onCancel={()=>expand(false)} onClick={e=>{if(e.target===e.currentTarget)expand(false)}}>
    {board}<section className="mode-panel"><h2><button aria-pressed={!comparing} onClick={()=>compare(false)}>当前详情</button>
      <button aria-pressed={comparing} onClick={()=>compare(true)}>模态对比表</button><button className="icon ml-auto" aria-label="关闭" onClick={()=>expand(false)}><X/></button></h2>{comparing?matrix:<>{sectors}{modes}
      <div className="mode-card"><small>{playing?'实时跟踪':'暂停定格'} · {sector?'扇区 '+sector+' · ':''}{badge}</small><h3>{name}</h3>
        <h4>器件开关状态</h4><p>{guide.devices.split(/(\bON\b|\bOFF\b|导通|截止)/).map((part,i)=>
          i%2?<b key={i} className={part==='ON'||part==='导通'?'active-device':'inactive-device'}>{part}</b>:part)}</p><h4>电流路径</h4><p>{guide.path}</p>
        <h4>这个状态有什么功能</h4><p>{guide.why}</p></div></>}</section></dialog> }
