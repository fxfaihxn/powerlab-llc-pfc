import {createContext,useCallback,useMemo,useContext,useEffect,useRef,useState,type ReactNode} from 'react'

function useClock(period:number) {
  const [phase,setPhase]=useState(0.21)
  const [playing,play]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [slow,setSlow]=useState(true)
  const monitor=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const change=()=>play(!motion.matches)
    motion.addEventListener('change',change)
    return ()=>motion.removeEventListener('change',change)
  },[])
  useEffect(()=>{
    if(!playing)return
    let id=0,visible=false,last=0
    function tick(now:number){
      const dt=now-last
      if(dt>=32){
        last=now
        setPhase(p=>(p+Math.min(80,dt)/(period*(slow?2:1)))%1)
      }
      id=requestAnimationFrame(tick)
    }
    function sync(){
      cancelAnimationFrame(id)
      if(visible&&!document.hidden){
        last=performance.now()
        id=requestAnimationFrame(tick)
      }
    }
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting && entry.intersectionRatio>0;sync()},{threshold:[0,0.01]})
    observer.observe(monitor.current!.closest('.screen')??monitor.current!)
    document.addEventListener('visibilitychange',sync)
    return ()=>{
      observer.disconnect()
      document.removeEventListener('visibilitychange',sync)
      cancelAnimationFrame(id)
    }
  },[period,playing,slow])
  const seek=useCallback((t:number)=>{play(false);setPhase(t)},[])
  return {phase,playing,play,slow,setSlow,monitor,seek}
}
const Clock=createContext<ReturnType<typeof useClock>|null>(null)
export const usePhase=()=>useContext(Clock)!
const Probes=createContext<{seek:(t:number)=>void,active:string[],choose:(labels:string[])=>void,probe:(label:string)=>void}|null>(null)
export const useProbes=()=>useContext(Probes)!

export function Monitor({pcb,scope,chart,label='增益曲线',scopeName='示波器',initial,period=4000}:{
  pcb:ReactNode,scope:ReactNode,chart:ReactNode,label?:string,scopeName?:string,initial:string[],period?:number
}){
  const [tab,setTab]=useState(0)
  const [pending,notify]=useState('')
  const [active,choose]=useState(initial)
  const clock=useClock(period)
  const {seek}=clock
  const probes=useMemo(()=>({active,choose,seek,probe(label:string){
    choose([label,...active.filter(x=>x!==label)])
    if(matchMedia('(max-width:1023px)').matches)notify(label)
  }}),[active,seek])
  return <Probes.Provider value={probes}><Clock.Provider value={clock}>
    <div ref={clock.monitor} className={'monitor '+(tab===0?'selected':'')}>{pcb}</div>
    <div className="charts">
      <div className={tab===1?'selected':''}>{scope}</div>
      <div className={tab===2?'selected':''}>{chart}</div>
    </div>
    <div className="view-switch segments">
      {['电路动画',scopeName,label].map((name,i)=><button key={name} aria-pressed={tab===i} className={i===1&&pending?'probe-ready':''}
        onClick={()=>{setTab(i);notify('')}}>{i===1&&pending?'查看 '+pending+' 波形':name}</button>)}
    </div>
  </Clock.Provider></Probes.Provider>
}
