import {createContext,useCallback,useMemo,useContext,useEffect,useRef,useState,type ReactNode} from 'react'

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
function useClock(period:number,window?:SlowWindow,medium=false) {
  const [phase,setPhase]=useState(0.21)
  const [playing,play]=useState(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [gear,setGear]=useState(medium?1:0)
  const speed=[0.5,1,2][gear]
  const start=window?.start??0,width=window?.width??0
  const monitor=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)')
    const change=()=>play(!motion.matches)
    motion.addEventListener('change',change)
    return ()=>motion.removeEventListener('change',change)
  },[])
  useEffect(()=>{
    if(!playing||period<=0)return
    let id=0,visible=false,last=0
    function tick(now:number){
      const dt=now-last
      if(dt>=32){
        last=now
        setPhase(p=>advancePhase(p,Math.min(80,dt)*speed/period,start,width))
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
  },[period,playing,speed,start,width])
  const seek=useCallback((t:number)=>{play(false);setPhase(t)},[])
  const flowRate=speed*Math.min(2,8000/Math.max(1,period))
  return {phase,playing,play,gear,setGear,speed,flowRate,monitor,seek}
}
const Clock=createContext<ReturnType<typeof useClock>|null>(null)
export const usePhase=()=>useContext(Clock)!
export function SpeedButton(){
  const {gear,setGear,speed}=usePhase()
  return <button className="icon" aria-label="切换速度" title={'播放速度 '+speed+'×'}
    onClick={()=>setGear(g=>(g+1)%3)}>{['慢','中','快'][gear]}</button>
}
const Probes=createContext<{seek:(t:number)=>void,active:string[],choose:(labels:string[])=>void,probe:(label:string)=>void}|null>(null)
export const useProbes=()=>useContext(Probes)!

export function Monitor({pcb,scope,chart,label='增益曲线',scopeName='示波器',initial,period=4000,boardName='电路动画',slowWindow,medium}:{
  slowWindow?:SlowWindow,medium?:boolean
  pcb:ReactNode,scope:ReactNode,chart:ReactNode,label?:string,scopeName?:string,initial:string[],period?:number,boardName?:string
}){
  const [tab,setTab]=useState(0)
  const [pending,notify]=useState('')
  const [active,choose]=useState(initial)
  const clock=useClock(period,slowWindow,medium)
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
      {[boardName,scopeName,label].map((name,i)=><button key={name} aria-pressed={tab===i} className={i===1&&pending?'probe-ready':''}
        onClick={()=>{setTab(i);notify('')}}>{i===1&&pending?'查看 '+pending+' 波形':name}</button>)}
    </div>
  </Clock.Provider></Probes.Provider>
}
