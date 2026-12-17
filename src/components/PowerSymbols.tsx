import {memo,useLayoutEffect,useRef,useState} from 'react'
import {observePlayback,useFlowRate} from './Microscope'

// Batch nested path measurements and speed updates into one SMIL resample.
// Otherwise a particle added after pausing can remain at SVG origin (0,0).
const pending=new WeakSet<SVGSVGElement>()
function refreshPaused(svg:SVGSVGElement){
  if(!svg.animationsPaused()||pending.has(svg))return
  pending.add(svg)
  queueMicrotask(()=>{
    pending.delete(svg)
    if(svg.isConnected&&svg.animationsPaused())svg.setCurrentTime(svg.getCurrentTime())
  })
}

// A hidden board must not run an independent SMIL timeline. Keep the drawing
// mounted on pause so that a manual seek can change the conducting branches.
export function useCircuitClock(playing:boolean){
  const ref=useRef<SVGSVGElement>(null)
  // Chromium retains the previous motion transform when a paused circuit
  // changes direction. Resample at the same time after a seek or preset.
  useLayoutEffect(()=>refreshPaused(ref.current!))
  useLayoutEffect(()=>{
    const svg=ref.current!
    if(!playing){svg.pauseAnimations();return}
    return observePlayback(svg,visible=>{
      if(visible)svg.unpauseAnimations()
      else svg.pauseAnimations()
    })
  },[playing])
  return ref
}

// Adjust the local time origin when the current or microscope speed changes.
// Replacing dur alone would jump to a different fraction of the path.
function Particle({d,duration,offset,reverse,inset}:{
  d:string,duration:number,offset:number,reverse:boolean,inset:number
}){
  const motion=useRef<SVGAnimateMotionElement>(null)
  const [timing,setTiming]=useState({start:-duration*offset,period:duration})
  useLayoutEffect(()=>{
    const {start,period}=timing
    if(period===duration){
      refreshPaused(motion.current!.ownerSVGElement!)
      return
    }
    const now=motion.current!.ownerSVGElement!.getCurrentTime()
    const fraction=((now-start)/period)%1
    setTiming({start:now-(1+fraction)*duration,period:duration})
  },[duration,timing])
  const first=reverse?1-inset:inset
  return <path className="arrow" d={inset>0.27?'M-3 -2.4L3 0L-3 2.4L-2 0Z':'M-8 -6L8 0L-8 6L-5 0Z'} filter="none">
    <animateMotion key={timing.period+':'+reverse} ref={motion} path={d} rotate={reverse?'auto-reverse':'auto'}
      begin={timing.start+'s'} dur={timing.period+'s'}
      keyPoints={first+';'+(1-first)} keyTimes="0;1" calcMode="linear" repeatCount="indefinite"/>
  </path>
}

type WireProps={d:string,current:number,gold?:boolean,flow?:string}
export const Conductor=memo(function Conductor({d,current,gold=false,flow}:WireProps){
  const active=Math.abs(current)>1e-8
  const velocity=active?Math.sign(current)*(64+10*Math.round(2*Math.log2(1+Math.abs(current)))):0
  return <g data-flow={flow} data-amps={current} className={'power-wire '+(!active?'idle':gold?'returning':'feeding')}>
    <Trace d={d} velocity={velocity}/>
  </g>
})

// Exact current remains available for probes. Paths and SMIL only depend
// on geometry, direction and the displayed velocity band.
const Trace=memo(function Trace({d,velocity}:{d:string,velocity:number}){
  const ref=useRef<SVGPathElement>(null)
  const [length,setLength]=useState(0)
  useLayoutEffect(()=>{setLength(ref.current!.getTotalLength())},[d])
  const flowRate=useFlowRate()
  const active=velocity!==0
  const count=active&&length>=14?Math.max(1,Math.round(length/112)):0
  // Keep the prior finite duration when freezing the SVG timeline.
  const lastRate=useRef(1)
  useLayoutEffect(()=>{if(flowRate>0)lastRate.current=flowRate},[flowRate])
  const speed=(flowRate||lastRate.current)*Math.abs(velocity)
  const inset=length<34?0.29:9/length
  return <>
    {active&&<path d={d} strokeWidth="9" opacity=".16"/>}
    <path ref={ref} d={d}/>
    {Array.from({length:count},(_,i)=><Particle key={i} d={d} reverse={velocity<0}
      inset={inset} duration={Math.max(length*(1-2*inset),28)/speed} offset={(i+0.5)/count}/>)}
  </>
})

export const Junction=memo(function Junction({x,y}:{x:number,y:number}){
  return <circle cx={x} cy={y} r="4.5" fill="#bcf5ff" stroke="none"/>
})

// D at y = -36, S at +36. The intrinsic diode conducts from S to D.
// Rotating a pair by ±90° puts their sources at the same midpoint.
export function Mosfet({x,y,name,on,current,body=false,labelX=70,angle=0,compact=false}:{
  x:number,y:number,name:string,on:boolean,current:number,body?:boolean,labelX?:number,angle?:number,compact?:boolean
}){
  return <g data-device={name} data-on={on} data-body={body} data-amps={current}
    transform={'translate('+x+' '+y+')'} aria-label={name+(on?' ON':body?' OFF · 体二极管续流':' OFF')}>
    <FetSymbol {...{name,on,body,angle,compact,labelX}}/>
  </g>
}

const FetSymbol=memo(function FetSymbol({name,on,body,angle,compact,labelX}:{
  name:string,on:boolean,body:boolean,angle:number,compact:boolean,labelX:number
}){
  const drive=on?'#48ffb0':'#6a839a'
  const active=on||body
  return <>
    <g transform={`rotate(${angle}) scale(${compact?0.75:1})`} strokeWidth="3" strokeLinecap="round">
      <path d="M0 -36V-22 M0 22V36" stroke={active?'#c0fff1':'#6a839a'}/>
      <g className={on?'fet-live':undefined} stroke={drive}>
        <path data-gate="" d="M-21 -18V18 M-21 0H-39"/>
        <circle cx="-42" r="3.5" fill={drive}/>
        <path data-channel-path="" d="M0 -22H-12V22H0" strokeDasharray={on?undefined:'9 7'}/>
        <path d="M0 22V0H-10 M-5 -4L-11 0L-5 4"/>
      </g>
      <g data-body-diode="" stroke={body?'#ffc754':'#8da6b7'} className={body?'conduct':undefined}>
        <path d="M0 -22H16V-9 M16 9V22H0 M6 -9H26"/>
        <path d="M7 9H25L16 -7Z" fill={body?'#ffd573':'#7e96a9'}/>
      </g>
      <circle cy="-22" r="2.5" fill={drive}/><circle cy="22" r="2.5" fill={drive}/>
    </g>
    {!compact&&<><text x={labelX} y="-5">{name}</text>
      <text className={on?'on':'off'} x={labelX} y="28">{on?'ON':'OFF'}</text></>}
  </>
})

export function PowerDiode({x,y,angle=0,name,current}:{
  x:number,y:number,angle?:number,name:string,current:number
}){
  return <g data-diode={name} data-amps={current} transform={`translate(${x} ${y}) rotate(${angle})`}
    className={Math.abs(current)>1e-8?'conduct':'idle'}>
    <path d="M-18 0H-11 M11 0H18 M11 -13V13"/>
    <path d="M-11 -12L10 0L-11 12Z" fill="currentColor"/>
  </g>
}
