import {describe,expect,it} from 'vitest'
import {channelScale} from './Oscilloscope'

describe('Vbulk display reference',()=>{
  const bus={label:'Vbulk',min:396,max:404}

  it.each([{reference:400},{center:true},{center:true,reference:400}])(
    'switches between ripple and absolute voltage with %o',source=>{
      const signal={...bus,...source}
      expect(channelScale(signal)).toMatchObject({base:400,div:10,bipolar:true})
      for(const auto of [false,true]){
        expect(channelScale(signal,{zeroBulk:true,auto})).toMatchObject({base:0,div:100,bipolar:false})
      }
    })

  it('fits the rectifier peak above zero without PFC',()=>{
    const signal={...bus,min:303.4,max:311,reference:307.2,center:true}
    const scale=channelScale(signal,{zeroBulk:true})
    expect(scale).toMatchObject({base:0,div:100,bipolar:false})
    expect(signal.max).toBeLessThanOrEqual(5*scale.div)
  })

  it('steps up at the next 1-2-5 boundary without changing other channels',()=>{
    expect(channelScale({...bus,max:501},{zeroBulk:true}).div).toBe(200)
    const other={label:'Vout',min:11.988,max:12.013,reference:12}
    expect(channelScale(other,{zeroBulk:true})).toEqual(channelScale(other))
  })
})

it('fits asymmetric output ripple around 12 V including AUTO',()=>{
  const output={label:'Vout',min:11.987,max:12.001,reference:12}
  for(const auto of [false,true]){
    expect(channelScale(output,{auto})).toEqual({base:12,div:0.005,bipolar:true})
  }
})
