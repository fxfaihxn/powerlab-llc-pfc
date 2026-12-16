import { range, samples, tau } from './math'

export type PfcMode = 'rectifier' | 'boost-ccm' | 'boost-crm' | 'totem-pole'
export interface PfcInput {
  vacRms: number
  freqLine: 50 | 60
  vBusTarget: number
  powerOut: number
  inductanceUh: number
  fswKhz: number
  mode: PfcMode
}

export const defaultPfc: Readonly<PfcInput> = {
  vacRms: 220, freqLine: 50, vBusTarget: 400, powerOut: 1000,
  inductanceUh: 450, fswKhz: 100, mode: 'boost-ccm',
}
export const busCapF = 0.001
const count = 2048
const diodeDrop = 1.2

export function validatePfc(p: PfcInput) {
  range('vacRms', p.vacRms, 85, 265)
  range('vBusTarget', p.vBusTarget, 380, 420)
  range('powerOut', p.powerOut, 100, 3000)
  range('inductanceUh', p.inductanceUh, 1, 1e5)
  range('fswKhz', p.fswKhz, 1, 2000)
  if (![50, 60].includes(p.freqLine)) throw new RangeError('freqLine')
  if (!['rectifier', 'boost-ccm', 'boost-crm', 'totem-pole'].includes(p.mode))
    throw new RangeError('mode')
}

// Bridge-only comparator: constant power discharge, ideal clamp after two Vf.
// Use a separate low-voltage 10 mF reservoir to support 3 kW at low line.
function bridgeCycle(p: PfcInput) {
  const cap = 0.01
  const dt = 1 / (count * p.freqLine)
  const peak = Math.SQRT2 * p.vacRms
  let energy = cap * (peak - 2 * diodeDrop) ** 2 / 2
  function step(t: number) {
    const vIn = peak * Math.sin(tau * t)
    const v = Math.max(0, Math.abs(vIn) - 2 * diodeDrop)
    const discharged = energy - dt * p.powerOut
    energy = Math.max(discharged, cap * v ** 2 / 2)
    const iIn = v ? Math.sign(vIn) * (energy - discharged) / (dt * v) : 0
    return {vIn, iIn, vBusRipple: Math.sqrt(2 * energy / cap)}
  }
  for (let i = 0; i < count; i++) step(i / count)
  return samples(count, step)
}

// Empirical line-current harmonics and illustrative device parameters.
// Integrate instantaneous input power to get capacitor energy, including harmonics.
function activeCycle(p: PfcInput) {
  const {mode, powerOut, vacRms, vBusTarget, freqLine, fswKhz} = p
  const crm = mode === 'boost-crm'
  const bridged = mode !== 'totem-pole'
  const h3 = (crm ? 0.045 : 0.026) + 2 / powerOut
  const h5 = -0.015
  const omega = tau * freqLine
  function losses(pin: number) {
    const i1 = pin / vacRms
    const meanAbs = Math.SQRT2 * 2 / Math.PI * i1 * (1 + h3 / 3 + h5 / 5)
    const rms2 = i1 ** 2 * (1 + h3 ** 2 + h5 ** 2) * (crm ? 4 / 3 : 1)
    const conductionLoss = rms2 * (bridged ? 0.074 : 0.05)
      + (bridged ? 2 * diodeDrop * meanAbs + 0.95 * powerOut / vBusTarget : 0)
    const f = crm ? vacRms * (1 - 2 * Math.SQRT2 / Math.PI * vacRms / vBusTarget)
      / (2 * p.inductanceUh * 1e-6 * i1) : fswKhz * 1000
    const switchingLoss = f * (20e-6 + 0.5 * vBusTarget * meanAbs * 24e-9) * (crm ? 0.35 : 1)
    return {conductionLoss, switchingLoss}
  }
  // Solve Pin - losses(Pin) = Pout on the low-current branch.
  const residual = (pin: number) => {
    const loss = losses(pin)
    return pin - loss.conductionLoss - loss.switchingLoss - powerOut
  }
  let lo = powerOut, hi = powerOut * 2
  while (hi < 12000 && residual(hi) < 0) hi *= 2
  if (residual(hi) < 0) throw new RangeError('No feasible PFC operating point')
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2
    if (residual(mid) > 0) hi = mid
    else lo = mid
  }
  const pin = hi
  const {conductionLoss, switchingLoss} = losses(pin)
  const cycle = samples(count, t => {
    const a = tau * t
    const vIn = Math.SQRT2 * vacRms * Math.sin(a)
    const iIn = Math.SQRT2 * pin / vacRms * (Math.sin(a) + h3 * Math.sin(3*a) + h5 * Math.sin(5*a))
    const deltaE = powerOut / omega * ((h3 - 1) * Math.sin(2*a) / 2
      + (h5 - h3) * Math.sin(4*a) / 4 - h5 * Math.sin(6*a) / 6)
    return {vIn, iIn, vBusRipple: Math.sqrt(vBusTarget ** 2 + 2 * deltaE / busCapF)}
  })
  return {cycle, conductionLoss, switchingLoss}
}

