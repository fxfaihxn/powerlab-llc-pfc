import {range,samples} from './math'

export interface FlybackInput {
  vInDc:number
  turnsRatioN:number
  lmUh:number
  llkUh:number
  fswKhz:number
  powerOut:number
  rcdClampV:number // clamp voltage relative to the positive input rail
}
export const defaultFlyback:FlybackInput={
  vInDc:400,turnsRatioN:8,lmUh:800,llkUh:2,fswKhz:100,powerOut:65,rcdClampV:260
}

export function simulateFlyback(p:FlybackInput){
  const vin=range('vInDc',p.vInDc,100,420)
  const n=range('turnsRatioN',p.turnsRatioN,4,12)
  const lm=range('lmUh',p.lmUh,200,2000)*1e-6
  const llk=range('llkUh',p.llkUh,0,40)*1e-6
  const f=range('fswKhz',p.fswKhz,40,150)*1000
  const power=range('powerOut',p.powerOut,10,150)
  const vOut=12,vf=0.5,vOr=n*(vOut+vf)
  const clamp=range('rcdClampV',p.rcdClampV,vOr+1,350)
  const pin=power*(vOut+vf)/vOut
  // DCM stores one packet of energy per cycle. In CCM apply volt-second
  // balance and solve the valley current from the input current area.
  // Lump the short commutation into a quarter leakage-L / drain-C period.
  // Hold magnetizing current during this interval, then start demagnetizing.
  const cDrain=500e-12
  const clampTime=Math.PI/2*Math.sqrt(llk*cDrain)*f
  const continuousDuty=(1-clampTime)*vOr/(vin+vOr)
  const packetDuty=Math.sqrt(2*pin*lm*f)/vin
  const ccm=packetDuty>continuousDuty
  const duty=Math.min(continuousDuty,packetDuty)
  const ripple=vin*duty/(lm*f)
  const valley=ccm?pin/(vin*duty)-ripple/2:0
  const peak=valley+ripple
  const release=duty+clampTime
  const end=ccm?1:Math.min(1,release+duty*vin/vOr)
  const vSpike=Math.min(clamp-vOr,peak*Math.sqrt(llk/cDrain))
  const vdsPeak=vin+vOr+vSpike
  const ringHz=1/(2*Math.PI*Math.sqrt(lm*cDrain))
  const mode=ccm?'CCM':'DCM'
  function at(phase01:number){
    const t=range('phase',phase01,0,1)%1
    const q1On=t<duty,d1On=t>=release&&t<end
    const rcdOn=!q1On&&t<release
    const iPri=q1On?valley+ripple*t/duty:0
    const iSec=d1On?n*(peak-ripple*(t-release)/(end-release)):0
    const elapsed=(t-end)/f
    const spike=rcdOn?vSpike*(1-(t-duty)/clampTime)**2:0
    const vdsQ1=q1On?0:t<end?vin+vOr+spike:
      vin+Math.min(vin,vOr)*Math.exp(-elapsed*ringHz)*Math.cos(2*Math.PI*ringHz*elapsed)
    // Bulk capacitor supplies the AC component of primary switch current.
    const a=Math.min(t,duty)
    const vBulk=vin+(t*pin/vin-a*(valley+ripple*a/(2*duty)))/(f*220e-6)
    return {timeUs:t*1e6/f,q1On,d1On,rcdOn,iPri,iSec,vdsQ1,vgsQ1:q1On?12:0,vBulk}
  }
  // Sample the first point of the off interval at its exact peak, even
  // when the leakage transient is shorter than the scope's sample interval.
  const switching=samples(1200,t=>({...at(t>=duty&&t-duty<1/1200?duty:t),timeUs:t*1e6/f}))
  return {mode,vOut,vOr,vSpike,vdsPeak,duty,peak,valley,end,clampTime,at,switching}
}
