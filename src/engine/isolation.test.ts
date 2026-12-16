import {describe,expect,it} from 'vitest'
import {defaultFlyback as fly,simulateFlyback} from './flyback'
import {defaultForward as fwd,simulateForward} from './forward'
import {defaultDab as dab,simulateDab} from './dab'

describe('flyback',()=>{
  it('commutates from primary to clamp to secondary without overlap',()=>{
    const op=simulateFlyback(fly)
    expect(op.mode).toBe('CCM')
    expect(op.valley).toBeGreaterThan(0)
    expect(op.vOut).toBe(12)
    expect(op.vOr).toBe(100)
    expect(op.at(0)).toMatchObject({q1On:true,d1On:false,iSec:0,vdsQ1:0})
    expect(op.at(op.duty)).toMatchObject({q1On:false,rcdOn:true,d1On:false,vdsQ1:op.vdsPeak})
    expect(op.at(0.6)).toMatchObject({d1On:true,iPri:0,rcdOn:false,vdsQ1:500})
    expect(op.at(0.99999).iSec).toBeGreaterThan(0)
    expect(op.duty*fly.vInDc).toBeCloseTo((1-op.duty-op.clampTime)*op.vOr)
  })
  it('rings around Vin only after complete demagnetization',()=>{
    const op=simulateFlyback({...fly,powerOut:10})
    expect(op.mode).toBe('DCM')
    expect(op.valley).toBe(0)
    const idle=op.switching.filter(x=>x.timeUs>10*op.end&&x.timeUs<10)
    expect(idle.length).toBeGreaterThan(100)
    expect(idle.every(x=>!x.q1On&&!x.rcdOn&&!x.d1On&&!x.iSec&&!x.iPri)).toBe(true)
    expect(Math.min(...idle.map(x=>x.vdsQ1))).toBeLessThan(400)
    expect(Math.max(...idle.map(x=>x.vdsQ1))).toBeGreaterThan(400)
  })
  it.each([10,65,150])('delivers %i W from the secondary triangle area',powerOut=>{
    const op=simulateFlyback({...fly,powerOut})
    const avg=(op.peak+op.valley)*fly.turnsRatioN*(op.end-op.duty-op.clampTime)/2
    expect(avg*op.vOut).toBeCloseTo(powerOut,8)
  })
  it('increases leakage stress until the input-referenced clamp limits it',()=>{
    const base=simulateFlyback(fly)
    const high=simulateFlyback({...fly,llkUh:35})
    expect(high.vSpike).toBeGreaterThan(base.vSpike)
    expect(high.vdsPeak).toBe(fly.vInDc+fly.rcdClampV)
    expect(Math.max(...high.switching.map(x=>x.vdsQ1))).toBe(high.vdsPeak)
    expect(simulateFlyback({...fly,llkUh:0}).vSpike).toBe(0)
    expect(simulateFlyback({...fly,vInDc:120}).duty).toBeGreaterThan(base.duty)
  })
})

describe('two-switch forward',()=>{
  it('directly feeds Lo, resets through D1/D2, then freewheels',()=>{
    const op=simulateForward(fwd)
    expect(op.vOut).toBeCloseTo(12)
    expect(op.duty).toBeCloseTo(0.36)
    expect(op.at(0)).toMatchObject({q1On:true,q2On:true,d3On:true,d4On:false})
    expect(op.at(op.duty)).toMatchObject({q1On:false,q2On:false,d1On:true,d2On:true,d4On:true})
    expect(op.at(op.duty).iReset).toBeCloseTo(op.magPeak,12)
    expect(op.at(0.9)).toMatchObject({d1On:false,d2On:false,iReset:0,iPri:0,d3On:false,d4On:true})
    expect(op.resetPower).toBeCloseTo(fwd.vInDc*op.magPeak*op.duty/2)
  })
  it.each([200,288,292,400,420])('clamps both MOSFETs at %i V and guards reset time',vInDc=>{
    const op=simulateForward({...fwd,vInDc})
    expect(op.saturationWarning).toBe(vInDc<=288)
    expect(op.resetEnd).toBeLessThan(1)
    expect(op.duty).toBeLessThan(0.5)
    expect(op.switching.every(x=>x.vgsQ1===x.vgsQ2&&x.vdsQ1===x.vdsQ2&&x.iLout>0)).toBe(true)
    expect(Math.max(...op.switching.map(x=>x.vdsQ1))).toBe(vInDc)
    if(op.saturationWarning)expect(op.vOut).toBeLessThan(12)
  })
})

describe('single phase shift DAB',()=>{
  it.each([-90,-25,0,25,90])('matches integrated power and commutations at %i degrees',phiDeg=>{
    const op=simulateDab({...dab,phiDeg})
    const d=phiDeg/180
    expect(op.power).toBeCloseTo(16000*d*(1-Math.abs(d)),8)
    expect(op.curve[phiDeg+90]).toBeCloseTo(op.power)
    let p1=0,p2=0
    for(let i=0;i<1440;i++){
      const x=op.at((i+0.5)/1440)
      p1+=x.vAb*x.iLk/1440
      p2+=x.vCd*x.iLk/1440
    }
    expect(p1).toBeCloseTo(op.power,7)
    expect(p2).toBeCloseTo(op.power,7)
    expect(op.primaryZvs&&op.secondaryZvs).toBe(phiDeg!==0)
    expect(op.switching.every(x=>x.gates.filter(Boolean).length===4&&x.gates[0]===x.gates[3]&&x.gates[4]===x.gates[7])).toBe(true)
  })
  it('reverses phase lead and retains the absolute power and losses',()=>{
    const a=simulateDab(dab),b=simulateDab({...dab,phiDeg:-25})
    expect(a.at(0).vCd).toBe(-400)
    expect(b.at(0).vCd).toBe(400)
    expect(a.power).toBe(-b.power)
    expect(a.backflowPct).toBeCloseTo(b.backflowPct)
    expect(a.efficiency).toBeCloseTo(b.efficiency)
    expect(a.backflowPct).toBeGreaterThan(0)
    expect(a.backflowPct).toBeLessThan(50)
  })
  it('loses ZVS on the low-voltage side under mismatch, recovers with load',()=>{
    const low=simulateDab({...dab,v2:36,phiDeg:5})
    const high=simulateDab({...dab,v2:60,phiDeg:-5})
    expect(low).toMatchObject({primaryZvs:true,secondaryZvs:false})
    expect(high).toMatchObject({primaryZvs:false,secondaryZvs:true})
    expect(simulateDab({...dab,v2:36,phiDeg:30}).secondaryZvs).toBe(true)
    expect(simulateDab({...dab,v2:12,turnsRatioN:400/12}).power).toBeCloseTo(simulateDab(dab).power)
  })
})

it('rejects nonphysical components, invalid phase and nonfinite controls',()=>{
  expect(()=>simulateFlyback({...fly,lmUh:NaN})).toThrow(RangeError)
  expect(()=>simulateFlyback({...fly,rcdClampV:90})).toThrow(RangeError)
  expect(()=>simulateForward({...fwd,lOutUh:0})).toThrow(RangeError)
  expect(()=>simulateDab({...dab,phiDeg:91})).toThrow(RangeError)
  expect(()=>simulateDab(dab).at(-0.01)).toThrow(RangeError)
})
