// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render} from '@testing-library/react'
import {LayoutShell} from '../components/LayoutShell'
import {Matrix,timeline,useModes} from '../components/Modes'
import {Monitor,usePhase} from '../components/Microscope'
import {ComparePage} from '../pages/ComparePage'
import {categories,differences,headers,keyOf,options} from '../data/compare'
import {flybackGuide,viennaGuide} from '../data/circuitModes'
import {defaultVienna,getViennaModeState,viennaModes,type Sector} from '../engine/vienna'
import {defaultFlyback,simulateFlyback} from '../engine/flyback'

afterEach(()=>{cleanup();vi.unstubAllGlobals()})

it('every selectable pair has three distinct, non-empty dimensions',()=>{
  expect(new Set(options.map(keyOf)).size).toBe(14)
  for(const a of options){
    expect(a.values.length).toBe(headers[a.group].length)
    for(const b of options){
      if(a===b)continue
      const rows=differences(a,b)
      expect(new Set(rows.map(([field])=>field)).size).toBe(3)
      for(const [,l,r] of rows){
        expect(l&&r).toBeTruthy()
        expect(l).not.toBe(r)
      }
    }
  }
})

it('tabs change the full table and switching to the opposite option swaps sides',()=>{
  const open=vi.fn(), ui=render(<ComparePage open={open}/>)
  categories.forEach((category,i)=>{
    fireEvent.click(ui.getByRole('button',{name:category}))
    expect(ui.getAllByRole('row')).toHaveLength(1+options.filter(o=>o.group===i).length)
  })
  fireEvent.click(ui.getByText('CAN vs I2C'))
  const [a,b]=ui.getAllByRole('combobox') as HTMLSelectElement[]
  fireEvent.change(a,{target:{value:'i2c'}})
  expect([a.value,b.value]).toEqual(['i2c','can'])
  fireEvent.change(b,{target:{value:'tcm'}})
  fireEvent.click(ui.getAllByText('打开该实验')[1])
  expect(open).toHaveBeenCalledWith(expect.objectContaining({lab:'interleaved',mode:'tcm'}))
})

it('Vienna step targets resolve to all 24 physical snapshots and wrap at sector boundaries',()=>{
  for(let i=0;i<24;i++){
    const sector=(Math.floor(i/4)+1) as Sector
    const guide=viennaGuide(getViennaModeState(defaultVienna,sector,viennaModes[i%4]))
    const {index,steps,move}=timeline(guide,sector)
    expect(steps.length).toBe(24)
    expect(index).toBe(i)
    expect(steps[index].id).toBe(viennaModes[i%4])
    expect(steps[index].t).toBe((sector-.5)/6)
    expect(move(-1)).toBe((i+23)%24)
    expect(move(1)).toBe((i+1)%24)
  }
})

const op=simulateFlyback({...defaultFlyback,powerOut:10})
function Fixture(){
  const {phase,playing}=usePhase()
  const guide=flybackGuide(op,phase), model=useModes(guide)
  return <>
    <Matrix model={model} guide={guide} inspect={t=>[flybackGuide(op,t),'输出']}/>
    <output data-testid="state">{phase}/{String(playing)}</output>
    <input/><select/><textarea/>{model.dock}
  </>
}
function mount(){
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){},removeEventListener(){}}))
  vi.stubGlobal('IntersectionObserver',class{observe(){}disconnect(){}})
  const canvas=<Monitor pcb={<Fixture/>} scope={null} chart={null} initial={[]}/>
  return render(<LayoutShell active="flyback" onNavigate={()=>{}} canvas={canvas} console={<div/>}/>)
}

it('any cell seeks the row, freezes playback and highlights the target',()=>{
  const ui=mount()
  const rows=ui.getAllByRole('row').slice(1)
  expect(rows).toHaveLength(4)
  flybackGuide(op,0).items.forEach(({t},i)=>{
    fireEvent.click(rows[i].lastElementChild!)
    expect(ui.getByTestId('state').textContent).toBe(t+'/false')
    expect(rows[i].getAttribute('aria-selected')).toBe('true')
    expect(ui.container.querySelectorAll('[aria-selected=true]')).toHaveLength(1)
  })
})

it('P, arrows, Space and Escape operate the same clock without taking keys from form fields',()=>{
  const ui=mount()
  const state=()=>ui.getByTestId('state').textContent
  const key=(key:string,target:EventTarget=window)=>fireEvent.keyDown(target as HTMLElement,{key})
  key('P')
  expect(ui.queryByText('上一模态')).toBeTruthy()
  fireEvent.click(ui.getAllByRole('row')[1])
  const first=state()
  key('ArrowRight')
  expect(state()).not.toBe(first)
  key('ArrowLeft')
  expect(state()).toBe(first)
  for(const field of ui.container.querySelectorAll('input,select,textarea')){
    for(const k of ['ArrowRight',' ','p','Escape'])expect(key(k,field)).toBe(true)
    expect(state()).toBe(first)
    expect(ui.queryByText('上一模态')).toBeTruthy()
  }
  key(' ')
  expect(state()).toMatch(/true$/)
  key('Escape')
  expect(ui.queryByText('上一模态')).toBeNull()
})
