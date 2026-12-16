import {expect,it} from 'vitest'
import {defaultPfc,simulatePfc} from '../engine/pfc'
import {lineBusChannel} from './PfcLab'
import {defaultInterleavedPfc,simulateInterleavedPfc} from '../engine/interleavedPfc'
import {multiInputPair,pfcInputPair} from './pfcSampling'
import type {Channel} from '../components/Oscilloscope'

function checkInput([v,i]:Channel[],hz:number,half:number){
  const period=1e6/hz
  for(const t of [-10,2,period/8,2*period+2]){
    for(const [time,sign] of [[t,half],[t+period/2,-half]]){
      expect(Math.sign(v.sampleAt!(time))).toBe(sign)
      expect(Math.sign(i.sampleAt!(time))).toBe(sign)
      expect(i.averageAt!(time)/v.sampleAt!(time)).toBeCloseTo(i.averageAt!(0)/v.sampleAt!(0),10)
    }
    expect(i.averageAt!(t+period/2)).toBeCloseTo(-i.averageAt!(t),10)
  }
  expect(i.sampleAt!(period*3/8)).toBe(0)
}

it.each(['boost-ccm','boost-crm','totem-pole'] as const)(
  '%s reverses Iin with Vin after half a line cycle and retains switching ripple',mode=>{
    for(const freqLine of [50,60] as const)for(const half of [1,-1] as const){
      const p={...defaultPfc,mode,freqLine}
      const op=simulatePfc(p,half)
      const pair=pfcInputPair(p,op,half)
      checkInput(pair,freqLine,half)
      const sample=pair[1].sampleAt!
      expect(sample(0)).toBeCloseTo(op.switching[0].iIn,8)
      expect(half*sample(1000*op.ref.duty/op.ref.fswKhz)).toBeCloseTo(op.ref.iInductorEnvelopeHigh,1)
    }
  })

it.each(['ccm','crm','tcm'] as const)('interleaved %s sums legs before applying line polarity',mode=>{
  for(const phases of [2,3] as const)for(const freqLine of [50,60] as const){
    const p={...defaultInterleavedPfc,mode,phases,freqLine}
    const op=simulateInterleavedPfc(p)
    const pair=multiInputPair(p,op)
    checkInput(pair,freqLine,1)
    expect(pair[1].sampleAt!(0)).toBeCloseTo(op.switching[0].iIn,8)
    expect(pair[1].averageAt!(0)).toBeCloseTo(op.mean*phases,8)
  }
})

it('keeps bridge charging pulses near both voltage peaks',()=>{
  const p={...defaultPfc,mode:'rectifier' as const}
  const [v,i]=pfcInputPair(p,simulatePfc(p),1)
  const positive=i.data.indexOf(Math.max(...i.data)),negative=i.data.indexOf(Math.min(...i.data))
  expect(v.data[positive]).toBeGreaterThan(0.95*Math.SQRT2*p.vacRms)
  expect(v.data[negative]).toBeLessThan(-0.95*Math.SQRT2*p.vacRms)
  expect(i.data[0]).toBe(0)
})

it.each(['rectifier','boost-ccm','boost-crm','totem-pole'] as const)(
  '%s line scope keeps absolute Vbulk including its DC component and ripple',mode=>{
    const input={...defaultPfc,mode}
    const op=simulatePfc(input)
    const {data,reference}=lineBusChannel(input,op)
    // Exclude the repeated endpoint of the line period.
    const cycle=data.slice(0,-1)
    const mean=cycle.reduce((sum,v)=>sum+v,0)/cycle.length
    expect(mean).toBeGreaterThan(100)
    if(mode==='rectifier'){
      expect(mean).toBeGreaterThan(280)
      expect(mean).toBeLessThan(310)
    }else{
      expect(mean).toBeCloseTo(input.vBusTarget,1)
    }
    expect(reference).toBeGreaterThan(Math.min(...cycle))
    expect(reference).toBeLessThan(Math.max(...cycle))
    expect(Math.max(...data)-Math.min(...data)).toBeCloseTo(op.deltaVBus,8)
  }
)
