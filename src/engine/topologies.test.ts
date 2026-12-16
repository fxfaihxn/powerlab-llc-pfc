import { describe,expect,it } from 'vitest'
import { defaultPfc,sampleVin,simulatePfc } from './pfc'
import { defaultInterleavedPfc as multi,getInterleavedPhaseState,simulateInterleavedPfc } from './interleavedPfc'
import { defaultVienna,getViennaPhaseState,simulateVienna } from './vienna'

describe('continuous Vin (μs)',()=>{
  it.each([50,60] as const)('%i Hz: trigger, slope, peaks and periodicity',freq=>{
    const period=1e6/freq
    for(const half of [1,-1] as const){
      const read=(t:number)=>sampleVin(220,freq,half,t)
      const s=simulatePfc({...defaultPfc,freqLine:freq},half).switching
      expect(read(0)).toBeCloseTo(220*half)
      expect(s.at(-1)!.vIn).toBeCloseTo(read(10),9)
      expect(half*(read(10)-read(0))).toBeGreaterThan(0.6)
      expect(read(period/8)).toBeCloseTo(half*Math.SQRT2*220)
      expect(read(5*period/8)).toBeCloseTo(-half*Math.SQRT2*220)
      expect(read(-period)).toBeCloseTo(read(0))
    }
  })
})

describe('interleaved totem pole',()=>{
  for(const phases of [2,3] as const)for(const mode of ['ccm','crm','tcm'] as const){
    it(phases+' legs '+mode+' share power and interleave',()=>{
      const p={...multi,mode,phases}
      const op=simulateInterleavedPfc(p)
      const s=op.switching.slice(0,-1)
      const total=s.map(x=>x.iTotal)
      expect(total.reduce((a,b)=>a+b)/s.length*p.vacRms*op.efficiency/100).toBeCloseTo(p.powerOut,4)
      expect(Math.max(...total)-Math.min(...total)).toBeCloseTo(op.totalRipple,6)
      expect(op.cancellationPct).toBeCloseTo(100*(1-op.totalRipple/(phases*op.phaseRipple)))
      expect(op.cancellationPct).toBeGreaterThan(50)
      expect(s.every(x=>x.iTotal===x.iL1+x.iL2+(x.iL3??0))).toBe(true)
      expect(s[600/phases].iL2).toBeCloseTo(s[0].iL1)
      if(phases===3)expect(s[400].iL3).toBeCloseTo(s[0].iL1)
      const min=Math.min(...s.map(x=>x.iL1))
      if(mode==='ccm')expect(min).toBeGreaterThan(0)
      if(mode==='crm')expect(min).toBe(0)
      if(mode==='tcm'){
        expect(min).toBeLessThan(0)
        expect(min).toBeCloseTo(-op.iNeg)
        expect(op.efficiency).not.toBe(op.ccmEfficiency)
      }
      expect(op.zvsAchieved).toBe(mode==='tcm')
      expect(s[0].vgs1).not.toBe(s[0].vgs2)
      expect(new Set(s.map(x=>x.vBulk)).size).toBeGreaterThan(1)
    })
  }
  it('cancels exactly at D=0.5, reverses the active devices on negative half',()=>{
    const p={...multi,vacRms:200}
    const op=simulateInterleavedPfc(p)
    expect(op.cancellationPct).toBeCloseTo(100)
    const neg=getInterleavedPhaseState(p,op,0,-1)
    expect(neg.sl1On&&!neg.sl2On&&neg.legs[0].highOn&&!neg.legs[0].lowOn).toBe(true)
    expect(neg.iIn).toBeCloseTo(-op.switching[0].iIn)
  })
  it('retains CCM margin at light load, rejects invalid inputs',()=>{
    const op=simulateInterleavedPfc({...multi,powerOut:500,inductanceUh:30})
    expect(op.valley).toBeGreaterThan(0)
    expect(op.fswKhz).toBeGreaterThan(multi.fswKhz)
    expect(()=>simulateInterleavedPfc({...multi,inductanceUh:NaN})).toThrow(RangeError)
  })
})

describe('Vienna',()=>{
  it('sequences six sectors with exclusive conduction and three pole levels',()=>{
    const {waveforms:w,van}=simulateVienna(defaultVienna)
    expect([...new Set(w.map(x=>x.sector))]).toEqual([1,2,3,4,5,6])
    expect(new Set(van)).toEqual(new Set([-400,0,400]))
    expect(w.every(x=>x.legs.every(l=>+l.on + +l.upper + +l.lower===1 &&
      (!l.upper||l.i>0)&&(!l.lower||l.i<0)))).toBe(true)
    expect(w.every(x=>x.van===(x.sa?0:x.va>0?400:-400))).toBe(true)
  })
  it.each([50,60] as const)('balanced %i Hz 120° source and power',freqLine=>{
    const op=simulateVienna({...defaultVienna,freqLine})
    const w=op.waveforms
    expect(w.at(-1)!.timeMs).toBeCloseTo(1000/freqLine)
    expect(w[400].vb).toBeCloseTo(w[0].va)
    expect(w[800].vc).toBeCloseTo(w[0].va)
    expect(w.every(x=>Math.abs(x.va+x.vb+x.vc)<1e-9&&Math.abs(x.va*x.ia+x.vb*x.ib+x.vc*x.ic-15000)<1e-8)).toBe(true)
    expect(op.pf).toBeGreaterThan(0.995)
    expect(op.thd).toBeLessThan(3)
  })
  it('balances split rails without changing bus voltage',()=>{
    for(const neutralBalance of [true,false]){
      const p={...defaultVienna,neutralBalance}
      const s=getViennaPhaseState(p,1/12)
      expect(s.vBusPos-s.vBusNeg).toBeCloseTo(800)
      expect(s.vBusPos+s.vNeutralOffset).toBeCloseTo(400)
      expect(s.vNeutralOffset).toBeCloseTo(neutralBalance?0:43.2)
    }
    expect(()=>simulateVienna({...defaultVienna,vLineRms:441})).toThrow(RangeError)
  })
})
