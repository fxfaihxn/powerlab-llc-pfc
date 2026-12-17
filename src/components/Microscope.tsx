import {createContext,useCallback,useMemo,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react'

type SlowWindow={start:number,width:number}
// Only playback time is stretched. Sliders, scope cursors and snapshots
// all use physical phase, including when resuming from a manual seek.
export function advancePhase(phase:number,delta:number,start:number,width:number){
  if(width<=0||width>=0.14)return (phase+delta)%1
  const scale=0.86/(1-width)
  const begin=start*scale
  const visual=phase<start?phase*scale:phase<start+width?
    begin+(phase-start)*0.14/width:1-(1-phase)*scale
  const next=(visual+delta)%1
  return next<begin?next/scale:next<begin+0.14?
    start+(next-begin)*width/0.14:1-(1-next)/scale
}
// One visibility policy for the phase loop and SVG timelines. Ignore
// queued IntersectionObserver entries after a pause or a module switch.
export function observePlayback(el:Element,change:(visible:boolean)=>void){
  let visible=el.getClientRects().length>0,disposed=false
  function sync(){if(!disposed)change(visible&&!document.hidden)}
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting&&entry.intersectionRatio>0
    sync()
  },{threshold:[0,.01]})
  observer.observe(el)
  document.addEventListener('visibilitychange',sync)
  sync()
  return ()=>{
    disposed=true
    observer.disconnect()
    document.removeEventListener('visibilitychange',sync)
    change(false)
  }
}

function useClock(period:number,window?:SlowWindow,defaultSpeed=0.5) {
  const [phase,setPhase]=useState(0.21)
  const [running,run]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [speed,setRate]=useState(defaultSpeed)
  // Keep the animation loop alive during a continuous speed drag.
  const rate=useRef(speed)
  useLayoutEffect(()=>{rate.current=speed},[speed])
  const [snapshot,freeze]=useState<string>()
  const playing=running&&speed>0
  const play=useCallback((on:boolean)=>{
    if(on){
      freeze(undefined)
      setRate(v=>v||defaultSpeed)
    }
    run(on)
  },[defaultSpeed])
  const setSpeed=(v:number)=>{
    if(!Number.isFinite(v)||v<0||v>2)return
    setRate(v)
    if(v>0&&speed===0)play(true)
  }
  const start=window?.start??0,width=window?.width??0
  const monitor=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const change=()=>play(!motion.matches)
    motion.addEventListener('change',change)
    return ()=>motion.removeEventListener('change',change)
  },[play])
  useEffect(()=>{
    if(!playing||period<=0)return
    let id=0,last=0
    function tick(now:number){
      const dt=now-last
      if(dt>0){
        last=now
        setPhase(p=>advancePhase(p,Math.min(80,dt)*rate.current/period,start,width))
      }
      id=requestAnimationFrame(tick)
    }
    const el=monitor.current!
    return observePlayback(el.closest('.screen')??el,visible=>{
      cancelAnimationFrame(id)
      if(visible){
        last=performance.now()
        id=requestAnimationFrame(tick)
      }
    })
  },[period,playing,start,width])
  const seek=useCallback((t:number,id?:string)=>{run(false);freeze(id);setPhase(t)},[])
  const flowRate=speed*Math.min(2,8000/Math.max(1,period))
  return {phase,playing,play,snapshot,setSpeed,speed,flowRate,monitor,seek}
}
const Clock=createContext<ReturnType<typeof useClock>|null>(null)
export const usePhase=()=>useContext(Clock)!
const Probes=createContext<{seek:(t:number)=>void,active:string[],choose:(labels:string[])=>void,probe:(label:string)=>void}|null>(null)
export const useProbes=()=>useContext(Probes)!

const FlowRate=createContext(1)
export const useFlowRate=()=>useContext(FlowRate)

export function Monitor({pcb,scope,chart,initial,period=4000,slowWindow,defaultSpeed}:{
  slowWindow?:SlowWindow,defaultSpeed?:number
  pcb:ReactNode,scope:ReactNode,chart:ReactNode,initial:string[],period?:number
}){
  const [active,choose]=useState(initial)
  const clock=useClock(period,slowWindow,defaultSpeed)
  const {seek}=clock
  const probes=useMemo(()=>({active,choose,seek,probe(label:string){
    choose([label,...active.filter(x=>x!==label)])
  }}),[active,seek])
  return <Probes.Provider value={probes}><Clock.Provider value={clock}>
    <div ref={clock.monitor} className="monitor"><FlowRate.Provider value={clock.flowRate}>{pcb}</FlowRate.Provider></div>
    <div className="charts"><div>{scope}</div><div>{chart}</div></div>
  </Clock.Provider></Probes.Provider>
}
