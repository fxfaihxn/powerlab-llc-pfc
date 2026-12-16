import { useState } from 'react'
import { GlossaryPage } from './pages/GlossaryPage'
import { OpenGlossary } from './components/TermTip'
import { LayoutShell, type Module } from './components/LayoutShell'
import { explanation } from './components/Explanation'
import { defaultCascade } from './engine/cascade'
import type { LabState } from './engine/missions'
import { llcLab } from './pages/LlcLab'
import { pfcLab } from './pages/PfcLab'
import { interleavedPfcLab } from './pages/InterleavedPfcLab'
import { viennaLab } from './pages/ViennaLab'
import { defaultInterleavedPfc } from './engine/interleavedPfc'
import { defaultVienna } from './engine/vienna'
import { defaultFlyback } from './engine/flyback'
import { defaultForward } from './engine/forward'
import { defaultDab } from './engine/dab'
import { flybackLab } from './pages/FlybackLab'
import { forwardLab } from './pages/ForwardLab'
import { dabLab } from './pages/DabLab'

import {canLab,i2cLab} from './pages/CommsLab'
import {defaultCan,defaultI2c} from './engine/comms'

const labs={llc:llcLab,pfc:pfcLab}
type Lab=keyof typeof labs
export default function App(){
  const [active,navigate]=useState<Module>('pfc')
  const [half,setHalf]=useState<1|-1>(1)
  const [states,setStates]=useState<Record<Lab,LabState>>({llc:defaultCascade,pfc:defaultCascade})
  const [causes,setCauses]=useState<Partial<Record<Lab,string>>>({})
  const [query,setQuery]=useState('')
  const [multi,setMulti]=useState(defaultInterleavedPfc)
  const [vienna,setVienna]=useState(defaultVienna)
  const [flyback,setFlyback]=useState(defaultFlyback)
  const [forward,setForward]=useState(defaultForward)
  const [dab,setDab]=useState(defaultDab)
  const [can,setCan]=useState(defaultCan)
  const [i2c,setI2c]=useState(defaultI2c)
  const shell={active,onNavigate:(id:Module)=>{setQuery('');navigate(id)}}
  if(active==='glossary')return <LayoutShell {...shell} canvas={<GlossaryPage initial={query}/>}/>
  const extra={
    can:()=>canLab(can,setCan),
    i2c:()=>i2cLab(i2c,setI2c),
    interleaved:()=>interleavedPfcLab(multi,setMulti),
    vienna:()=>viennaLab(vienna,setVienna),
    flyback:()=>flybackLab(flyback,setFlyback),
    forward:()=>forwardLab(forward,setForward),
    dab:()=>dabLab(dab,setDab)
  }
  if(active!=='llc'&&active!=='pfc'){
    const {canvas,panel}=extra[active]()
    return <OpenGlossary.Provider value={id=>{setQuery(id);navigate('glossary')}}>
      <LayoutShell {...shell} canvas={canvas} console={panel}/>
    </OpenGlossary.Provider>
  }

  const lab=active
  const state=states[lab]
  function update(patch:Partial<LabState>){
    const changed={...state,...patch}
    setCauses({...causes,[lab]:explanation(lab,state,changed)})
    setStates({...states,[lab]:changed})
  }
  const {canvas,panel}=labs[lab]({state,half,setHalf,cause:causes[lab],update,reset:()=>update(defaultCascade)})
  return <OpenGlossary.Provider value={id=>{setQuery(id);navigate('glossary')}}>
    <LayoutShell {...shell} canvas={canvas} console={panel}/>
  </OpenGlossary.Provider>
}
