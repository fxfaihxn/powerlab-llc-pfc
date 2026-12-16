import {isValidElement,type ReactNode} from 'react'
import {describe,it,expect} from 'vitest'
import {searchTerms,glossary} from './glossary'
import type {LabProps} from '../components/LabControls'
import type {Channel} from '../components/Oscilloscope'
import {defaultCascade} from '../engine/cascade'
import {defaultCan,defaultI2c} from '../engine/comms'
import {defaultInterleavedPfc} from '../engine/interleavedPfc'
import {defaultVienna} from '../engine/vienna'
import {defaultDab} from '../engine/dab'
import {defaultForward} from '../engine/forward'
import {defaultFlyback} from '../engine/flyback'
import {pfcLab} from '../pages/PfcLab'
import {cascadeLab} from '../pages/CascadeLab'
import {llcLab} from '../pages/LlcLab'
import {interleavedPfcLab} from '../pages/InterleavedPfcLab'
import {viennaLab} from '../pages/ViennaLab'
import {dabLab} from '../pages/DabLab'
import {flybackLab} from '../pages/FlybackLab'
import {forwardLab} from '../pages/ForwardLab'
import {canLab,i2cLab} from '../pages/CommsLab'

// Read actual channel declarations, including hidden channels, fragments,
// monitor charts, and legacy engine views that no longer have a tab.
type View={channels?:Channel[],children?:ReactNode,scope?:ReactNode,chart?:ReactNode}
function signals(node:ReactNode):string[]{
  if(Array.isArray(node))return node.flatMap(signals)
  if(!isValidElement<View>(node))return []
  const {channels,children,scope,chart}=node.props
  return [...(channels??[]).map(c=>c.label),...signals(children),...signals(scope),...signals(chart)]
}
const noop=()=>{}
const props:LabProps={state:defaultCascade,update:noop,reset:noop,half:1,setHalf:noop}
const views=[
  ...(['boost-ccm','boost-crm','totem-pole','rectifier'] as const).map(mode=>
    pfcLab({...props,state:{...defaultCascade,pfc:{...defaultCascade.pfc,mode}}})),
  llcLab(props),cascadeLab(props),interleavedPfcLab({...defaultInterleavedPfc,phases:3},noop),
  viennaLab(defaultVienna,noop),flybackLab(defaultFlyback,noop),forwardLab(defaultForward,noop),
  dabLab(defaultDab,noop),canLab(defaultCan,noop),i2cLab(defaultI2c,noop)
]
const labels=new Set(views.flatMap(view=>signals(view.canvas)))
describe('scope dictionary coverage',()=>{
  it('discovers every lab and all signal families',()=>{
    for(const view of views)expect(signals(view.canvas).length).toBeGreaterThan(0)
    for(const id of ['Vgs(Qh)','IL3','Vbus−','Ir','Vout','Ipri','Ireset','ILk','Bit','SDA'])expect(labels.has(id)).toBe(true)
  })
  it.each([...labels,'ILo','Vcd','Vbus-','QH','QL','SL1','SL2','位填充'])('%s resolves to one exact entry',id=>{
    expect(glossary.filter(t=>t.id===id)).toHaveLength(1)
    expect(searchTerms(id).map(t=>t.id)).toEqual([id])
  })
})
