import {range,checked,capture,samples} from './math'
export interface DabInput { v1:number, v2:number, turnsRatioN:number, lkUh:number, fswKhz:number, phiDeg:number }
export const defaultDab:DabInput={v1:400,v2:48,turnsRatioN:400/48,lkUh:50,fswKhz:100,phiDeg:25}
function wrap(t:number){return t-Math.floor(t)}
function triangle(t:number){return 0.25-Math.abs(wrap(t)-0.5)}
export function simulateDab(p:DabInput){
  const {v1,v2,turnsRatioN:n}=checked(p,{v1:[250,450], v2:[12,60], turnsRatioN:[4,40], fswKhz:[40,200], lkUh:[15,150], phiDeg:[-90,90]})
  const f=p.fswKhz*1000, lk=p.lkUh*1e-6, shift=p.phiDeg/360, reflected=n*v2,m=reflected/v1
  function powerAt(deg:number){ const d=range('phiDeg',deg,-90,90)/180; return v1*reflected/(2*f*lk)*d*(1-Math.abs(d)) }
  const power=powerAt(p.phiDeg), current=(t:number)=>(v1*triangle(t)-reflected*triangle(t-shift))/(f*lk)
  // At each rising bridge edge the inductor must commutate in opposite directions. Ideal polarity test, excluding finite Coss and dead time.
  const primaryZvs=current(0)<-1e-10, secondaryZvs=current(shift)>1e-10, edge=wrap(shift), boundaries=[0,0.5,edge,wrap(edge+0.5),1].sort((a,b)=>a-b)
  let square=0,absolute=0
  for(let k=1;k<boundaries.length;k++){
    const a=boundaries[k-1],b=boundaries[k], x=current(a),y=current(b); square+=(b-a)*(x*x+x*y+y*y)/3
    absolute+=(b-a)/2*(x*y<0?(x*x+y*y)/(Math.abs(x)+Math.abs(y)):Math.abs(x)+Math.abs(y)) }
  const gross=v1*absolute, backflow=Math.max(0,(gross-Math.abs(power))/2), backflowPct=gross?100*backflow/gross:0
  const loss=0.055*square+f*(12+Number(!primaryZvs)*32+Number(!secondaryZvs)*32)*1e-6, efficiency=100*Math.abs(power)/(Math.abs(power)+loss)
  function at(phase01:number){
    const t=range('phase',phase01,0,1)%1, primary=t<0.5,secondary=wrap(t-shift)<0.5, vAb=primary?v1:-v1,vCd=secondary?reflected:-reflected, iLk=current(t)
    let drawn=0
    for(let k=1;k<boundaries.length;k++){ const a=boundaries[k-1],b=Math.min(t,boundaries[k]); if(b<=a)continue; drawn+=(a<0.5?1:-1)*(current(a)+current(b))*(b-a)/2 }
    const vBulk=v1+(power/v1*t-drawn)/(f*470e-6)
    return {timeUs:t*1e6/f,vAb,vCd,iLk,vBulk,vgsQ1:primary?12:0,vgsQ5:secondary?12:0, gates:[primary,!primary,!primary,primary,secondary,!secondary,!secondary,secondary]} }
  return {power,m,primaryZvs,secondaryZvs,backflow,backflowPct,efficiency,iRms:Math.sqrt(square), at,curve:samples(180,t=>powerAt(180*t-90)), switching:capture(1440,f,at)} }
