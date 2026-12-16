import { useState } from 'react'
import { GlossaryPage } from './pages/GlossaryPage'
import { OpenGlossary } from './components/TermTip'
import { LayoutShell, type Level, type Module } from './components/LayoutShell'
import { explanation } from './components/Explanation'
import { defaultCascade } from './engine/cascade'
import { type Lab, type LabState } from './engine/missions'
import { llcLab } from './pages/LlcLab'
import { pfcLab } from './pages/PfcLab'
import { cascadeLab } from './pages/CascadeLab'

const labs={llc:llcLab,pfc:pfcLab,cascade:cascadeLab}
export default function App(){
  const [active,navigate]=useState<Module>('pfc')
  const [level,setLevel]=useState<Level>('beginner')
  const [half,setHalf]=useState<1|-1>(1)
  const [states,setStates]=useState<Record<Lab,LabState>>({llc:defaultCascade,pfc:defaultCascade,cascade:defaultCascade})
  const [causes,setCauses]=useState<Partial<Record<Lab,string>>>({})
  const [query,setQuery]=useState('')
  const shell={active,onNavigate:(id:Module)=>{setQuery('');navigate(id)},level,onLevel:setLevel}
  if(active==='glossary')return <LayoutShell {...shell} canvas={<GlossaryPage initial={query}/>}/>

  const lab=active
  const state=states[lab]
  function update(patch:Partial<LabState>){
    const changed={...state,...patch}
    setCauses({...causes,[lab]:explanation(lab,state,changed)})
    setStates({...states,[lab]:changed})
  }
  const {canvas,panel}=labs[lab]({state,half,setHalf,cause:causes[lab],level,update,reset:()=>update(defaultCascade)})
  return <OpenGlossary.Provider value={id=>{setQuery(id);navigate('glossary')}}>
    <LayoutShell {...shell} canvas={canvas} console={panel}/>
  </OpenGlossary.Provider>
}