export function simulatePfc(p: PfcInput) {
  validatePfc(p)
  const passive = p.mode === 'rectifier'
  const crm = p.mode === 'boost-crm'
  const totem = p.mode === 'totem-pole'
  const {cycle, switchingLoss, conductionLoss} = passive
    ? {cycle: bridgeCycle(p), switchingLoss: 0, conductionLoss: 0} : activeCycle(p)
  let watts = 0, rms2 = 0, sin = 0, cos = 0
  let minBus = Infinity, maxBus = 0, iPeak = 0, deltaIL = 0
  const waveforms = cycle.map(({vIn, iIn, vBusRipple}, index) => {
    const angle = tau * index / count
    if (index < count) {
      watts += vIn * iIn / count
      rms2 += iIn ** 2 / count
      sin += iIn * Math.sin(angle) / count
      cos += iIn * Math.cos(angle) / count
    }
    minBus = Math.min(minBus, vBusRipple)
    maxBus = Math.max(maxBus, vBusRipple)
    const avg = Math.abs(iIn)
    const v = Math.abs(vIn)
    const duty = passive ? 0 : Math.max(0, 1 - v / vBusRipple)
    const slope = v * duty / (p.inductanceUh * 1e-6)
    const hz = crm && avg > 1e-9 ? slope / (2 * avg) : p.fswKhz * 1000
    // At light load a fixed-frequency stage enters DCM. Preserve triangle area.
    const ideal = passive ? 0 : crm ? 2 * avg : slope / hz
    const fraction = ideal > 2 * avg ? Math.sqrt(2 * avg / ideal) : 1
    const ripple = ideal * fraction
    const low = Math.max(0, avg - ripple / 2)
    const high = low + ripple
    deltaIL = Math.max(deltaIL, ripple)
    iPeak = Math.max(iPeak, high)
    const sw = avg * duty
    const output = avg - sw
    return { timeMs: index * 1000 / (count * p.freqLine), vIn, iIn, vBusRipple,
      iInductorEnvelopeHigh: high, iInductorEnvelopeLow: low, duty, fraction, fswKhz: hz / 1000,
      branches: {line: iIn, bridge: totem ? 0 : avg, inductor: passive ? 0 : avg,
        switch: sw, rectifier: output, slowLeg: totem ? iIn : 0,
        capacitor: output - p.powerOut / vBusRipple, load: p.powerOut / vBusRipple} }
  })
  const ref = waveforms[count / 8] // local switching cycle at 45° line angle
  const switching = passive ? [] : samples(128, t => {
    const u = t / ref.fraction
    const on = u < ref.duty
    const ramp = on ? u / ref.duty : Math.max(0, (1 - u) / (1 - ref.duty))
    const iInductor = ref.iInductorEnvelopeLow + ramp * (ref.iInductorEnvelopeHigh - ref.iInductorEnvelopeLow)
    return { timeUs: 1000 * t / ref.fswKhz, iInductor, iSwitch: on ? iInductor : 0,
      iRectifier: on ? 0 : iInductor }
  })
  const fundamental2 = 2 * (sin ** 2 + cos ** 2)
  return { pf: Math.min(1, watts / (p.vacRms * Math.sqrt(rms2))),
    thd: 100 * Math.sqrt(Math.max(0, rms2 / fundamental2 - 1)), iPeak, deltaIL,
    deltaVBus: maxBus - minBus, minBus, maxBus, powerIn: watts,
    conductionLoss: passive ? watts - p.powerOut : conductionLoss, switchingLoss,
    efficiency: 100 * p.powerOut / watts, waveforms, switching }
}
