import type { Channel } from '../components/Oscilloscope'
import { sampleVin, type PfcInput, type simulatePfc } from '../engine/pfc'
import type { InterleavedPfcInput, simulateInterleavedPfc } from '../engine/interleavedPfc'

type Ramp = {duty:number, fraction:number, low:number, ripple:number, fswKhz:number}
export type MultiInput = InterleavedPfcInput & {freqLine?:50|60}

// A half line cycle starts at the 45° trigger. Integrate switching frequency
// so variable-frequency ramps stay continuous even when panning before t = 0.
function activePair(vac:number,hz:50|60,half:1|-1,gain:number,legs:number,ramps:Ramp[]):Channel[]{
  const vin=(us:number)=>sampleVin(vac,hz,half,us)
  const averageAt=(us:number)=>gain*vin(us)
  const n=ramps.length
  const stepUs=5e5/hz/n
  const cycles=[0]
  for(let i=0;i<n;i++){
    const khz=(ramps[i].fswKhz+ramps[(i+1)%n].fswKhz)/2
    cycles.push(cycles[i]+stepUs*khz/1000)
  }
  function current(us:number){
    const v=vin(us)
    if(Math.abs(v)<1e-9)return 0
    const tick=us/stepUs
    const k=Math.floor(tick),f=tick-k
    const i=((k%n)+n)%n
    const a=ramps[i],b=ramps[(i+1)%n]
    const phase=Math.floor(k/n)*cycles[n]+cycles[i]+f*stepUs*(a.fswKhz+f*(b.fswKhz-a.fswKhz)/2)/1000
    const duty=a.duty+f*(b.duty-a.duty)
    const fraction=a.fraction+f*(b.fraction-a.fraction)
    const low=a.low+f*(b.low-a.low)
    const ripple=a.ripple+f*(b.ripple-a.ripple)
    let sum=0
    for(let leg=0;leg<legs;leg++){
      const shifted=phase-leg/legs
      const t=(shifted-Math.floor(shifted))/fraction
      const ramp=t<duty?t/duty:t>=1?0:(1-t)/(1-duty)
      sum+=low+ripple*ramp
    }
    return Math.sign(v)*sum
  }
  const data=Array.from({length:2*n},(_,i)=>vin(i*stepUs))
  return [
    {label:'Vin',unit:'V',data,sampleAt:vin,caption:'Vin('+hz+'Hz@'+(half===1?45:225)+'°)'},
    {label:'Iin',unit:'A',data:data.map(v=>gain*v),sampleAt:current,averageAt}
  ]
}

export function pfcInputPair(p:PfcInput,op:ReturnType<typeof simulatePfc>,half:1|-1):Channel[]{
  const w=op.waveforms
  // The bridge-only scope already spans an entire line period in milliseconds.
  if(p.mode==='rectifier')return [
    {label:'Vin',unit:'V',data:w.map(x=>x.vIn)},
    {label:'Iin',unit:'A',data:w.map(x=>x.iIn)}
  ]
  const n=(w.length-1)/2
  const ramps=Array.from({length:n},(_,i)=>{
    const j=(i+n/4)%n
    const pt=w[j]
    return {duty:pt.duty,fraction:pt.fraction,low:pt.iInductorEnvelopeLow,
      ripple:pt.iInductorEnvelopeHigh-pt.iInductorEnvelopeLow,
      // At the zero crossing CrM has a 0/0 frequency. Use its one-sided limit.
      fswKhz:j===0?w[1].fswKhz:pt.fswKhz}
  })
  return activePair(p.vacRms,p.freqLine,half,op.powerIn/p.vacRms**2,1,ramps)
}

export function multiInputPair(p:MultiInput,op:ReturnType<typeof simulateInterleavedPfc>){
  const hz=p.freqLine??50
  const gain=op.mean/p.vacRms
  const ramps=Array.from({length:1024},(_,i)=>{
    const v=Math.abs(sampleVin(p.vacRms,hz,1,i*5e5/hz/1024))
    const mean=v*gain,duty=1-v/p.vBusTarget
    const slope=1000*v*duty/p.inductanceUh
    const ripple=p.mode==='ccm'?Math.min(1.9*mean,slope/p.fswKhz):2*(mean+op.iNeg)
    return {duty,fraction:1,low:mean-ripple/2,ripple,fswKhz:ripple?slope/ripple:op.fswKhz}
  })
  return activePair(p.vacRms,hz,p.acHalfCycle,gain*p.phases,p.phases,ramps)
}
