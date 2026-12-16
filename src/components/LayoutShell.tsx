import {InstallPwaButton} from './InstallPwaButton'
import {createContext,useState,type ReactNode} from 'react'

// Only the stage readout subscribes to the animated description.
export const ReportStage=createContext<(text:string)=>void>(()=>{})
export const Stage=createContext('')
function StageProvider({children}:{children:ReactNode}){
  const [text,report]=useState('')
  return <ReportStage.Provider value={report}><Stage.Provider value={text}>{children}</Stage.Provider></ReportStage.Provider>
}

export type Module = 'llc' | 'pfc' | 'glossary' | 'interleaved' | 'vienna' | 'can' | 'i2c' | 'flyback' | 'forward' | 'dab'

const groups:{title:string,items:[Module,string][]}[]=[
  {title:'AC-DC 整流',items:[['pfc','单相 PFC'],['interleaved','多相图腾柱'],['vienna','三相维也纳']]},
  {title:'DC-DC 变换',items:[['llc','LLC 谐振'],['flyback','反激 Flyback'],['forward','双管正激'],['dab','双有源桥 DAB']]},
  {title:'电源通讯',items:[['can','CAN 总线'],['i2c','I2C / PMBus']]},
  {title:'术语词典',items:[['glossary','术语词典']]},
]

interface ShellProps {
  active: Module
  onNavigate: (id: Module) => void
  canvas: ReactNode
  console?: ReactNode
}

export function LayoutShell({active, onNavigate, canvas, console: panel}: ShellProps) {
  const group=groups.find(g=>g.items.some(([id])=>id===active))!
  return <div className="shell">
    <header>
      <div className="bar">
        <div className="brand flex items-center">
          <svg width="38" height="38" viewBox="0 0 38 38" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M1 3h10v4a4 4 0 0 1 0 8 4 4 0 0 1 0 8 4 4 0 0 1 0 8v4H1M37 3H27v4a4 4 0 0 0 0 8 4 4 0 0 0 0 8 4 4 0 0 0 0 8v4h10M18 6v26m3-26v26"/>
          </svg>
          POWER<span>LAB</span><small className="version">v5.0</small>
          <InstallPwaButton/>
        </div>
        <nav aria-label="实验模块">
          {groups.map(g=><button key={g.title} aria-pressed={g===group}
            onClick={()=>{if(g!==group)onNavigate(g.items[0][0])}}>{g.title}</button>)}
        </nav>
      </div>
    </header>
    {group.items.length>1&&<div role="group" aria-label="子拓扑" className="segments topology">
      {group.items.map(([id,name])=><button key={id} aria-pressed={active===id} onClick={()=>onNavigate(id)}>{name}</button>)}
    </div>}
    {!panel?<main className="dictionary">{canvas}</main>:<StageProvider key={active}><main>
      <section key={'screen-'+active} className="screen" aria-label="实时仿真">{canvas}</section>
      <aside key={active} aria-label="控制台">{panel}</aside>
    </main></StageProvider>}
  </div>
}
