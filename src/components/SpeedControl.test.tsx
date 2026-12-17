// @vitest-environment jsdom
import {expect,it,vi,afterEach} from 'vitest'
import {fireEvent,render,cleanup} from '@testing-library/react'
import {Monitor,usePhase,observePlayback} from './Microscope'
import {Microscope} from './SchematicLightbox'

function Probe(){
  const {playing,flowRate}=usePhase()
  return <><Microscope/><output data-testid="clock">{String(playing)} / {flowRate}</output></>
}

afterEach(()=>{cleanup();vi.unstubAllGlobals()})
it('freezes at 0.00×, restores Vienna speed and scales flow linearly',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener(){},removeEventListener(){}}))
  vi.stubGlobal('IntersectionObserver',class {observe(){} disconnect(){}})
  const ui=render(<Monitor pcb={<Probe/>} chart={null} scope={null} initial={[]} period={36000} defaultSpeed={.35}/>)
  const input=ui.getByLabelText('播放速度') as HTMLInputElement
  expect([input.min,input.max,input.step]).toEqual(['0','2','0.05'])
  const clock=()=>ui.getByTestId('clock').textContent
  fireEvent.change(input,{target:{value:'0'}})
  expect(clock()).toBe('false / 0')
  expect(ui.getByText('0.00×')).toBeTruthy()
  fireEvent.click(ui.getByLabelText('播放动画'))
  expect(input.value).toBe('0.35')
  for(const speed of [.05,.3,1,2]){
    fireEvent.change(input,{target:{value:String(speed)}})
    expect(clock()).toBe('true / '+speed*(8000/36000))
  }
})

it('ignores queued visibility callbacks after disconnecting a clock',()=>{
  let update!:IntersectionObserverCallback
  const disconnect=vi.fn(),change=vi.fn()
  vi.stubGlobal('IntersectionObserver',class {
    constructor(fn:IntersectionObserverCallback){update=fn}
    observe(){}
    disconnect=disconnect
  })
  const stop=observePlayback(document.body,change)
  const notify=()=>update([{isIntersecting:true,intersectionRatio:1} as IntersectionObserverEntry],{} as IntersectionObserver)
  notify()
  expect(change).toHaveBeenLastCalledWith(true)
  stop()
  expect(disconnect).toHaveBeenCalledOnce()
  expect(change).toHaveBeenLastCalledWith(false)
  change.mockClear()
  notify()
  document.dispatchEvent(new Event('visibilitychange'))
  expect(change).not.toHaveBeenCalled()
})
