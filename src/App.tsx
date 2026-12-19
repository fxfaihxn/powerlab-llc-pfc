import { useMemo, useState } from 'react'; import { GlossaryPage } from './pages/GlossaryPage'; import { OpenGlossary } from './components/TermTip'
import { LayoutShell, type Module } from './components/LayoutShell'; import { explanation } from './components/Explanation'
import {defaultLab,type LabState} from './components/LabControls'; import { llcLab } from './pages/LlcLab'; import { pfcLab } from './pages/PfcLab'
import { interleavedPfcLab } from './pages/InterleavedPfcLab'; import { viennaLab } from './pages/ViennaLab'; import { defaultInterleavedPfc } from './engine/interleavedPfc'
import { defaultVienna } from './engine/vienna'; import { defaultFlyback } from './engine/flyback'; import { defaultForward } from './engine/forward'
import { defaultDab } from './engine/dab'; import { flybackLab } from './pages/FlybackLab'; import { forwardLab } from './pages/ForwardLab'; import { dabLab } from './pages/DabLab'
import {canLab,i2cLab} from './pages/CommsLab'; import {defaultCan,defaultI2c} from './engine/comms'
import {ComparePage} from './pages/ComparePage'
const initial={interleaved:defaultInterleavedPfc,vienna:defaultVienna,flyback:defaultFlyback, forward:defaultForward,dab:defaultDab,can:defaultCan,i2c:defaultI2c}
type Inputs=typeof initial
type Lab=keyof LabState
export default function App(){
  const [active,navigate]=useState<Module>('pfc'), [half,setHalf]=useState<1|-1>(1), [states,setStates]=useState<Record<Lab,LabState>>({llc:defaultLab,pfc:defaultLab})
  const [causes,setCauses]=useState<Partial<Record<Lab,string>>>({}), [query,setQuery]=useState(''), [inputs,setInputs]=useState(initial)
  const view=useMemo(()=>{
    const set=<K extends keyof Inputs>(key:K)=>(value:Inputs[K])=> setInputs(prev=>({...prev,[key]:value}))
    switch(active){
      case 'compare': return {canvas:<ComparePage open={o=>{
        if(o.lab==='pfc')setStates(prev=>({...prev,pfc:{...prev.pfc,pfc:{...prev.pfc.pfc,mode:o.mode}}}))
        if(o.lab==='interleaved')setInputs(prev=>({...prev,interleaved:{...prev.interleaved,mode:o.mode}}))
        navigate(o.lab)
      }}/>,panel:undefined}
      case 'glossary': return {canvas:<GlossaryPage initial={query}/>,panel:undefined}
      case 'can': return canLab(inputs.can,set(active))
      case 'i2c': return i2cLab(inputs.i2c,set(active))
      case 'interleaved': return interleavedPfcLab(inputs.interleaved,set(active))
      case 'vienna': return viennaLab(inputs.vienna,set(active))
      case 'flyback': return flybackLab(inputs.flyback,set(active))
      case 'forward': return forwardLab(inputs.forward,set(active))
      case 'dab': return dabLab(inputs.dab,set(active)) }
    const state=states[active]
    const update=(patch:Partial<LabState>)=>{
      const changed={...state,...patch}; setCauses(prev=>({...prev,[active]:explanation(active,state,changed)})); setStates(prev=>({...prev,[active]:changed})) }
    const lab=active==='llc'?llcLab:pfcLab; return lab({state,half,setHalf,cause:causes[active],update,reset:()=>update(defaultLab)}) },[active,inputs,states,half,causes,query])
  return <OpenGlossary.Provider value={id=>{setQuery(id);navigate('glossary')}}>
    <LayoutShell active={active} onNavigate={id=>{setQuery('');navigate(id)}} canvas={view.canvas} console={view.panel}/></OpenGlossary.Provider> }
