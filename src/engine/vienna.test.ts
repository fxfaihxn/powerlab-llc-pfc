import {expect,it} from 'vitest'
import {defaultVienna,getViennaModeState,viennaModes,type Sector} from './vienna'

const signs=[[1,-1,1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,1,1],[-1,-1,1]]
for(const [k,polarity] of signs.entries()){
  it.each(viennaModes)('sector '+(k+1)+' · %s closes line and DC currents',mode=>{
    for(const neutralBalance of [true,false]){
      const s=getViennaModeState({...defaultVienna,neutralBalance},k+1 as Sector,mode)
      expect(s.legs.map(l=>Math.sign(l.v))).toEqual(polarity)
      expect(s.legs.map(l=>Math.sign(l.i))).toEqual(polarity)
      expect(s.ia+s.ib+s.ic).toBeCloseTo(0,10)
      expect([s.sa,s.sb,s.sc]).toEqual(s.legs.map(l=>l.on))
      expect(s.van).toBe(s.legs[0].pole)
      let plus=0,minus=0
      for(const l of s.legs){
        expect(l.upper).toBe(!l.on&&l.i>0)
        expect(l.lower).toBe(!l.on&&l.i<0)
        expect(l.pole).toBe(l.on?0:l.upper?s.vBusPos:s.vBusNeg)
        if(l.upper)plus+=l.i
        if(l.lower)minus+=l.i
        if(mode!=='neutral-balance')expect(l.on).toBe(mode==='charge-all'||(mode==='boost-pos'?l.i<0:l.i>0))
      }
      expect(plus+minus+s.iNeutral).toBeCloseTo(0,10)
      if(mode==='neutral-balance'){
        expect(s.legs.filter(l=>l.on)).toHaveLength(1)
        expect(plus).toBeGreaterThan(0)
        expect(minus).toBeLessThan(0)
        expect(Math.sign(s.iNeutral)).toBe(k%2?-1:1)
      }
    }
  })
}

it('rejects invalid sectors and switch states',()=>{
  for(const n of [0,1.5,7,NaN])expect(()=>getViennaModeState(defaultVienna,n as Sector,'charge-all')).toThrow(RangeError)
  expect(()=>getViennaModeState(defaultVienna,1,'invalid' as never)).toThrow(RangeError)
})
