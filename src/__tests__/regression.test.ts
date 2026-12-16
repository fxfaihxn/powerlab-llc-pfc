import { describe, expect, it } from 'vitest'
import { defaultPfc, simulatePfc, type PfcMode } from '../engine/pfc'
import { defaultLlc, operatingPoint, simulateLlc } from '../engine/llc'
import { defaultCascade, loadStepPreset, simulateCascade } from '../engine/cascade'
import { missions } from '../engine/missions'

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

  it('级联在 UI 可达区间内（含最低跌落）不产生 NaN / Infinity', () => {
    for (const vacRms of [85, 220, 265]) {
      for (const sagVacRms of [85, vacRms]) {
        for (const loadFactor of [1, 1.25, 2]) {
          const input = {
            ...defaultCascade,
            pfc: { ...defaultPfc, vacRms },
            sagVacRms,
            loadFactor,
          }
          const op = simulateCascade(input)
          expectFinite({
            efficiency: op.efficiency, powerIn: op.powerIn, powerOut: op.powerOut,
            pfcEfficiency: op.pfcEfficiency, llcEfficiency: op.llcEfficiency,
            losses: op.losses, waveforms: op.waveforms,
          }, `cascade ${vacRms}/${sagVacRms}/${loadFactor}`)
        }
      }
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

  it('20% → 100% 阶跃恢复额定功率，跌落与阶跃后输出均值保持 12 V', () => {
    const ratedPower = 12 ** 2 / defaultLlc.rLoadOhm
    const step = simulateCascade(loadStepPreset)
    expect(step.waveforms[0].powerOut).toBeCloseTo(ratedPower / 5, 2)
    expect(step.powerOut).toBeCloseTo(ratedPower, 2)
    for (const op of [step,simulateCascade({...defaultCascade,loadFactor:1}),simulateCascade(defaultCascade)]) {
      expect(op.meanVout).toBeCloseTo(12, 5)
      expect(op.outputError).toBeLessThan(0.02)
      expect(op.waveforms.some(x=>x.saturated)).toBe(false)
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

  it('级联输入跌落：40 ms 处vac 阶跃、母线回稳、输出回到 12 V', () => {
    const op = simulateCascade(defaultCascade)
    const w = op.waveforms
    // dt = 0.25 ms → 索引 160 对应 40 ms。
    expect(w[159].vacRms).toBe(defaultCascade.pfc.vacRms)
    expect(w[160].vacRms).toBe(defaultCascade.sagVacRms)
    const tail = w.slice(-200)
    const busMean = tail.reduce((s, x) => s + x.bus, 0) / tail.length
    expect(Math.abs(busMean - 400)).toBeLessThan(2)
    expect(Math.max(...tail.map(x => Math.abs(x.vOut - 12)))).toBeLessThan(0.25)
    // 自动调频确实随跌落/负载变化而动作。
    expect(new Set(w.map(x => Math.round(x.fswKhz * 100))).size).toBeGreaterThan(1)
  })
})

describe('闯关微课：初始失败 → 目标通关', () => {
  const solutions: Record<string, typeof defaultCascade> = {
    harmonics: { ...defaultCascade, pfc: { ...defaultPfc, mode: 'boost-ccm' } },
    bridgeless: { ...defaultCascade, pfc: { ...defaultPfc, mode: 'totem-pole' } },
    zvs: { ...defaultCascade, llc: { ...defaultLlc, fswKhz: 100 } },
    drift: { ...defaultCascade, llc: { ...defaultLlc, fswKhz: 100, rLoadOhm: 2 } },
    'ride-through': { ...defaultCascade, pfc: { ...defaultPfc, vBusTarget: 400 } },
  }

  it.each(missions)('$id 的 preset 判失败、目标解判通关，且 preset 不被 evaluate 修改', m => {
    const preset = structuredClone(m.preset)
    const initial = m.evaluate(preset)
    expect(initial.passed).toBe(false)
    expect(initial.progress).toBeLessThan(100)
    expect(initial.diagnosticHint).not.toBe('目标已达成')

    const solved = m.evaluate(solutions[m.id])
    expect(solved.passed).toBe(true)
    expect(solved.progress).toBe(100)
    expect(solved.diagnosticHint).toBe('目标已达成')

    expect(preset).toEqual(m.preset)
  })
})

describe('非法输入防御', () => {
  it('NaN / Infinity / 越界参数统一抛出 RangeError', () => {
    expect(() => simulatePfc({ ...defaultPfc, vacRms: NaN })).toThrow(RangeError)
    expect(() => simulatePfc({ ...defaultPfc, powerOut: Infinity })).toThrow(RangeError)
    expect(() => simulateLlc({ ...defaultLlc, crNf: 0 })).toThrow(RangeError)
    expect(() => simulateLlc({ ...defaultLlc, topology: 'x' as typeof defaultLlc.topology })).toThrow(RangeError)
    expect(() => simulateCascade({ ...defaultCascade, sagVacRms: 250 })).toThrow(RangeError)
    expect(() => simulateCascade({ ...defaultCascade, pfc: { ...defaultPfc, mode: 'rectifier' } })).toThrow(RangeError)
  })
})
