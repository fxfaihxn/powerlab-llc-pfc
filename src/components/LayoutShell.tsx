import {InstallPwaButton} from './InstallPwaButton'
import type {ReactNode} from 'react'
import type {Lab} from '../engine/missions'

export type Module = Lab | 'missions'
export type Level = 'beginner' | 'advanced'

const labels = {
  pfc: 'PFC 实验室', llc: 'LLC 实验室', cascade: '两级串联', missions: '闯关微课',
}

interface ShellProps {
  active: Module
  onNavigate: (id: Module) => void
  level: Level
  onLevel: (level: Level) => void
  canvas: ReactNode
  mini?: ReactNode
  console: ReactNode
}

export function LayoutShell({active, onNavigate, level, onLevel, canvas, mini, console: panel}: ShellProps) {
  return <div className="shell">
    <header>
      <div className="bar">
        <div className="brand flex items-center">
          <svg width="38" height="38" viewBox="0 0 38 38" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M1 3h10v4a4 4 0 0 1 0 8 4 4 0 0 1 0 8 4 4 0 0 1 0 8v4H1M37 3H27v4a4 4 0 0 0 0 8 4 4 0 0 0 0 8 4 4 0 0 0 0 8v4h10M18 6v26m3-26v26"/>
          </svg>
          POWER<span>LAB</span><small className="version">v3.0</small>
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
    <main>
      <section key={'screen-'+active} className="screen" aria-label="实时仿真">{canvas}</section>
      {mini}
      <aside key={active} aria-label="控制台">{panel}</aside>
    </main>
  </div>
}
