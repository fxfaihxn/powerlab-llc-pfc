import { describe, expect, it } from 'vitest'
import { defaultPfc, simulatePfc, type PfcMode } from '../engine/pfc'
import { defaultLlc, operatingPoint, simulateLlc } from '../engine/llc'

// 递归断言所有数值字段均为有限数（捕获 NaN / ±Infinity）。
function expectFinite(value: unknown, label: string) {
  const bad: string[] = []
  const walk = (v: unknown, path: string) => {
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) bad.push(`${path}=${v}`)
      return
    }
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}[${i}]`))
      return
    }
    if (v && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k)
    }
  }
  walk(value, label)
  if (bad.length) throw new Error(`${label} 出现非有限数: ${bad.slice(0, 5).join(', ')}`)
}

describe('边界防御：极端合法输入不产生 NaN / Infinity', () => {
  it('PFC 全拓扑 × 线电压/功率/母线/频率边界', () => {
    const modes: PfcMode[] = ['rectifier', 'boost-ccm', 'boost-crm', 'totem-pole']
    for (const mode of modes) {
      for (const vacRms of [85, 220, 265]) {
        for (const powerOut of [100, 1000, 3000]) {
          for (const vBusTarget of [380, 400, 420]) {
            for (const fswKhz of [1, 100, 2000]) {
              const op = simulatePfc({ ...defaultPfc, mode, vacRms, powerOut, vBusTarget, fswKhz })
              expectFinite({
                pf: op.pf, thd: op.thd, efficiency: op.efficiency, powerIn: op.powerIn,
                iPeak: op.iPeak, deltaIL: op.deltaIL, deltaVBus: op.deltaVBus,
                minBus: op.minBus, maxBus: op.maxBus,
                conductionLoss: op.conductionLoss, switchingLoss: op.switchingLoss,
                waveforms: op.waveforms, switching: op.switching,
              }, `PFC ${mode}/${vacRms}/${powerOut}/${vBusTarget}/${fswKhz}`)
              expect(op.pf).toBeGreaterThanOrEqual(0)
              expect(op.pf).toBeLessThanOrEqual(1)
              expect(op.efficiency).toBeGreaterThanOrEqual(0)
              expect(op.efficiency).toBeLessThanOrEqual(100)
              expect(op.minBus).toBeGreaterThanOrEqual(0)
            }
          }
        }
      }
    }
  })

  it('LLC 全拓扑 × 频率/负载/输入/谐振参数边界', () => {
    for (const topology of ['half-bridge', 'full-bridge'] as const) {
      for (const fswKhz of [40, 112, 250]) {
        for (const rLoadOhm of [0.0001, 0.001, defaultLlc.rLoadOhm, 3, 1e6]) {
          for (const vInDc of [0.01, 400, 600]) {
            for (const lrUh of [0.01, 40, 1e5]) {
              const input = {
                ...defaultLlc, topology, fswKhz, rLoadOhm, vInDc,
                lrUh, crNf: 63.33, lmUh: lrUh * 5, turnsRatioN: 4,
              }
              const op = operatingPoint(input)
              expectFinite({
                gain: op.gain, vOut: op.vOut, powerOut: op.powerOut,
                efficiency: op.efficiency, iPeak: op.iPeak, phaseDeg: op.phaseDeg,
                conductionLoss: op.conductionLoss, switchingLoss: op.switchingLoss,
                loss: op.loss, sourceRac: op.sourceRac,
                fr: op.fr, fm: op.fm, z0: op.z0, q: op.q,
              }, `LLC ${topology}/${fswKhz}/${rLoadOhm}/${vInDc}/${lrUh}`)
            }
          }
        }
      }
    }
    // simulateLlc 的 DC 输入窗口为 340–420 V，取两端验证曲线/波形同样有限。
    for (const vInDc of [340, 420]) {
      const op = simulateLlc({ ...defaultLlc, vInDc })
      expectFinite({ curves: op.curves, boundary: op.boundary, waveforms: op.waveforms }, `simulateLlc vInDc=${vInDc}`)
    }
  })

})

describe('拓扑与物理关系回归', () => {
  it('12 V 半桥保持原边等效负载和 Q，谐振点增益为 1', () => {
    const nominal = operatingPoint(defaultLlc)
    const original = operatingPoint({...defaultLlc, turnsRatioN:4, rLoadOhm:3})
    expect(defaultLlc.turnsRatioN).toBeCloseTo(400 / 24, 12)
    expect(nominal.rac).toBeCloseTo(original.rac, 10)
    expect(nominal.q).toBeCloseTo(original.q, 10)
    expect(nominal.fr).toBeCloseTo(100, 2)
    const resonant = operatingPoint({...defaultLlc, fswKhz:nominal.fr})
    expect(resonant.vOut).toBeCloseTo(12, 10)
    expect(resonant.gain).toBeCloseTo(1, 10)
    const tuned = operatingPoint({...defaultLlc, fswKhz:100})
    expect(tuned.vOut).toBeCloseTo(12, 2)
    for (const op of [nominal, tuned]) {
      expect(op.vOut).toBeGreaterThanOrEqual(11.4)
      expect(op.vOut).toBeLessThanOrEqual(12)
      expect(op.zvs).toBe(true)
      expect(op.efficiency).toBeGreaterThanOrEqual(96)
      expect(op.efficiency).toBeLessThanOrEqual(98)
    }
  })

  it('校验扩展后的匝比及大电流负载边界', () => {
    const limits = {turnsRatioN:2000, rLoadOhm:0.0001}
    expectFinite(operatingPoint({...defaultLlc,...limits}), 'LLC limits')
    for (const patch of [{turnsRatioN:2001},{rLoadOhm:0.00009},{rLoadOhm:NaN}]) {
      expect(()=>operatingPoint({...defaultLlc,...patch})).toThrow(RangeError)
    }
  })

  it('图腾柱无桥 PFC 效率始终高于传统 Boost CCM', () => {
    for (const vacRms of [85, 150, 220, 265]) {
      for (const powerOut of [100, 1000, 3000]) {
        for (const vBusTarget of [380, 400, 420]) {
          const base = { ...defaultPfc, vacRms, powerOut, vBusTarget }
          const totem = simulatePfc({ ...base, mode: 'totem-pole' })
          const ccm = simulatePfc({ ...base, mode: 'boost-ccm' })
          expect(totem.efficiency).toBeGreaterThan(ccm.efficiency)
          expect(totem.conductionLoss).toBeLessThan(ccm.conductionLoss)
        }
      }
    }
    // 额定工况：闯关要求的 ≥1.2 个百分点收益成立。
    const nominalDelta = simulatePfc({ ...defaultPfc, mode: 'totem-pole' }).efficiency
      - simulatePfc(defaultPfc).efficiency
    expect(nominalDelta).toBeGreaterThanOrEqual(1.2)
  })

  it('全桥 LLC 相对半桥：原边电压/电流 ×2、折算负载电阻 ÷4、增益不变', () => {
    for (const fswKhz of [60, 100, 112, 150, 200]) {
      const half = operatingPoint({ ...defaultLlc, topology: 'half-bridge', fswKhz })
      const full = operatingPoint({ ...defaultLlc, topology: 'full-bridge', fswKhz })
      expect(full.vOut).toBeCloseTo(2 * half.vOut, 8)
      expect(full.amplitude).toBeCloseTo(2 * half.amplitude, 8)
      expect(full.gain).toBeCloseTo(half.gain, 8)
      expect(full.sourceRac).toBeCloseTo(half.sourceRac / 4, 8)
      expect(full.iPeak).toBeCloseTo(2 * half.iPeak, 8)
    }
  })

})

describe('非法输入防御', () => {
  it('NaN / Infinity / 越界参数统一抛出 RangeError', () => {
    expect(() => simulatePfc({ ...defaultPfc, vacRms: NaN })).toThrow(RangeError)
    expect(() => simulatePfc({ ...defaultPfc, powerOut: Infinity })).toThrow(RangeError)
    expect(() => simulateLlc({ ...defaultLlc, crNf: 0 })).toThrow(RangeError)
    expect(() => simulateLlc({ ...defaultLlc, topology: 'x' as typeof defaultLlc.topology })).toThrow(RangeError)
  })
})
