import { clamp, range, samples, tau } from './math'

export interface ViennaInput {
  vLineRms:number
  freqLine:50|60
  vBusTarget:number
  powerOut:number
  fswKhz:number
  neutralBalance:boolean
}
export const defaultVienna:ViennaInput={
  vLineRms:380,freqLine:50,vBusTarget:800,powerOut:15000,fswKhz:50,neutralBalance:true
}

function validate(p:ViennaInput){
  range('vLineRms',p.vLineRms,300,440)
  range('vBusTarget',p.vBusTarget,650,900)
  range('powerOut',p.powerOut,3000,30000)
  range('fswKhz',p.fswKhz,20,100)
  if(![50,60].includes(p.freqLine)||typeof p.neutralBalance!=='boolean')throw new RangeError('line/balance')
}

// Ideal current tracking. Model a midpoint charge bias with third-harmonic
// ripple; enabling feedback reduces both the bias and the ripple.
function point(p:ViennaInput,t:number,cycles=p.fswKhz*1000/p.freqLine){
  const theta=t*tau
  const peak=p.vLineRms*Math.sqrt(2/3)
  const volts=[0,-1,1].map(k=>peak*Math.sin(theta+k*tau/3))
  const conductance=p.powerOut/p.vLineRms**2
  const half=p.vBusTarget/2
  const vNeutralOffset=p.neutralBalance?0:half*0.08*(1+0.35*Math.sin(3*theta))
  const vBusPos=half-vNeutralOffset,vBusNeg=-half-vNeutralOffset
  // Common-mode injection fits all references between the rails while
  // preserving line-to-line voltages and diode polarity.
  let lo=-Infinity,hi=Infinity
  for(const v of volts){
    lo=Math.max(lo,(v>=0?0:vBusNeg)-v)
    hi=Math.min(hi,(v>=0?vBusPos:0)-v)
  }
  const common=clamp(0,lo,hi)
  const carrier=t*cycles
  const triangle=Math.abs(2*(carrier-Math.floor(carrier))-1)
  const legs=volts.map(v=>{
    const rail=v>=0?vBusPos:vBusNeg
    const duty=1-clamp((v+common)/rail,0,1)
    const on=triangle<duty||duty===1
    return {v,i:v*conductance,on,upper:!on&&v>0,lower:!on&&v<0,pole:on?0:rail}
  })
  const [a,b,c]=legs
  const sector=(1+Math.floor((t%1)*6)) as 1|2|3|4|5|6
  return {timeMs:t*1000/p.freqLine,sector,legs,va:a.v,vb:b.v,vc:c.v,ia:a.i,ib:b.i,ic:c.i,
    sa:a.on,sb:b.on,sc:c.on,van:a.pole,vBusPos,vBusNeg,vNeutralOffset}
}

export function getViennaPhaseState(p:ViennaInput,phase01:number){
  validate(p)
  return point(p,range('phase',phase01,0,1),12)
}

export type Sector=1|2|3|4|5|6
export const viennaModes=['charge-all','boost-pos','boost-neg','neutral-balance'] as const
export type ViennaMode=typeof viennaModes[number]

export function getViennaModeState(p:ViennaInput,sector:Sector,subMode:ViennaMode){
  validate(p)
  if(!Number.isInteger(sector)||sector<1||sector>6||!viennaModes.includes(subMode))
    throw new RangeError('sector/mode')
  // Sample away from zero crossings. Clamp one of the two same-sign
  // phases for balancing, leaving both a source and a return at the rails.
  const phase=(sector-0.5)/6
  const s=point(p,phase)
  const majority=s.legs.filter(l=>l.i>0).length===2?1:-1
  const tap=s.legs.findIndex(l=>Math.sign(l.i)===majority)
  const legs=s.legs.map(({v,i},k)=>{
    const on=subMode==='charge-all'||(subMode==='boost-pos'?i<0:
      subMode==='boost-neg'?i>0:k===tap)
    const upper=!on&&i>0,lower=!on&&i<0
    return {v,i,on,upper,lower,pole:upper?s.vBusPos:lower?s.vBusNeg:0}
  })
  const [a,b,c]=legs
  return {...s,phase,sector,subMode,legs,sa:a.on,sb:b.on,sc:c.on,van:a.pole,
    iNeutral:legs.reduce((sum,l)=>sum+(l.on?l.i:0),0)}
}

export function simulateVienna(p:ViennaInput){
  validate(p)
  const count=1200
  const waveforms=samples(count,t=>point(p,t))
  // Keep switching detail separate from the six low-bandwidth signals.
  const van=samples(Math.ceil(24000*p.fswKhz/p.freqLine),t=>point(p,t).van)
  let watts=0,square=0,sin=0,cos=0
  for(let k=0;k<count;k++){
    const {va,vb,vc,ia,ib,ic}=waveforms[k]
    watts+=(va*ia+vb*ib+vc*ic)/count
    square+=ia*ia/count
    sin+=ia*Math.sin(tau*k/count)/count
    cos+=ia*Math.cos(tau*k/count)/count
  }
  const iRms=Math.sqrt(square)
  const pf=Math.min(1,watts/(Math.sqrt(3)*p.vLineRms*iRms))
  const thd=100*Math.sqrt(Math.max(0,square/(2*(sin*sin+cos*cos))-1))
  return {waveforms,van,iRms,pf,thd}
}
