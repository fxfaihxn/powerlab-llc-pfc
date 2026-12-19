import { describe, expect, it } from 'vitest'
import { defaultPfc, getPfcPhaseState, simulatePfc, type PfcInput } from '../engine/pfc'
import {
  deadTimeUs, defaultLlc, edgeUs, getLlcPhaseState, operatingPoint, simulateLlc,
  type LlcInput,
} from '../engine/llc'

const finiteNumbers = (value: unknown, label: string) => {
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
  if (bad.length) throw new Error(`${label} 出现非有限数: ${bad.slice(0, 6).join(', ')}`)
}

describe('V2 PFC 相位状态回归', () => {
  it('高频（250/2000 kHz）全开关周期 Vgs/Vds/Vbulk 不越界', () => {
    for (const mode of ['boost-ccm', 'boost-crm', 'totem-pole'] as const) {
      for (const fswKhz of [250, 2000]) {
        for (const vacRms of [85, 265]) {
          for (const vBusTarget of [380, 420]) {
            const input: PfcInput = {
              ...defaultPfc, mode, fswKhz, vacRms, vBusTarget, powerOut: 3000,
            }
            const op = simulatePfc(input)
            expect(op.switching).toHaveLength(201)
            for (const s of op.switching) {
              finiteNumbers(s, `PFC ${mode}/${fswKhz}/${vacRms}/${vBusTarget}`)
              expect(s.vBulk).toBeGreaterThan(vBusTarget * 0.9)
              expect(s.vBulk).toBeLessThan(vBusTarget * 1.1)
              expect(s.vdsQ1).toBeGreaterThanOrEqual(-1e-9)
              expect(s.vdsQ1).toBeLessThanOrEqual(Math.max(s.vBulk, Math.abs(s.vIn)) + 1e-6)
              expect([0, 12]).toContain(s.vgsQ1)
              if (s.q1On) {
                expect(s.vgsQ1).toBe(12)
                expect(s.vdsQ1).toBeCloseTo(0, 9)
              } else {
                expect(s.vgsQ1).toBe(0)
              }
              expect(s.vdsQh + s.vdsQl).toBeCloseTo(s.vBulk, 9)
              expect(s.vdsQh).toBeGreaterThanOrEqual(-1e-9)
              expect(s.vdsQl).toBeGreaterThanOrEqual(-1e-9)
              if (mode === 'totem-pole') {
                expect(s.vgsQh).toBe(s.qhOn ? 12 : 0)
                expect(s.vgsQl).toBe(s.qlOn ? 12 : 0)
                expect(s.qhOn && s.qlOn).toBe(false)
                if (s.deadTime) {
                  expect(s.vgsQh).toBe(0)
                  expect(s.vgsQl).toBe(0)
                }
                if (s.qhOn) expect(s.vdsQh).toBeCloseTo(0, 9)
                if (s.qlOn) expect(s.vdsQl).toBeCloseTo(0, 9)
              } else {
                expect(s.vgsQh).toBe(0)
                expect(s.vgsQl).toBe(0)
                if (s.d1On) {
                  expect(s.q1On).toBe(false)
                  expect(s.vgsQ1).toBe(0)
                  expect(s.iRectifier).toBeGreaterThan(0)
                  expect(s.vdsQ1).toBeCloseTo(s.vBulk, 9)
                }
              }
            }
            // t = 1 回绕到 t = 0，首尾状态一致。
            const first = op.switching[0]
            const last = op.switching.at(-1)!
            expect(last.q1On).toBe(first.q1On)
            expect(last.vgsQ1).toBe(first.vgsQ1)
            expect(last.vdsQ1).toBeCloseTo(first.vdsQ1, 9)
            expect(last.vBulk).toBeCloseTo(first.vBulk, 9)
          }
        }
      }
    }
  })

  it('Q1 ON/OFF 支路切换、电感充能方向与母线电容充放电方向', () => {
    for (const fswKhz of [100, 250]) {
      const p = { ...defaultPfc, fswKhz }
      const op = simulatePfc(p)
      const { duty, fraction } = op.ref
      const end = duty * fraction
      const on = getPfcPhaseState(p, op, end * 0.5)
      const off = getPfcPhaseState(p, op, end + (fraction - end) * 0.5)

      expect(on.q1On).toBe(true)
      expect(on.vgsQ1).toBe(12)
      expect(on.vdsQ1).toBe(0)
      expect(on.d1On).toBe(false)
      expect(on.switchBranch).toBeCloseTo(on.iInductor, 12)
      expect(on.iRectifier).toBe(0)
      expect(on.inductorBranch).toBeCloseTo(on.iInductor, 12)
      expect(on.bridgeBranch).toBeCloseTo(on.iInductor, 12)
      expect(on.capBranch).toBeCloseTo(-on.loadBranch, 12)
      expect(on.capBranch).toBeLessThan(0)
      expect(on.capChargeSign).toBe(-1)
      expect(on.description).toContain('母线放电')
      expect(on.inductorEnergy01).toBeGreaterThan(0)
      expect(on.bulkLevel01).toBeGreaterThanOrEqual(0)
      expect(on.bulkLevel01).toBeLessThanOrEqual(1)
      const onEarly = getPfcPhaseState(p, op, end * 0.25)
      const onLate = getPfcPhaseState(p, op, end * 0.75)
      expect(onLate.inductorEnergy01).toBeGreaterThan(onEarly.inductorEnergy01)
      expect(onLate.bulkLevel01).toBeLessThan(onEarly.bulkLevel01)

      expect(off.q1On).toBe(false)
      expect(off.vgsQ1).toBe(0)
      expect(off.d1On).toBe(true)
      expect(off.vdsQ1).toBeCloseTo(off.vBulk, 9)
      expect(off.switchBranch).toBe(0)
      expect(off.iRectifier).toBeGreaterThan(0)
      expect(off.switchBranch + off.iRectifier).toBeCloseTo(off.iInductor, 12)
      expect(off.capBranch).toBeCloseTo(off.iRectifier - off.loadBranch, 12)
      expect(off.capBranch).toBeGreaterThan(0)
      expect(off.capChargeSign).toBe(1)
      expect(off.description).toContain('母线充电')
      expect(off.inductorEnergy01).toBeLessThan(1 + 1e-9)
    }

    // CrM 关断尾部电感电流低于负载电流时，母线电容应转为放电。
    const crm = { ...defaultPfc, mode: 'boost-crm' as const }
    const crmOp = simulatePfc(crm)
    const crmOn = getPfcPhaseState(crm, crmOp, crmOp.ref.duty * 0.5)
    const crmTail = getPfcPhaseState(crm, crmOp, 0.995)
    expect(crmOn.q1On && crmOn.capChargeSign === -1).toBe(true)
    expect(crmTail.q1On).toBe(false)
    expect(crmTail.iRectifier).toBeGreaterThan(0)
    expect(crmTail.capBranch).toBeLessThan(0)
    expect(crmTail.capChargeSign).toBe(-1)
    expect(crmTail.description).toContain('母线放电')
  })

  it('图腾柱死区两管均关断、母线电容方向与同步整流支路切换', () => {
    const p = { ...defaultPfc, mode: 'totem-pole' as const }
    const op = simulatePfc(p)
    const { duty, fraction } = op.ref
    const end = duty * fraction
    const blank = Math.min(80e-6 * op.ref.fswKhz, (1 - end) / 2)

    const ql = getPfcPhaseState(p, op, end * 0.5)
    expect(ql.qlOn).toBe(true)
    expect(ql.vgsQl).toBe(12)
    expect(ql.vdsQl).toBe(0)
    expect(ql.qhOn).toBe(false)
    expect(ql.capBranch).toBeLessThan(0)

    const dead = getPfcPhaseState(p, op, end + blank * 0.5)
    expect(dead.deadTime).toBe(true)
    expect(dead.vgsQh).toBe(0)
    expect(dead.vgsQl).toBe(0)
    expect(dead.diodeBranch).toBeGreaterThan(0)

    const qhStart = end + blank
    const qhEnd = Math.min(fraction, 1 - blank)
    const qh = getPfcPhaseState(p, op, (qhStart + qhEnd) / 2)
    expect(qh.qhOn).toBe(true)
    expect(qh.vgsQh).toBe(12)
    expect(qh.vdsQh).toBeCloseTo(0, 9)
    expect(qh.q1On).toBe(false)
    expect(qh.d1On).toBe(false)
    expect(qh.switchBranch).toBe(0)
    expect(qh.iRectifier).toBeGreaterThan(0)
    expect(qh.capBranch).toBeCloseTo(qh.iRectifier - qh.loadBranch, 12)
  })

  it('无源整流的 Vgs/Vds 恒为 0，电容在峰值脉冲充电、间隙放电', () => {
    const p = { ...defaultPfc, mode: 'rectifier' as const }
    const op = simulatePfc(p)
    for (const s of op.switching) {
      finiteNumbers(s, 'PFC rectifier')
      expect(s.q1On).toBe(false)
      expect(s.vgsQ1).toBe(0)
      expect(s.vdsQ1).toBe(0)
      expect(s.vdsQh).toBeGreaterThanOrEqual(0)
      expect(s.vdsQl).toBeGreaterThanOrEqual(0)
      expect(s.vBulk).toBeGreaterThanOrEqual(op.minBus - 1e-9)
      expect(s.vBulk).toBeLessThanOrEqual(op.maxBus + 1e-9)
    }
    expect(op.switching.some(s => s.capBranch > 0 && s.capChargeSign === 1)).toBe(true)
    expect(op.switching.some(s => s.capBranch < 0 && s.capChargeSign === -1)).toBe(true)
  })

  it('拒绝 NaN、负数与超过 1 的相位', () => {
    const p = defaultPfc
    const op = simulatePfc(p)
    for (const phase of [NaN, Infinity, -0.001, 1.001]) {
      expect(() => getPfcPhaseState(p, op, phase)).toThrow(RangeError)
    }
    expect(getPfcPhaseState(p, op, 1)).toEqual(getPfcPhaseState(p, op, 0))
  })
})

