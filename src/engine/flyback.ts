import {range,checked,capture} from './math'
export interface FlybackInput { vInDc:number, turnsRatioN:number, lmUh:number, llkUh:number, fswKhz:number, powerOut:number, rcdClampV:number }
export const defaultFlyback:FlybackInput={ vInDc:400,turnsRatioN:8,lmUh:800,llkUh:2,fswKhz:100,powerOut:65,rcdClampV:260 }
export function simulateFlyback(p:FlybackInput){
  const {vInDc:vin,turnsRatioN:n,powerOut:power}=checked(p,{vInDc:[100,420], turnsRatioN:[4,12], lmUh:[200,2000], llkUh:[0,40], fswKhz:[40,150], powerOut:[10,150]})
  const lm=p.lmUh*1e-6, llk=p.llkUh*1e-6, f=p.fswKhz*1000, vOut=12,vf=0.5,vOr=n*(vOut+vf), clamp=range('rcdClampV',p.rcdClampV,vOr+1,350), pin=power*(vOut+vf)/vOut
  const cDrain=500e-12, clampTime=Math.PI/2*Math.sqrt(llk*cDrain)*f, continuousDuty=(1-clampTime)*vOr/(vin+vOr), packetDuty=Math.sqrt(2*pin*lm*f)/vin
  const ccm=packetDuty>continuousDuty, duty=Math.min(continuousDuty,packetDuty), ripple=vin*duty/(lm*f), valley=ccm?pin/(vin*duty)-ripple/2:0, peak=valley+ripple
  const release=duty+clampTime, end=ccm?1:Math.min(1,release+duty*vin/vOr), vSpike=Math.min(clamp-vOr,peak*Math.sqrt(llk/cDrain)), vdsPeak=vin+vOr+vSpike
  const ringHz=1/(2*Math.PI*Math.sqrt(lm*cDrain)), mode=ccm?'CCM':'DCM'
  function at(phase01:number){
    const t=range('phase',phase01,0,1)%1, q1On=t<duty,d1On=t>=release&&t<end, rcdOn=!q1On&&t<release, iPri=q1On?valley+ripple*t/duty:0
    const iSec=d1On?n*(peak-ripple*(t-release)/(end-release)):0, elapsed=(t-end)/f, spike=rcdOn?vSpike*(1-(t-duty)/clampTime)**2:0, vdsQ1=q1On?0:t<end?vin+vOr+spike:
      vin+Math.min(vin,vOr)*Math.exp(-elapsed*ringHz)*Math.cos(2*Math.PI*ringHz*elapsed)
    const a=Math.min(t,duty), vBulk=vin+(t*pin/vin-a*(valley+ripple*a/(2*duty)))/(f*220e-6); return {timeUs:t*1e6/f,q1On,d1On,rcdOn,iPri,iSec,vdsQ1,vgsQ1:q1On?12:0,vBulk} }
  const switching=capture(1200,f,at,duty); return {mode,vOut,vOr,vSpike,vdsPeak,duty,peak,valley,end,clampTime,at,switching} }
