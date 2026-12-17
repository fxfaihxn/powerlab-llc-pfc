import {describe, expect, it} from 'vitest'
import {defaultPfc, simulatePfc} from './pfc'
import {defaultLlc, simulateLlc, operatingPoint, boundaryFn} from './llc'

describe('PFC', () => {
  it('keeps switching and line periods and amplitudes in physical units',()=>{
    for(const vacRms of [85,265]) for(const freqLine of [50,60] as const){
      const p={...defaultPfc,vacRms,freqLine,fswKhz:125}
      const op=simulatePfc(p)
      expect(op.waveforms.at(-1)!.timeMs).toBeCloseTo(1000/freqLine)
      expect(op.switching.at(-1)!.timeUs).toBeCloseTo(8)
      expect(Math.max(...op.waveforms.map(s=>s.vIn))).toBeCloseTo(Math.SQRT2*vacRms)
      expect(simulatePfc({...p,powerOut:2000}).iPeak).toBeGreaterThan(op.iPeak)
    }
  })
  it('compares the same load at nominal line', () => {
    const bridge = simulatePfc({...defaultPfc, mode:'rectifier'})
    const ccm = simulatePfc(defaultPfc)
    const tp = simulatePfc({...defaultPfc, mode:'totem-pole'})
    expect(bridge.thd).toBeGreaterThan(50)
    expect(ccm.pf).toBeCloseTo(1 / Math.hypot(1, ccm.thd / 100), 8)
    expect(tp.efficiency - ccm.efficiency).toBeGreaterThanOrEqual(1.2)
    expect(tp.efficiency - ccm.efficiency).toBeLessThanOrEqual(2)
    expect(tp.waveforms.every(x => !x.branches.bridge)).toBe(true)
  })
  it.each(['boost-ccm','boost-crm','rectifier','totem-pole'] as const)('%s conserves power', mode => {
    for (const vacRms of [85,265]) for (const powerOut of [100,3000]) {
      const op = simulatePfc({...defaultPfc, mode, vacRms, powerOut, freqLine:60})
      expect(op.powerIn).toBeCloseTo(powerOut + op.conductionLoss + op.switchingLoss, 6)
      expect(op.minBus).toBeGreaterThan(0)
      expect(op.efficiency).toBeLessThan(100)
      if (mode === 'boost-crm') expect(op.waveforms.every(x => x.iInductorEnvelopeLow === 0)).toBe(true)
    }
  })
})

it('LLC phase, bridge scaling and periodicity', () => {
  for(const fswKhz of [40,250]){
    const op=simulateLlc({...defaultLlc,fswKhz})
    expect(op.switching.at(-1)!.timeUs).toBeCloseTo(1000/fswKhz)
  }
  const {fr,k,q} = simulateLlc(defaultLlc)
  const op = simulateLlc({...defaultLlc, fswKhz:fr})
  const full = operatingPoint({...defaultLlc, fswKhz:fr, topology:'full-bridge'})
  expect(op.gain).toBeCloseTo(1)
  expect(full.vOut).toBeCloseTo(2 * op.vOut)
  expect(full.sourceRac).toBeCloseTo(op.sourceRac / 4)
  expect(operatingPoint({...defaultLlc, fswKhz:fr * boundaryFn(q,k)}).phaseDeg).toBeCloseTo(0,8)
  expect(op.waveforms[0].iResonant).toBeCloseTo(op.waveforms[256].iResonant)
  const meanPower = op.waveforms.slice(0,-1).reduce((s,x)=>s+x.vBridge*x.iResonant,0)/256
  expect(meanPower / op.powerOut).toBeCloseTo(1,1)
})

it('rejects invalid input', () => {
  expect(()=>simulatePfc({...defaultPfc,vacRms:NaN})).toThrow(RangeError)
  expect(()=>simulateLlc({...defaultLlc,crNf:0})).toThrow(RangeError)
})
