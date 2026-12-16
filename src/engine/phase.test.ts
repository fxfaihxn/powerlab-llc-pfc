import {describe,expect,it} from 'vitest'
import {defaultPfc,getPfcPhaseState,simulatePfc} from './pfc'
import {defaultLlc,getLlcPhaseState,simulateLlc,deadTimeUs} from './llc'

describe('PFC switching cycle',()=>{
  it('tracks the local line voltage, inductor ramp and signed capacitor current',()=>{
    for(const vacRms of [85,220,265]){
      const p={...defaultPfc,vacRms}
      const op=simulatePfc(p)
      const d=1-vacRms/op.ref.vBusRipple
      const on=getPfcPhaseState(p,op,d/2)
      const off=getPfcPhaseState(p,op,(1+d)/2)
      expect(on.q1On && on.vgsQ1===12 && on.vdsQ1===0).toBe(true)
      expect(on.capBranch).toBe(-on.loadBranch)
      expect(off.d1On && off.vgsQ1===0 && off.vdsQ1===off.vBulk).toBe(true)
      expect(off.capBranch+off.loadBranch).toBeCloseTo(off.iInductor)
      expect(op.switching.every(x=>x.vBulk>390 && x.vBulk<410 && x.iInductor>0)).toBe(true)
      expect(new Set(op.switching.map(x=>x.vBulk)).size).toBeGreaterThan(1)
    }
  })
  it('distinguishes CrM, DCM and passive charging pulses',()=>{
    const crm=simulatePfc({...defaultPfc,mode:'boost-crm'})
    expect(crm.switching[0].iInductor).toBe(0)
    expect(crm.switching.at(-1)!.iInductor).toBe(0)
    const light=simulatePfc({...defaultPfc,powerOut:100,inductanceUh:50})
    expect(light.switching.some(x=>!x.q1On&&!x.d1On&&x.iInductor===0)).toBe(true)
    const passive=simulatePfc({...defaultPfc,mode:'rectifier'})
    expect(passive.switching.every(x=>!x.vgsQ1&&!x.switchBranch)).toBe(true)
    expect(passive.switching.some(x=>x.capBranch>0)).toBe(true)
    expect(passive.switching.some(x=>!x.bridgeBranch&&x.capBranch<0)).toBe(true)
  })
  it('routes totem-pole blanking current through the body diode',()=>{
    const p={...defaultPfc,mode:'totem-pole' as const}
    const op=simulatePfc(p)
    const blank=getPfcPhaseState(p,op,op.ref.duty+40e-6*p.fswKhz)
    expect(blank.deadTime && blank.diodeBranch>0).toBe(true)
    expect(op.switching.every(x=>!x.bridgeBranch && !(x.vgsQh&&x.vgsQl))).toBe(true)
  })
})

describe('LLC commutation',()=>{
  it.each([50,112])('keeps gates interlocked and identifies actual overlap at %i kHz',fswKhz=>{
    const p={...defaultLlc,fswKhz}
    const op=simulateLlc(p)
    expect(op.zvs).toBe(fswKhz===112)
    for(const {startUs,endUs,zvs} of op.overlapZone){
      const middle=getLlcPhaseState(p,op,(startUs+endUs)*fswKhz/2000)
      expect(middle.overlapZone).toBe(zvs?'zvs':'hard')
    }
    expect(op.switching.every(x=>!(x.q1On&&x.q2On) && x.iSecondary>=0 &&
      Math.abs(x.vdsQ1+x.vdsQ2-p.vInDc)<1e-9)).toBe(true)
    for(const start of [0,0.5]){
      const at=(us:number)=>getLlcPhaseState(p,op,start+us*fswKhz/1000)
      const before=at(deadTimeUs-0.001)
      const after=at(deadTimeUs+0.001)
      expect(before.deadTime && !before.q1On && !before.q2On).toBe(true)
      expect(before.zvsTransition).toBe(op.zvs)
      expect((start?before.vdsQ2:before.vdsQ1)===0).toBe(op.zvs)
      expect(after.hardSwitchWarning).toBe(!op.zvs)
      expect(after.vgsQ1*after.vdsQ1+after.vgsQ2*after.vdsQ2>0).toBe(!op.zvs)
      expect(at(0.21).hardSwitchWarning).toBe(false)
    }
  })
  it('wraps 360 degrees and rejects non-finite phase',()=>{
    const op=simulateLlc(defaultLlc)
    expect(getLlcPhaseState(defaultLlc,op,1)).toEqual(getLlcPhaseState(defaultLlc,op,0))
    expect(()=>getLlcPhaseState(defaultLlc,op,NaN)).toThrow(RangeError)
    expect(()=>getPfcPhaseState(defaultPfc,simulatePfc(defaultPfc),Infinity)).toThrow(RangeError)
  })
})
