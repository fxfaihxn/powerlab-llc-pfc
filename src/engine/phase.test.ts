import {categories,glossary,searchTerms} from '../data/glossary'
import {describe,expect,it} from 'vitest'
import {defaultPfc,getPfcPhaseState,simulatePfc} from './pfc'
import {defaultLlc,getLlcPhaseState,simulateLlc,deadTimeUs} from './llc'

describe('PFC switching cycle',()=>{
  it.each(['rectifier','boost-ccm','boost-crm'] as const)('%s alternates conducting diagonals',mode=>{
    const p={...defaultPfc,mode}
    const op=simulatePfc(p)
    const phase=mode==='rectifier'?0.24:0.2
    const pos=getPfcPhaseState(p,op,phase)
    const neg=getPfcPhaseState(p,op,phase,-1)
    expect(pos.bridgeDiodes).toEqual([true,false,false,true])
    expect(neg.bridgeDiodes).toEqual([false,true,true,false])
    expect(neg.iInductor).toBe(pos.iInductor)
    expect(neg.inductorBranch).toBe(pos.inductorBranch)
    expect(neg.iIn).toBe(-pos.iIn)
    expect(neg.vIn).toBe(-pos.vIn)
    expect(neg.acHalfCycle).toBe(-1)
    if(mode==='rectifier'){
      expect(getPfcPhaseState(p,op,0,-1).bridgeDiodes.some(Boolean)).toBe(false)
      expect(op.switching.some(s=>s.iIn<0&&s.bridgeDiodes[1]&&s.bridgeDiodes[2])).toBe(true)
    }
  })
  it('exchanges fast and slow switches on the negative half cycle',()=>{
    const p={...defaultPfc,mode:'totem-pole' as const}
    const op=simulatePfc(p)
    for(const half of [1,-1] as const){
      for(const charge of [true,false]){
        const s=getPfcPhaseState(p,op,(op.ref.duty+(charge?0:1))/2,half)
        expect([s.sl1On,s.sl2On]).toEqual([half<0,half>0])
        expect([s.vgsQh,s.vgsQl]).toEqual(charge===(half>0)?[0,12]:[12,0])
        expect(s.bridgeDiodes.some(Boolean)).toBe(false)
        expect(s.inductorBranch).toBe(half*s.iInductor)
        expect(s.qhOn?s.vdsQh:s.vdsQl).toBe(0)
        expect(s.vdsQh+s.vdsQl).toBeCloseTo(s.vBulk)
        expect(s.diodeBranch).toBe(0)
      }
      const blank=getPfcPhaseState(p,op,op.ref.duty+40e-6*p.fswKhz,half)
      expect(blank.deadTime&&blank.diodeBranch>0).toBe(true)
      expect(half>0?blank.vdsQh:blank.vdsQl).toBe(0)
    }
    expect(()=>getPfcPhaseState(p,op,0,0 as 1)).toThrow(RangeError)
    const negative=simulatePfc(p,-1)
    expect(negative.switching.every(s=>s.sl1On&&!s.sl2On&&s.iIn<=0&&s.vIn<0)).toBe(true)
    expect(negative.switching[0].qhOn).toBe(true)
    expect(negative.switching.at(-1)!.timeUs).toBeCloseTo(op.switching.at(-1)!.timeUs)
  })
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
  it('accounts for hard turn-on losses below the capacitive boundary',()=>{
    const soft=simulateLlc({...defaultLlc,fswKhz:112})
    const hard=simulateLlc({...defaultLlc,fswKhz:50})
    expect(hard.efficiency).toBeLessThan(soft.efficiency-4)
    expect(hard.efficiency).toBeLessThan(simulateLlc({...defaultLlc,fswKhz:70}).efficiency)
    expect(soft.turnOnLoss+soft.recoveryLoss+soft.cossLoss).toBe(0)
    for(const loss of [hard.turnOnLoss,hard.recoveryLoss,hard.cossLoss]) expect(loss).toBeGreaterThan(0)
    expect(hard.switchingLoss).toBeCloseTo(hard.turnOnLoss+hard.recoveryLoss+hard.cossLoss+hard.turnOffLoss)
  })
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

it('balances steady half-bridge DC input power at different loads throughout the cycle',()=>{
  const currents=[defaultLlc.rLoadOhm,2].map(rLoadOhm=>{
    const input={...defaultLlc,rLoadOhm}
    const op=simulateLlc(input)
    const {dcSupply}=op.switching[0]
    expect(dcSupply).toBeGreaterThan(0)
    expect(dcSupply*input.vInDc).toBeCloseTo(op.powerOut+op.loss,9)
    expect(op.switching.every(x=>x.dcSupply===dcSupply)).toBe(true)
    return dcSupply
  })
  expect(currents[0]).toBeGreaterThan(currents[1])
})

it('provides unique, complete entries in all four glossary categories',()=>{
  expect(glossary.length).toBeGreaterThanOrEqual(24)
  expect(new Set(glossary.map(t=>t.id)).size).toBe(glossary.length)
  expect(categories).toHaveLength(4)
  for(const category of categories)expect(searchTerms('',category).length).toBeGreaterThan(0)
  for(const t of glossary){
    expect([t.name,t.english,t.plain,t.role,t.tip].every(field=>field.trim())).toBe(true)
  }
})

it('looks up symbols, partial names and category intersections',()=>{
  expect(searchTerms(' id ')[0].name).toBe('漏极电流')
  expect(searchTerms('漏极',categories[1]).some(t=>t.id==='Id')).toBe(true)
  expect(searchTerms('Bulk')[0].id).toBe('Vbulk')
  expect(searchTerms('zvs')[0].name).toBe('零电压开关')
  expect(searchTerms('漏极',categories[3])).toEqual([])
})
