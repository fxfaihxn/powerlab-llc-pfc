import {describe,expect,it} from 'vitest'
import {crc15,defaultCan,defaultI2c,simulateCan,simulateI2c} from './comms'
import {allCategories,glossary,searchTerms} from '../data/glossary'

describe('classic CAN',()=>{
  it('uses CRC-15/CAN check vector and stuffs only through CRC',()=>{
    const bits=Array.from('123456789',c=>c.charCodeAt(0).toString(2).padStart(8,'0')).join('')
    expect(crc15([...bits].map(Number))).toBe(0x059e)
    const frame=simulateCan({...defaultCan,id:0,enabled:false,voltage:0,current:0})
    expect(frame.bits.length).toBe(44+40+frame.stuffCount)
    expect(frame.bits.slice(0,-10).join('')).not.toMatch(/0{6}|1{6}/)
    expect(frame.bits.slice(-10).join('')).toBe('1011111111')
  })
  it('packs unsigned little-endian tenths and enable into a five-byte command',()=>{
    const frame=simulateCan({...defaultCan,voltage:400.1,current:30,enabled:false})
    expect(frame.bytes).toEqual([0xa1,0x0f,0x2c,1,0])
    expect(frame.fields.filter(f=>f.name.startsWith('Data')).map(f=>f.value)).toEqual(['0xA1','0x0F','0x2C','0x01','0x00'])
    expect(frame.crc).not.toBe(simulateCan(defaultCan).crc)
  })
  it('preserves the winning frame bit for bit when B loses on ID bit 2',()=>{
    const winner=simulateCan({...defaultCan,arbitration:true,id:0x7ff})
    expect(winner.arbitration).toEqual({winner:'A',loser:'B',bit:2,a:0,b:1,bus:0})
    expect(winner.bits).toEqual(simulateCan(defaultCan).bits)
  })
  for(const kbps of [125,250,500,1000] as const)it(kbps+' kbps maintains common mode and duration',()=>{
    const frame=simulateCan({...defaultCan,kbps})
    expect(frame.stepUs*frame.canH.length).toBeCloseTo(1000/kbps*frame.bits.length)
    expect(new Set(frame.canH)).toEqual(new Set([2.5,3.5]))
    expect(new Set(frame.canL)).toEqual(new Set([1.5,2.5]))
    expect(frame.logic.every((bit,i)=>frame.vDiff[i]===2*(1-bit)&&frame.canH[i]-frame.canL[i]===frame.vDiff[i])).toBe(true)
  })
  it('produces decaying overshoot on both lines without termination',()=>{
    const frame=simulateCan({...defaultCan,terminated:false})
    expect(Math.max(...frame.canH)).toBeGreaterThan(3.5)
    expect(Math.min(...frame.canL)).toBeLessThan(1.5)
    expect(Math.min(...frame.vDiff)).toBeLessThan(0)
    expect(Math.abs(frame.vDiff[95]-2)).toBeLessThan(0.02)
    expect(frame.bits).toEqual(simulateCan(defaultCan).bits)
  })
})

describe('I2C bus and PMBus word protocol',()=>{
  it('charges from zero with the physical RC time constant on both wires',()=>{
    const op=simulateI2c({...defaultI2c,pullupK:10,capPf:200})
    expect(op.tauUs).toBeCloseTo(2)
    expect(op.riseNs).toBeCloseTo(1694.596,2)
    for(const line of [op.scl,op.sda]){
      const start=line.findIndex((v,i)=>i>0&&line[i-1]===0&&v>0)
      expect(start).toBeGreaterThan(0)
      expect(line[start+31]).toBeCloseTo(3.3*(1-Math.exp(-32*op.stepUs/2)),9)
    }
  })
  it('applies separate standard and fast mode limits',()=>{
    const p={...defaultI2c,pullupK:5,capPf:100}
    expect(simulateI2c({...p,khz:100}).risk).toBe(false)
    expect(simulateI2c({...p,khz:400}).risk).toBe(true)
    expect(simulateI2c(defaultI2c).risk).toBe(false)
  })
  it('decodes a read word, repeated start, read address and final master NACK',()=>{
    const op=simulateI2c(defaultI2c)
    expect(op.fields.map(f=>f.name)).toEqual(['START','Addr','R/W','ACK','Command','ACK','Sr','Addr','R/W','ACK','Data L','ACK','Data H','NACK','STOP'])
    expect(op.fields[4].value).toBe('0x8B')
    expect(op.fields[8].value).toBe('1 读')
    expect(op.bytes).toEqual([0,24])
    expect(op.word/512).toBe(12)
    expect(op.scl.length).toBe(op.sda.length)
    expect(op.fields.at(-1)?.end).toBe(op.scl.length)
  })
  it('writes low byte first and reports a separate status word',()=>{
    const write=simulateI2c({...defaultI2c,command:0x21,voltage:12.25})
    expect(write.fields.some(f=>f.name==='Sr'||f.name==='NACK')).toBe(false)
    expect(write.bytes).toEqual([128,24])
    expect(simulateI2c({...defaultI2c,command:0x79}).bytes).toEqual([0,0])
  })
  it('aborts immediately after an address NACK',()=>{
    const op=simulateI2c({...defaultI2c,ack:false})
    expect(op.fields.map(f=>f.name)).toEqual(['START','Addr','R/W','NACK','STOP'])
    expect(op.bytes).toEqual([])
  })
})

it('rejects invalid identifiers and parasitics',()=>{
  for(const id of [-1,1.5,2048])expect(()=>simulateCan({...defaultCan,id})).toThrow(RangeError)
  expect(()=>simulateI2c({...defaultI2c,pullupK:NaN})).toThrow(RangeError)
  expect(()=>simulateI2c({...defaultI2c,capPf:401})).toThrow(RangeError)
})

it('indexes power and communication terms with case-sensitive symbol disambiguation',()=>{
  expect(glossary.length).toBeGreaterThanOrEqual(55)
  for(const category of allCategories)expect(searchTerms('',category).length).toBeGreaterThan(0)
  for(const id of ['IQ','ID','IL','DAB','CAN','PMBus','TCM','SPS'])expect(searchTerms(id)[0].id).toBe(id)
  expect(searchTerms('IQ')[0].tip).toContain('Quiescent Current')
  expect(searchTerms('ID')[0].name).toContain('整流')
  expect(searchTerms('Id')[0].name).toBe('漏极电流')
})