const phaseForUs = (fswKhz: number, us: number, half: 0 | 0.5 = 0) =>
  half + us * fswKhz / 1000

describe('V2 LLC 相位状态与死区/交叠回归', () => {
  it('ZVS 感性区：死区两管互锁、Vds 在死区内归零、绿色带对齐死区', () => {
    for (const fswKhz of [100, 112]) {
      const p: LlcInput = { ...defaultLlc, fswKhz }
      const op = simulateLlc(p)
      expect(op.zvs).toBe(true)
      expect(op.phaseDeg).toBeGreaterThan(0)
      expect(op.region).toBe('zvs-inductive')
      expect(op.overlapZone).toHaveLength(2)

      for (const [i, zone] of op.overlapZone.entries()) {
        expect(zone.gate).toBe(i === 0 ? 'Q1' : 'Q2')
        expect(zone.zvs).toBe(true)
        expect(zone.startUs).toBeCloseTo(i * 500 / fswKhz, 9)
        expect(zone.endUs - zone.startUs).toBeCloseTo(deadTimeUs, 9)

        const mid = getLlcPhaseState(p, op, (zone.startUs + zone.endUs) * fswKhz / 2000)
        expect(mid.deadTime).toBe(true)
        expect(mid.q1On).toBe(false)
        expect(mid.q2On).toBe(false)
        expect(mid.vgsQ1).toBe(0)
        expect(mid.vgsQ2).toBe(0)
        expect(mid.zvsTransition).toBe(true)
        expect(mid.hardSwitchWarning).toBe(false)
        expect(mid.overlapZone).toBe('zvs')
        expect(mid.vdsQ1 + mid.vdsQ2).toBeCloseTo(p.vInDc, 9)
        expect(mid.vdsQ1).toBeGreaterThanOrEqual(0)
        expect(mid.vdsQ2).toBeGreaterThanOrEqual(0)
      }

      for (const half of [0, 0.5] as const) {
        const beforeEnd = getLlcPhaseState(p, op, phaseForUs(fswKhz, deadTimeUs - 1e-3, half))
        expect(beforeEnd.deadTime).toBe(true)
        expect(beforeEnd.vgsQ1).toBe(0)
        expect(beforeEnd.vgsQ2).toBe(0)
        expect(beforeEnd.overlapZone).toBe('zvs')

        const afterDead = getLlcPhaseState(p, op, phaseForUs(fswKhz, deadTimeUs + 1e-3, half))
        expect(afterDead.deadTime).toBe(false)
        expect(afterDead.hardSwitchWarning).toBe(false)
        expect(afterDead.overlapZone).toBe('none')
        if (half === 0) {
          expect(afterDead.q1On).toBe(true)
          expect(afterDead.vgsQ1).toBe(12)
          expect(afterDead.vdsQ1).toBeCloseTo(0, 9)
        } else {
          expect(afterDead.q2On).toBe(true)
          expect(afterDead.vgsQ2).toBe(12)
          expect(afterDead.vdsQ2).toBeCloseTo(0, 9)
        }
      }

      expect(op.switching.some(s => s.overlapZone === 'zvs')).toBe(true)
      expect(op.switching.some(s => s.overlapZone === 'hard')).toBe(false)
      for (const s of op.switching) {
        expect(s.q1On && s.q2On).toBe(false)
        expect(s.vdsQ1).toBeGreaterThanOrEqual(-1e-9)
        expect(s.vdsQ2).toBeGreaterThanOrEqual(-1e-9)
        expect(s.vdsQ1).toBeLessThanOrEqual(p.vInDc + 1e-6)
        expect(s.vdsQ2).toBeLessThanOrEqual(p.vInDc + 1e-6)
        expect(s.vdsQ1 + s.vdsQ2).toBeCloseTo(p.vInDc, 9)
        if (s.deadTime) expect(s.vgsQ1 === 0 && s.vgsQ2 === 0).toBe(true)
      }
    }
  })

  it('容性区：死区内 Vds 不换流，硬开关交叠标记落在开通后 50 ns 边沿', () => {
    const fswKhz = 50
    const p: LlcInput = { ...defaultLlc, fswKhz }
    const op = simulateLlc(p)
    expect(op.zvs).toBe(false)
    expect(op.phaseDeg).toBeLessThanOrEqual(0)
    expect(op.region).toBe('zcs-capacitive')
    expect(op.overlapZone).toHaveLength(2)

    for (const [i, zone] of op.overlapZone.entries()) {
      expect(zone.zvs).toBe(false)
      expect(zone.startUs).toBeCloseTo(i * 500 / fswKhz + deadTimeUs, 9)
      expect(zone.endUs - zone.startUs).toBeCloseTo(edgeUs, 9)

      const half = (i === 0 ? 0 : 0.5) as 0 | 0.5
      const dead = getLlcPhaseState(p, op, phaseForUs(fswKhz, deadTimeUs * 0.5, half))
      expect(dead.deadTime).toBe(true)
      expect(dead.vgsQ1).toBe(0)
      expect(dead.vgsQ2).toBe(0)
      expect(dead.zvsTransition).toBe(false)
      expect(dead.hardSwitchWarning).toBe(false)
      expect(dead.overlapZone).toBe('none')
      // 容性区换流方向不满足 ZVS：整个死区 Vds 保持满母线电压。
      if (i === 0) {
        expect(dead.vdsQ1).toBeCloseTo(p.vInDc, 9)
        expect(dead.vdsQ2).toBeCloseTo(0, 9)
      } else {
        expect(dead.vdsQ1).toBeCloseTo(0, 9)
        expect(dead.vdsQ2).toBeCloseTo(p.vInDc, 9)
      }

      const mid = getLlcPhaseState(p, op, (zone.startUs + zone.endUs) * fswKhz / 2000)
      expect(mid.deadTime).toBe(false)
      expect(mid.hardSwitchWarning).toBe(true)
      expect(mid.overlapZone).toBe('hard')
      expect(mid.vgsQ1 * mid.vdsQ1 + mid.vgsQ2 * mid.vdsQ2).toBeGreaterThan(0)
      if (i === 0) {
        expect(mid.q1On).toBe(true)
        expect(mid.vgsQ1).toBe(12)
        expect(mid.vdsQ1).toBeGreaterThan(0)
        expect(mid.vdsQ1).toBeLessThan(p.vInDc)
      } else {
        expect(mid.q2On).toBe(true)
        expect(mid.vgsQ2).toBe(12)
        expect(mid.vdsQ2).toBeGreaterThan(0)
        expect(mid.vdsQ2).toBeLessThan(p.vInDc)
      }

      const after = getLlcPhaseState(p, op, phaseForUs(fswKhz, zone.endUs - i * 500 / fswKhz + 1e-3, half))
      expect(after.deadTime).toBe(false)
      expect(after.hardSwitchWarning).toBe(false)
      expect(after.overlapZone).toBe('none')
      if (i === 0) expect(after.vdsQ1).toBeCloseTo(0, 9)
      else expect(after.vdsQ2).toBeCloseTo(0, 9)
    }

    expect(op.switching.some(s => s.overlapZone === 'hard')).toBe(true)
    expect(op.switching.some(s => s.overlapZone === 'zvs')).toBe(false)
  })

  it('感性区但换流电荷不足：Vds 仅部分下降并在开通瞬间形成硬开关交叠', () => {
    const p: LlcInput = {
      ...defaultLlc, fswKhz: 60, vInDc: 400,
      lrUh: 40, crNf: 90, lmUh: 200,
    }
    const op = simulateLlc(p)
    expect(op.phaseDeg).toBeGreaterThan(0)
    expect(op.region).toBe('zvs-inductive')
    expect(op.zvs).toBe(false)
    expect(op.overlapZone.every(z => !z.zvs)).toBe(true)

    const zone = op.overlapZone[0]
    expect(zone.startUs).toBeCloseTo(deadTimeUs, 9)
    expect(zone.endUs - zone.startUs).toBeCloseTo(edgeUs, 9)

    const deadMid = getLlcPhaseState(p, op, phaseForUs(60, deadTimeUs * 0.5))
    expect(deadMid.deadTime).toBe(true)
    expect(deadMid.commutating).toBe(true)
    expect(deadMid.zvsTransition).toBe(false)
    expect(deadMid.vdsQ1).toBeGreaterThan(0)
    expect(deadMid.vdsQ1).toBeLessThan(p.vInDc)

    const turnOn = getLlcPhaseState(p, op, phaseForUs(60, deadTimeUs + edgeUs * 0.5))
    expect(turnOn.q1On).toBe(true)
    expect(turnOn.vgsQ1).toBe(12)
    expect(turnOn.hardSwitchWarning).toBe(true)
    expect(turnOn.overlapZone).toBe('hard')
    expect(turnOn.vdsQ1).toBeGreaterThan(0)
    expect(turnOn.vdsQ1).toBeLessThan(p.vInDc)
    expect(op.switching.some(s => s.overlapZone === 'hard')).toBe(true)
  })

  it('0~1 全相位扫描：无 NaN/越界，门极互锁、支路与能量归一化自洽', () => {
    for (const topology of ['half-bridge', 'full-bridge'] as const) {
      for (const fswKhz of [40, 112, 250]) {
        for (const rLoadOhm of [0.08, defaultLlc.rLoadOhm, 2.5, 1, 3, 40]) {
          for (const vInDc of [340, 420]) {
            const input: LlcInput = {
              ...defaultLlc, topology, fswKhz, rLoadOhm, vInDc,
            }
            const op = operatingPoint(input)
            for (let i = 0; i <= 180; i++) {
              const t = i / 180
              const s = getLlcPhaseState(input, op, t)
              finiteNumbers(s, `LLC ${topology}/${fswKhz}/${rLoadOhm}/${vInDc}@${t}`)
              expect(s.q1On && s.q2On).toBe(false)
              expect([0, 12]).toContain(s.vgsQ1)
              expect([0, 12]).toContain(s.vgsQ2)
              expect(s.vgsQ1).toBe(s.q1On ? 12 : 0)
              expect(s.vgsQ2).toBe(s.q2On ? 12 : 0)
              if (s.deadTime) {
                expect(s.q1On).toBe(false)
                expect(s.q2On).toBe(false)
                expect(s.vgsQ1).toBe(0)
                expect(s.vgsQ2).toBe(0)
              }
              expect(s.vdsQ1).toBeGreaterThanOrEqual(-1e-6)
              expect(s.vdsQ2).toBeGreaterThanOrEqual(-1e-6)
              expect(s.vdsQ1).toBeLessThanOrEqual(vInDc + 1e-6)
              expect(s.vdsQ2).toBeLessThanOrEqual(vInDc + 1e-6)
              expect(s.vdsQ1 + s.vdsQ2).toBeCloseTo(vInDc, 9)
              expect(s.iSecondary).toBeGreaterThanOrEqual(0)
              expect(s.inductorEnergy01).toBeGreaterThanOrEqual(0)
              expect(s.inductorEnergy01).toBeLessThanOrEqual(1 + 1e-9)
              expect(s.capacitorEnergy01).toBeGreaterThanOrEqual(0)
              expect(s.capacitorEnergy01).toBeLessThanOrEqual(1 + 1e-9)
              expect(s.tankEnergy01).toBeGreaterThanOrEqual(0)
              expect(s.tankEnergy01).toBeLessThanOrEqual(1 + 1e-9)
              expect(s.bulkLevel01).toBeGreaterThanOrEqual(0)
              expect(s.bulkLevel01).toBeLessThanOrEqual(1 + 1e-9)
              expect(s.overlapZone).toBe(
                s.hardSwitchWarning ? 'hard' : s.zvsTransition ? 'zvs' : 'none')
              if (s.hardSwitchWarning) {
                expect(s.vgsQ1 * s.vdsQ1 + s.vgsQ2 * s.vdsQ2).toBeGreaterThan(0)
              }
              if (!s.deadTime) {
                if (s.q1On) {
                  expect(s.q1Branch).toBe(s.iResonant)
                  expect(s.q2Branch).toBe(0)
                  if (topology === 'full-bridge') expect(s.q4Branch).toBe(s.iResonant)
                } else {
                  expect(s.q2Branch).toBe(-s.iResonant)
                  expect(s.q1Branch).toBe(0)
                  if (topology === 'full-bridge') expect(s.q3Branch).toBe(-s.iResonant)
                }
              }
              expect(Number.isFinite(s.vBridge)).toBe(true)
              expect(s.name.length).toBeGreaterThan(0)
              expect(s.description.length).toBeGreaterThan(0)
            }
            expect(getLlcPhaseState(input, op, 1)).toEqual(getLlcPhaseState(input, op, 0))
          }
        }
      }
    }
  }, 15000)

  it('拒绝 NaN、负数与超过 1 的相位', () => {
    const op = operatingPoint(defaultLlc)
    for (const phase of [NaN, Infinity, -0.001, 1.001]) {
      expect(() => getLlcPhaseState(defaultLlc, op, phase)).toThrow(RangeError)
    }
  })
})
