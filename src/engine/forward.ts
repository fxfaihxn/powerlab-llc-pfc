import {range,checked,capture} from './math'
export interface ForwardInput { vInDc:number, turnsRatioN:number, fswKhz:number, lOutUh:number, lmUh:number, powerOut:number }
export const defaultForward:ForwardInput={ vInDc:400,turnsRatioN:12,fswKhz:100,lOutUh:80,lmUh:1800,powerOut:300 }
export function simulateForward(p:ForwardInput){
  const {vInDc:vin,turnsRatioN:n,powerOut:power}=checked(p,{vInDc:[200,420], turnsRatioN:[8,16], fswKhz:[50,150], lOutUh:[40,300], lmUh:[500,5000], powerOut:[50,600]})
  const f=p.fswKhz*1000, lo=p.lOutUh*1e-6, lm=p.lmUh*1e-6, target=12,requestedDuty=target*n/vin, saturationWarning=requestedDuty>=0.5, duty=Math.min(requestedDuty,0.495)
  const vOut=vin*duty/n, loadR=target**2/power, avg=vOut/loadR, ripple=vOut*(1-duty)/(lo*f), magPeak=vin*duty/(lm*f), resetEnd=2*duty
  function at(phase01:number){
    const t=range('phase',phase01,0,1)%1, on=t<duty,reset=!on&&t<resetEnd, iLout=avg+ripple*((on?t/duty:(1-t)/(1-duty))-0.5), iReset=reset?magPeak*(resetEnd-t)/duty:0
    const iPri=on?iLout/n+magPeak*t/duty:0
    // After reset, ideal matched output capacitances share the bus.
    const vds=on?0:reset?vin:vin/2, a=Math.min(t,duty),b=Math.max(0,Math.min(t-duty,duty)), drawn=a*((avg-ripple/2)/n+(ripple/n+magPeak)*a/(2*duty))
    const returned=b*magPeak*(1-b/(2*duty)), vBulk=vin+(t*avg*duty/n-drawn+returned)/(f*220e-6)
    return {timeUs:t*1e6/f,vgsQ1:on?12:0,vgsQ2:on?12:0,vdsQ1:vds,vdsQ2:vds, iPri,iReset,iLout,vBulk,q1On:on,q2On:on,d1On:reset,d2On:reset,d3On:on,d4On:!on} }
  return {duty,requestedDuty,saturationWarning,vOut,resetEnd,magPeak,ripple,powerOut:vOut*avg, resetPower:lm*magPeak**2*f/2,at,switching:capture(1000,f,at)} }
