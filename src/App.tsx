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
const lessons:Record<string,{goal:string,tags:string[]}> = {
  harmonics:{goal:'PF > 0.99 · THD < 5%',tags:['电流整形','谐波失真']},
  bridgeless:{goal:'图腾柱效率提升 ≥ 1.2 个百分点',tags:['桥式整流','导通损耗']},
  zvs:{goal:'ZVS · 增益 0.95–1.05 · 效率 ≥ 96%',tags:['死区换流','谐振增益']},
  drift:{goal:'退出上飘区 · Q < 0.15 · 增益 1 ± 3%',tags:['轻载调频','品质因数']},
  'ride-through':{goal:'输入跌至 ≤ 110 V · 母线误差 < 2 V · 输出误差 < 1 V',tags:['母线储能','级联稳压']},
}
const progressKey='powerlab.completed.v1'

function readCompleted():string[]{
  try {
    const raw:unknown=JSON.parse(localStorage.getItem(progressKey)??'[]')
    return Array.isArray(raw)?missions.filter(m=>raw.includes(m.id)).map(m=>m.id):[]
  }catch{return []}
}

export default function App(){
  const [active,navigate]=useState<Module>('pfc')
  const [level,setLevel]=useState<Level>('beginner')
  const [half,setHalf]=useState<1|-1>(1)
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
          <b>0{i+1}</b><span className="lesson">{m.title}
            <small>{lessons[m.id].goal}</small>
            <span>{[labels[m.module],...lessons[m.id].tags].map(tag=><em key={tag}>{tag}</em>)}</span>
          </span>
          <small className={done.includes(m.id)?'good':''}>{done.includes(m.id)?'已通关':running[m.module]===m?'进行中':'待挑战'}</small>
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
      <article className="glass roadmap">
        <h2><CheckCircle2/>学习路径 <em>已掌握 {done.flatMap(id=>lessons[id].tags).length} / {Object.values(lessons).flatMap(l=>l.tags).length} 个知识点</em></h2>
        {(['pfc','llc','cascade'] as const).map((lab,i)=>{
          const group=missions.filter(m=>m.module===lab)
          const learned=group.filter(m=>done.includes(m.id))
          return <div key={lab}>
            <strong>0{i+1}　{labels[lab]}</strong><b>{learned.length} / {group.length}</b>
            <progress value={learned.length} max={group.length}/>
            <small>{group.map(m=><span key={m.id} className={done.includes(m.id)?'good':''}>{lessons[m.id].tags.join(' · ')}</span>)}</small>
          </div>
        })}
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
  const {canvas,panel}=labs[lab]({state,half,setHalf,cause:causes[lab],level,update,reset:()=>update(mission?.preset??defaultCascade)})
  return <LayoutShell {...shell} canvas={canvas} mini={mission&&result&&<div className="mini-progress">
    <button aria-expanded={expanded} onClick={()=>expand(!expanded)}>
      <Target/>{mission.title}<b>{result.progress}%</b>{expanded?'收起':'查看提示'}
    </button>
    {expanded&&<p>{result.diagnosticHint}</p>}
  </div>} console={<>
    {panel}
    <article className={mission?"glass tracker":"glass tracker inactive"}>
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
