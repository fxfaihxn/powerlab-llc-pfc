import { useState } from 'react'
import { Award, CheckCircle2, ChevronRight, RotateCcw, Target, Trophy } from 'lucide-react'
import { LayoutShell, type Level, type Module } from './components/LayoutShell'
import { explanation } from './components/Explanation'
import { defaultCascade } from './engine/cascade'
import { missions, type Lab, type LabState, type Mission } from './engine/missions'
import { llcLab } from './pages/LlcLab'
import { pfcLab } from './pages/PfcLab'
import { cascadeLab } from './pages/CascadeLab'

const labs={llc:llcLab,pfc:pfcLab,cascade:cascadeLab}
const labels={llc:'LLC 实验室',pfc:'PFC 实验室',cascade:'两级串联'}
const progressKey='powerlab.completed.v1'

function readCompleted():string[]{
  try {
    const raw:unknown=JSON.parse(localStorage.getItem(progressKey)??'[]')
    return Array.isArray(raw)?missions.filter(m=>raw.includes(m.id)).map(m=>m.id):[]
  }catch{return []}
}

export default function App(){
  const [active,navigate]=useState<Module>('llc')
  const [level,setLevel]=useState<Level>('advanced')
  const [states,setStates]=useState<Record<Lab,LabState>>({llc:defaultCascade,pfc:defaultCascade,cascade:defaultCascade})
  const [running,setRunning]=useState<Partial<Record<Lab,Mission>>>({})
  const [causes,setCauses]=useState<Partial<Record<Lab,string>>>({})
  const [expanded,expand]=useState(false)
  const [done,save]=useState(readCompleted)
  const [storageError,setStorageError]=useState(false)
  const [selected,select]=useState(()=>missions.find(m=>!done.includes(m.id))??missions[0])

  function start(m:Mission){
    expand(false)
    setCauses({...causes,[m.module]:undefined})
    setStates({...states,[m.module]:m.preset})
    setRunning({...running,[m.module]:m})
    select(m)
    navigate(m.module)
  }
  const shell={active,onNavigate:(id:Module)=>{expand(false);navigate(id)},level,onLevel:setLevel}
  const complete=done.length===missions.length
  if(active==='missions'){
    return <LayoutShell {...shell} canvas={<article className="glass course">
      <h2><Trophy/>闯关微课 <em>Mission Lab</em><span className="ml-auto">{done.length} / 5</span></h2>
      <progress max={5} value={done.length}/>
      <div className="course-list">{missions.map((m,i)=>
        <button key={m.id} aria-pressed={selected.id===m.id} onClick={()=>select(m)}>
          <b>0{i+1}</b><span>{m.title}<small>{labels[m.module]}</small></span>
          {done.includes(m.id)?<CheckCircle2 aria-label="已完成"/>:<ChevronRight/>}
        </button>)}</div>
    </article>} console={<>
      <article className="glass briefing">
        <h2><Target/>{selected.title}</h2>
        <p>{selected[level]}</p>
        <details key={selected.id}><summary>查看提示</summary>{selected.evaluate(selected.preset).diagnosticHint}</details>
        <button className="action" onClick={()=>start(selected)}>{done.includes(selected.id)?'重新挑战':'开始挑战'} · {labels[selected.module]}</button>
        {running[selected.module]===selected&&<button className="action" onClick={()=>navigate(selected.module)}>继续实验</button>}
      </article>
      <article className={'glass award '+(complete?'earned':'')}>
        <Award/><h2>{complete?'已解锁 · 电源工程师徽章':'电源工程师徽章'}</h2>
        <p>{complete?'五项挑战全部完成':'再完成 '+(5-done.length)+' 项挑战解锁徽章'}</p>
        {storageError&&<small>浏览器存储不可用，进度仅在本次会话保留。</small>}
      </article>
    </>}/>
  }

  const lab=active
  const state=states[lab]
  const mission=running[lab]
  const cleared=missions.filter(m=>m.module===lab).every(m=>done.includes(m.id))
  const suggested=mission??missions.find(m=>m.module===lab&&!done.includes(m.id))??missions.find(m=>m.module===lab)!
  const result=mission?.evaluate(state)
  const next=missions.find(m=>!done.includes(m.id))
  function update(patch:Partial<LabState>){
    const changed={...state,...patch}
    setCauses({...causes,[lab]:explanation(lab,state,changed)})
    setStates({...states,[lab]:changed})
    if(mission&&!done.includes(mission.id)&&mission.evaluate(changed).passed){
      const ids=[...done,mission.id]
      save(ids)
      try{ localStorage.setItem(progressKey,JSON.stringify(ids));setStorageError(false) }
      catch{setStorageError(true)}
    }
  }
  const {canvas,panel}=labs[lab]({state,cause:causes[lab],level,update,reset:()=>update(mission?.preset??defaultCascade)})
  return <LayoutShell {...shell} canvas={canvas} mini={mission&&result&&<div className="mini-progress">
    <button aria-expanded={expanded} onClick={()=>expand(!expanded)}>
      <Target/>{mission.title}<b>{result.progress}%</b>{expanded?'收起':'查看提示'}
    </button>
    {expanded&&<p>{result.diagnosticHint}</p>}
  </div>} console={<>
    {panel}
    <article className="glass tracker">
      <h2><Target/>关卡 {missions.indexOf(suggested)+1} · {suggested.title}
        <b className="ml-auto">{result?.progress??(done.includes(suggested.id)?100:0)}%</b>
        {mission&&<button className="icon" aria-label="重置关卡" onClick={()=>start(mission)}><RotateCcw/></button>}
      </h2>
      <progress max={100} value={result?.progress??(done.includes(suggested.id)?100:0)}/>
      <div>
        <p>{result?.passed?'目标已达成 ✓':suggested[level]}</p>
        {cleared&&(!mission||result?.passed)?<button className="action" onClick={()=>navigate(next?.module??'missions')}>
          本模块已全部通关 ✓ · {next?'前往下一模块':'查看徽章'}
        </button>:!mission?<button className="action" onClick={()=>start(suggested)}>开始挑战</button>:
          result?.passed?<button className="action" onClick={()=>next?start(next):navigate('missions')}>{next?'下一关':'查看徽章'}</button>:
          <button className="action" onClick={()=>navigate('missions')}>查看目标</button>}
      </div>
      {mission&&result&&!result.passed&&<details key={mission.id}><summary>查看提示</summary>{result.diagnosticHint}</details>}
      {storageError&&<small>当前进度未能写入本地存储</small>}
    </article>
  </>}/>
}
