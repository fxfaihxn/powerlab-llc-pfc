import type {Lab} from '../engine/missions'
import {InstallPwaButton} from './InstallPwaButton'
import {createContext,useState,type ReactNode} from 'react'

// Only the stage readout subscribes to the animated description.
export const ReportStage=createContext<(text:string)=>void>(()=>{})
export const Stage=createContext('')
function StageProvider({children}:{children:ReactNode}){
  const [text,report]=useState('')
  return <ReportStage.Provider value={report}><Stage.Provider value={text}>{children}</Stage.Provider></ReportStage.Provider>
}

export type Module = Lab | 'glossary'
export type Level = 'beginner' | 'advanced'

const labels = {
  pfc: 'PFC 实验室', llc: 'LLC 实验室', cascade: '两级串联', glossary: '术语词典',
}

interface ShellProps {
  active: Module
  onNavigate: (id: Module) => void
  level: Level
  onLevel: (level: Level) => void
  canvas: ReactNode
  console?: ReactNode
}

export function LayoutShell({active, onNavigate, level, onLevel, canvas, console: panel}: ShellProps) {
  return <div className="shell">
    <header>
      <div className="bar">
        <div className="brand flex items-center">
          <svg width="38" height="38" viewBox="0 0 38 38" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M1 3h10v4a4 4 0 0 1 0 8 4 4 0 0 1 0 8 4 4 0 0 1 0 8v4H1M37 3H27v4a4 4 0 0 0 0 8 4 4 0 0 0 0 8 4 4 0 0 0 0 8v4h10M18 6v26m3-26v26"/>
          </svg>
          POWER<span>LAB</span><small className="version">v4.0</small>
          <InstallPwaButton/>
        </div>
        <nav aria-label="实验模块">
          {(Object.keys(labels) as Module[]).map(id =>
            <button key={id} aria-pressed={active === id} onClick={() => onNavigate(id)}>{labels[id]}</button>)}
        </nav>
        <div className="segments" aria-label="教学模式" role="group">
          <button onClick={() => onLevel('beginner')} aria-pressed={level === 'beginner'}>入门直觉</button>
          <button onClick={() => onLevel('advanced')} aria-pressed={level === 'advanced'}>进阶工程</button>
        </div>
      </div>
    </header>
    {active==='glossary'?<main className="dictionary">{canvas}</main>:<StageProvider key={active}><main>
      <section key={'screen-'+active} className="screen" aria-label="实时仿真">{canvas}</section>
      <aside key={active} aria-label="控制台">{panel}</aside>
    </main></StageProvider>}
  </div>
}
