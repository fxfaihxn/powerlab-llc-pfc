import {range,samples} from './math'

export interface DabInput {
  v1:number
  v2:number
  turnsRatioN:number
  lkUh:number
  fswKhz:number
  phiDeg:number
}
export const defaultDab:DabInput={v1:400,v2:48,turnsRatioN:400/48,lkUh:50,fswKhz:100,phiDeg:25}

function wrap(t:number){return t-Math.floor(t)}
// Integral of a unit bipolar square wave, with zero DC offset.
function triangle(t:number){return 0.25-Math.abs(wrap(t)-0.5)}

export function simulateDab(p:DabInput){
  const v1=range('v1',p.v1,250,450)
  const v2=range('v2',p.v2,12,60)
  const n=range('turnsRatioN',p.turnsRatioN,4,40)
  const f=range('fswKhz',p.fswKhz,40,200)*1000
  const lk=range('lkUh',p.lkUh,15,150)*1e-6
  const shift=range('phiDeg',p.phiDeg,-90,90)/360
  const reflected=n*v2,m=reflected/v1
  function powerAt(deg:number){
    const d=range('phiDeg',deg,-90,90)/180
    return v1*reflected/(2*f*lk)*d*(1-Math.abs(d))
  }
  const power=powerAt(p.phiDeg)
  const current=(t:number)=>(v1*triangle(t)-reflected*triangle(t-shift))/(f*lk)
  // At each rising bridge edge the inductor must commutate in opposite
  // directions. Ideal polarity test, excluding finite Coss and dead time.
  const primaryZvs=current(0)<-1e-10
  const secondaryZvs=current(shift)>1e-10
  const edge=wrap(shift)
  const boundaries=[0,0.5,edge,wrap(edge+0.5),1].sort((a,b)=>a-b)
  let square=0,absolute=0
  for(let k=1;k<boundaries.length;k++){
    const a=boundaries[k-1],b=boundaries[k]
    const x=current(a),y=current(b)
    square+=(b-a)*(x*x+x*y+y*y)/3
    // Exact area of |i|, splitting a ramp at a possible zero crossing.
    absolute+=(b-a)/2*(x*y<0?(x*x+y*y)/(Math.abs(x)+Math.abs(y)):Math.abs(x)+Math.abs(y))
  }
  const gross=v1*absolute
  const backflow=Math.max(0,(gross-Math.abs(power))/2)
  const backflowPct=gross?100*backflow/gross:0
  const loss=0.055*square+f*(12+Number(!primaryZvs)*32+Number(!secondaryZvs)*32)*1e-6
  const efficiency=100*Math.abs(power)/(Math.abs(power)+loss)
  function at(phase01:number){
    const t=range('phase',phase01,0,1)%1
    const primary=t<0.5,secondary=wrap(t-shift)<0.5
    const vAb=primary?v1:-v1,vCd=secondary?reflected:-reflected
    const iLk=current(t)
    let drawn=0
    for(let k=1;k<boundaries.length;k++){
      const a=boundaries[k-1],b=Math.min(t,boundaries[k])
      if(b<=a)continue
      drawn+=(a<0.5?1:-1)*(current(a)+current(b))*(b-a)/2
    }
    const vBulk=v1+(power/v1*t-drawn)/(f*470e-6)
    return {timeUs:t*1e6/f,vAb,vCd,iLk,vBulk,vgsQ1:primary?12:0,vgsQ5:secondary?12:0,
      gates:[primary,!primary,!primary,primary,secondary,!secondary,!secondary,secondary]}
  }
  return {power,m,primaryZvs,secondaryZvs,backflow,backflowPct,efficiency,iRms:Math.sqrt(square),
    at,curve:samples(180,t=>powerAt(180*t-90)),
    switching:samples(1440,t=>({...at(t),timeUs:t*1e6/f}))}
}
