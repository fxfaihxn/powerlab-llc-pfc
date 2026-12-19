import {InstallPwaButton} from './InstallPwaButton'; import {Presentation,Minimize2} from 'lucide-react'
import {createContext,useState,useEffect,useEffectEvent,type ReactNode} from 'react'
export const ReportStage=createContext<(text:string)=>void>(()=>{})
export const Stage=createContext('')
function StageProvider({children}:{children:ReactNode}){
  const [text,report]=useState(''); return <ReportStage.Provider value={report}><Stage.Provider value={text}>{children}</Stage.Provider></ReportStage.Provider> }
export type Module = 'llc' | 'pfc' | 'compare' | 'glossary' | 'interleaved' | 'vienna' | 'can' | 'i2c' | 'flyback' | 'forward' | 'dab'
const groups:{title:string,items:[Module,string][]}[]=[ {title:'AC-DC 整流',items:[['pfc','单相 PFC'],['interleaved','多相图腾柱'],['vienna','三相维也纳']]},
  {title:'DC-DC 变换',items:[['llc','LLC 谐振'],['flyback','反激 Flyback'],['forward','双管正激'],['dab','双有源桥 DAB']]}, {title:'电源通讯',items:[['can','CAN 总线'],['i2c','I2C / PMBus']]},
  {title:'拓扑对比',items:[['compare','拓扑对比']]}, {title:'术语词典',items:[['glossary','术语词典']]}, ]
export const Presenting=createContext(false)
export function useShortcut(enabled:boolean,actions:Record<string,()=>void>){
  const dispatch=useEffectEvent((e:KeyboardEvent)=>{
    const key=e.key.toLowerCase()
    if(!Object.hasOwn(actions,key))return
    e.preventDefault()
    if(!e.repeat||key.startsWith('arrow'))actions[key]()
  })
  useEffect(()=>{
    if(!enabled)return
    const onKey=(e:KeyboardEvent)=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||document.querySelector('dialog[open]'))return
      if(e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable]'))return
      dispatch(e)
    }
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[enabled])
}
interface ShellProps { active: Module, onNavigate: (id: Module) => void, canvas: ReactNode, console?: ReactNode }
export function LayoutShell({active, onNavigate, canvas, console: panel}: ShellProps) {
  const group=groups.find(g=>g.items.some(([id])=>id===active))!
  const canPresent=!!panel, [demo,setDemo]=useState(false)
  const toggle=()=>setDemo(v=>!v)
  useShortcut(canPresent,{p:toggle,escape:()=>setDemo(false)})
  return <div className={demo?'shell presenting':'shell'}><header><div className="bar"><div className="brand flex items-center">
          <svg viewBox="0 0 36 36" width="32" height="32" aria-hidden="true">
            <rect width="36" height="36" rx="10" fill="currentColor"/><path d="M5 19h6l4-10 6 18 4-10h6" fill="none" stroke="#0b2426" strokeWidth="3" strokeLinejoin="round"/>
          </svg>Power<span>Lab</span><small className="version">v7.0</small></div><nav aria-label="实验模块">
          {groups.map(g=><button key={g.title} aria-pressed={g===group} onClick={()=>{if(g!==group)onNavigate(g.items[0][0])}}>{g.title}</button>)}</nav>
        <div className="tools">{canPresent&&<button aria-pressed={demo} aria-label={demo?'退出演示':'演示模式'} title="演示模式 (P)" onClick={toggle}>
          {demo?<Minimize2/>:<Presentation/>}{demo?'退出演示':'演示模式'}<kbd>P</kbd></button>}<InstallPwaButton/></div>
      </div></header>
    {group.items.length>1&&<div role="group" aria-label="子拓扑" className="segments topology">
      <span>原理实验室</span>{group.items.map(([id,name])=><button key={id} aria-pressed={active===id} onClick={()=>onNavigate(id)}>{name}</button>)}</div>}
    {!panel?<main className={active==='compare'?'selection':'dictionary'}>{canvas}</main>:<StageProvider key={active}><main><section className="screen" aria-label="实时仿真"><Presenting.Provider value={demo}>{canvas}</Presenting.Provider></section>
      <aside aria-label="控制台">{panel}</aside></main></StageProvider>}</div> }
