import {expect,it} from 'vitest'
import {advancePhase} from './Microscope'
import {defaultFlyback,simulateFlyback} from '../engine/flyback'

it('allocates 14% of playback to the physical clamp interval, even after a seek',()=>{
  const {duty,clampTime}=simulateFlyback(defaultFlyback)
  const advance=(t:number,dt:number)=>advancePhase(t,dt,duty,clampTime)
  expect(advance(duty,0.07)).toBeCloseTo(duty+clampTime/2,10)
  expect(advance(duty,0.14)).toBeCloseTo(duty+clampTime,10)
  for(const phase of [0.13,duty+clampTime/3,0.83]){
    expect(advance(phase,0)).toBeCloseTo(phase,10)
    expect(advance(phase,1)).toBeCloseTo(phase,10)
  }
})

it('does not reserve a teaching interval when there is no leakage spike',()=>{
  const {duty,clampTime}=simulateFlyback({...defaultFlyback,llkUh:0})
  expect(clampTime).toBe(0)
  expect(advancePhase(0.95,0.1,duty,clampTime)).toBeCloseTo(0.05,10)
})
