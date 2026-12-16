import { range, samples } from './math'
import { busCapF, sampleVin } from './pfc'

export interface InterleavedPfcInput {
  phases:2|3
  mode:'ccm'|'crm'|'tcm'
  vacRms:number
  vBusTarget:number
  powerOut:number
  fswKhz:number
  inductanceUh:number
  acHalfCycle:1|-1
}
export const defaultInterleavedPfc:InterleavedPfcInput={
  phases:2,mode:'ccm',vacRms:220,vBusTarget:400,powerOut:3000,
  fswKhz:100,inductanceUh:150,acHalfCycle:1
}

// Local operating point at |sin θ| = 1/√2. Effective pair capacitance in F.
const coss=200e-12
function operatingPoint(p:InterleavedPfcInput,mode=p.mode){
  const {phases:n,vacRms:v,vBusTarget:bus,powerOut:power}=p
  const duty=1-v/bus
  const L=p.inductanceUh*1e-6
  const iNeg=mode==='tcm'?1.15*bus*Math.sqrt(coss/L):0
  const zvsAchieved=L*iNeg**2>=coss*bus**2
  const slope=v*duty/L
  function solve(pin:number){
    const mean=pin/v/n
    // Variable frequency at the boundary. In CCM raise f if needed to
    // retain a 5% valley margin rather than clipping the current ramp.
    const phaseRipple=mode==='ccm'?Math.min(1.9*mean,slope/(1000*p.fswKhz)):2*(mean+iNeg)
    const fswKhz=slope/phaseRipple/1000
    const valley=mode==='ccm'?mean-phaseRipple/2:-iNeg
    const rms2=mean**2+phaseRipple**2/12
    // Illustrative on-resistances and residual switching energy per leg.
    const energy=(zvsAchieved?4:mode==='crm'?12:38)*1e-6*(bus/400)**2
    const loss=4+0.009*(n*mean)**2+n*(0.032*rms2+energy*fswKhz*1000)
    return {duty,mean,phaseRipple,fswKhz,valley,iNeg,zvsAchieved,loss}
  }
  let pin=power
  for(let k=0;k<16;k++)pin=power+solve(pin).loss
  return {...solve(pin),efficiency:100*power/pin}
}

export function getInterleavedPhaseState(p:InterleavedPfcInput,op:ReturnType<typeof operatingPoint>,
  phase01:number,half:1|-1=p.acHalfCycle){
  range('phase',phase01,0,1)
  if(half!==1&&half!==-1)throw new RangeError('half')
  const {duty,phaseRipple,valley,mean,fswKhz}=op
  let charge=0
  const legs=Array.from({length:p.phases},(_,k)=>{
    const relative=phase01-k/p.phases
    const t=relative-Math.floor(relative)
    const on=t<duty
    const current=valley+phaseRipple*(on?t/duty:(1-t)/(1-duty))
    // Integrate off-state current minus its mean for periodic capacitor ripple.
    charge+=Math.max(0,t-duty)*(valley+phaseRipple+current)/2-t*(1-duty)*mean
    return {current,highOn:on===(half<0),lowOn:on===(half>0),on,vgs:on?12:0}
  })
  const iTotal=legs.reduce((sum,l)=>sum+l.current,0)
  const timeUs=1000*phase01/fswKhz
  return {timeUs,legs,iL1:legs[0].current,iL2:legs[1].current,iL3:legs[2]?.current,
    iTotal,iIn:half*iTotal,vgs1:legs[0].vgs,vgs2:legs[1].vgs,
    sl1On:half<0,sl2On:half>0,vIn:sampleVin(p.vacRms,50,half,timeUs),
    vBulk:p.vBusTarget+charge/(1000*fswKhz*busCapF)}
}

export function simulateInterleavedPfc(p:InterleavedPfcInput){
  range('vacRms',p.vacRms,85,265)
  range('vBusTarget',p.vBusTarget,380,420)
  range('powerOut',p.powerOut,500,6000)
  range('fswKhz',p.fswKhz,40,200)
  range('inductanceUh',p.inductanceUh,30,300)
  if(![2,3].includes(p.phases)||!['ccm','crm','tcm'].includes(p.mode))throw new RangeError('phases/mode')
  const op=operatingPoint(p)
  const at=(phase:number)=>getInterleavedPhaseState(p,op,phase)
  // All summed minima and maxima repeat at each leg's valley and peak.
  const totalRipple=Math.abs(at(op.duty).iTotal-at(0).iTotal)
  const cancellationPct=100*(1-totalRipple/(p.phases*op.phaseRipple))
  return {...op,totalRipple,cancellationPct,ccmEfficiency:operatingPoint(p,'ccm').efficiency,
    switching:samples(600,at)}
}
