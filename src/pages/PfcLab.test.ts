import {expect,it} from 'vitest'
import {defaultPfc,simulatePfc} from '../engine/pfc'
import {lineBusChannel} from './PfcLab'

it.each(['rectifier','boost-ccm','boost-crm','totem-pole'] as const)(
  '%s line scope keeps absolute Vbulk including its DC component and ripple',mode=>{
    const input={...defaultPfc,mode}
    const op=simulatePfc(input)
    const {data,reference}=lineBusChannel(input,op)
    // Exclude the repeated endpoint of the line period.
    const cycle=data.slice(0,-1)
    const mean=cycle.reduce((sum,v)=>sum+v,0)/cycle.length
    expect(mean).toBeGreaterThan(100)
    if(mode==='rectifier'){
      expect(mean).toBeGreaterThan(280)
      expect(mean).toBeLessThan(310)
    }else{
      expect(mean).toBeCloseTo(input.vBusTarget,1)
    }
    expect(reference).toBeGreaterThan(Math.min(...cycle))
    expect(reference).toBeLessThan(Math.max(...cycle))
    expect(Math.max(...data)-Math.min(...data)).toBeCloseTo(op.deltaVBus,8)
  }
)
