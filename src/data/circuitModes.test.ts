import {describe,expect,it} from 'vitest'
import {defaultInterleavedPfc,getInterleavedPhaseState,simulateInterleavedPfc} from '../engine/interleavedPfc'
import {multiGuide} from './circuitModes'

for(const phases of [2,3] as const){
  for(const mode of ['ccm','crm','tcm'] as const){
    describe(`${phases} × ${mode}`,()=>{
      for(const acHalfCycle of [1,-1] as const){
        it(`round trips every button and accounts for each leg, half ${acHalfCycle}`,()=>{
          // Both sides of each overlap boundary, including simultaneous edges.
          for(const vacRms of [85,130,160,195,220,260,265]){
            const p={...defaultInterleavedPfc,phases,mode,acHalfCycle,vacRms,vBusTarget:390}
            const op=simulateInterleavedPfc(p)
            const at=(t:number)=>getInterleavedPhaseState(p,op,t)
            const {items}=multiGuide(mode,op,0,at(0))
            expect(items).toHaveLength(2*phases)
            expect(new Set(items.map(x=>x.name)).size).toBe(items.length)
            items.forEach(({t,name},index)=>{
              expect(t).toBeGreaterThanOrEqual(0)
              expect(t).toBeLessThan(1)
              const s=at(t)
              const g=multiGuide(mode,op,t,s)
              expect(g.current,name).toBe(index)
              expect(g.items).toEqual(items)
              if(phases===3)expect(JSON.stringify(g)).not.toMatch(/两相|双相|另一相/)
              expect(g.devices).toContain(acHalfCycle>0?'正半周 · 工频慢管 SL1 OFF · SL2 ON':'负半周 · 工频慢管 SL1 ON · SL2 OFF')
              expect(g.path).toContain(acHalfCycle>0?'负母线 → SL2 → 交流下端':'交流下端 → SL1 → 正母线')
              expect(g.why).toContain(phases+' 倍频')
              expect(g.why).toContain('I²R')
              const lead=Math.floor(index/2)
              const event=index%2===0&&mode!=='ccm'
              if(event){
                expect(name).toBe('相'+(lead+1)+(mode==='crm'?'过零 · ZCS':'负流 · ZVS'))
                if(mode==='crm'){
                  expect(t).toBe(lead/phases)
                  expect(s.legs[lead].current).toBeCloseTo(0,10)
                  expect(g.why).toContain('反向恢复')
                }else{
                  expect(s.legs[lead].current).toBeLessThan(0)
                  expect(g.path).toContain((acHalfCycle>0?'QL':'QH')+(lead+1)+' 体二极管')
                  expect(g.why).toContain('Coss')
                }
              }else if(mode==='ccm'){
                const on=s.legs.filter(l=>l.on).length
                if(phases===3){
                  expect(name).toContain(['三相共释','1储2释','2储1释','三相共储'][on])
                  if(index%2===0)expect(t).toBeCloseTo(lead/3,9)
                }else if(index%2===1){
                  expect(name).toContain(op.duty===.5?'完美对消换相点':on===2?'双相共储能':'双相共释能')
                }else expect(s.legs.map(l=>l.on)).toEqual([lead===0,lead===1])
              }else if(phases===3){
                expect(t).toBeCloseTo(index/6,10)
                expect(name).toContain('相'+(lead+1)+'储')
              }else expect(s.legs.map(l=>l.on)).toEqual([lead===0,lead===1])

              s.legs.forEach((leg,k)=>{
                const id='L'+(k+1)
                const dead=event&&mode==='tcm'&&k===lead
                const zero=event&&mode==='crm'&&k===lead
                const state=dead?'负流 ZVS 死区':zero?'过零 ZCS':leg.current<0?(leg.on?'负流回零':'反向蓄流'):leg.on?'储能':'向母线释能'
                expect(g.devices).toContain(id+' '+state+' · QH'+(k+1)+(leg.highOn&&!dead?' ON':' OFF')+
                  ' · QL'+(k+1)+(leg.lowOn&&!dead?' ON':' OFF'))
                const path=g.path.split('\n')[k+1]
                expect(path).toMatch(new RegExp('\\b'+id+'\\b'))
                expect(path).toContain(zero?'过零':state)
                expect(g.why).toMatch(new RegExp(state+'（[^）]*'+id))
              })
            })
          }
        })
      }
    })
  }
}
