import { clamp, range, samples, tau } from './math'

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

// Switching captures use microseconds relative to the selected line angle.
export function sampleVin(vacRms:number, freqLine:50|60, half:1|-1, timeUs:number) {
  return half*Math.SQRT2*vacRms*Math.sin(Math.PI/4 + tau*freqLine*timeUs*1e-6)
}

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

export function simulatePfc(p: PfcInput, switchingHalf:1|-1=1) {
  validatePfc(p)
  if(switchingHalf!==1 && switchingHalf!==-1) throw new RangeError('switchingHalf')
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
    const acHalfCycle:1|-1 = index%count < count/2 ? 1 : -1
    return { timeMs: index * 1000 / (count * p.freqLine), acHalfCycle, vIn, iIn, vBusRipple,
      iInductorEnvelopeHigh: high, iInductorEnvelopeLow: low, duty, fraction, fswKhz: hz / 1000,
      branches: {line: iIn, bridge: totem ? 0 : avg, inductor: passive ? 0 : avg,
        switch: sw, rectifier: output, slowLeg: totem ? iIn : 0,
        capacitor: output - p.powerOut / vBusRipple, load: p.powerOut / vBusRipple} }
  })
  // Local switching cycle at 45° or 225°. Passive captures always span the whole line.
  const ref = waveforms[!passive && switchingHalf<0 ? 5*count/8 : count/8]
  const cycleState = {ref, waveforms, minBus, maxBus, iPeak}
  const switching = samples(passive ? count : 200, t => ({
    ...getPfcPhaseState(p, cycleState, t, passive ? (t>=0.5&&t<1?-1:1) : switchingHalf),
    ...(!passive && {vIn:sampleVin(p.vacRms,p.freqLine,switchingHalf,1000*t/ref.fswKhz)}),
    timeUs: passive ? 1e6*t/p.freqLine : 1000*t/ref.fswKhz,
  }))
  const fundamental2 = 2 * (sin ** 2 + cos ** 2)
  return { pf: Math.min(1, watts / (p.vacRms * Math.sqrt(rms2))),
    thd: 100 * Math.sqrt(Math.max(0, rms2 / fundamental2 - 1)), iPeak, deltaIL,
    deltaVBus: maxBus - minBus, minBus, maxBus, powerIn: watts,
    conductionLoss: passive ? watts - p.powerOut : conductionLoss, switchingLoss,
    efficiency: 100 * p.powerOut / watts, waveforms, ref, switching }
}

type LinePoint = {
  vIn:number, iIn:number, vBusRipple:number, fraction:number, duty:number, fswKhz:number,
  iInductorEnvelopeHigh:number, iInductorEnvelopeLow:number
}

// Signed branch currents in A. Positive capacitor current enters the positive plate.
export function getPfcPhaseState(p:PfcInput, result:{
  waveforms:LinePoint[], ref:LinePoint, minBus:number, maxBus:number, iPeak:number
}, phase01:number, acHalfCycle:1|-1 = p.mode==='rectifier' && phase01>=0.5 && phase01<1 ? -1 : 1) {
  if(acHalfCycle!==1 && acHalfCycle!==-1) throw new RangeError('acHalfCycle')
  const positive = acHalfCycle===1
  const t = range('phase', phase01, 0, 1) % 1
  const passive = p.mode === 'rectifier'
  const totem = p.mode === 'totem-pole'
  const a = passive ? result.waveforms[Math.floor(t*count)] : result.ref
  const {fraction, duty, iInductorEnvelopeLow:low, iInductorEnvelopeHigh:high} = a
  const end = duty*fraction
  const on = !passive && t < end
  const ramp = on ? t/end : Math.max(0,(fraction-t)/(fraction-end))
  const iInductor = passive ? Math.abs(a.iIn) : low + (high-low)*ramp
  const iSwitch = on ? iInductor : 0
  const iRectifier = on ? 0 : iInductor
  // During blanking the synchronous device's body diode carries IL.
  const blank = totem ? Math.min(80e-6*a.fswKhz,(1-end)/2) : 0
  const syncOn = totem && t >= end+blank && t < Math.min(fraction,1-blank)
  const qhOn = positive ? syncOn : totem && on
  const qlOn = positive ? totem && on : syncOn
  const deadTime = totem && !qhOn && !qlOn && (t < end+blank || t >= 1-blank)
  const loadBranch = p.powerOut/a.vBusRipple
  // Integrate the falling current ramp, including the load during the on interval.
  const elapsed = Math.max(0,Math.min(t,fraction)-end)
  const charge = elapsed*(high+iRectifier)/2 - loadBranch*t
  const capBranch = iRectifier-loadBranch
  const capChargeSign = capBranch > 0 ? 1 : -1
  // Magnify the local ripple between the on-time valley and off-time peak.
  const fall = (high-low)/(fraction-end)
  const peakAt = Math.max(0,Math.min(fraction-end,(high-loadBranch)/fall))
  const rise = peakAt*(high-loadBranch-fall*peakAt/2)
  // At very low CrM frequencies the small-ripple approximation breaks down.
  // Scale the whole cycle together, preserving charge/discharge slopes and extrema.
  const valley = -loadBranch*end
  const final = (fraction-end)*(high+low)/2-loadBranch
  const maxCharge = Math.max(-valley, Math.abs(valley+rise), Math.abs(final))
  const limit = 0.2*p.vBusTarget
  const ripple = charge/Math.max(busCapF*a.fswKhz*1000, maxCharge/limit)
  const vBulk = passive ? a.vBusRipple : Math.max(10, a.vBusRipple+clamp(ripple,-limit,limit))
  const vdsQ1 = passive || on ? 0 : t >= fraction ? Math.min(vBulk,Math.abs(a.vIn)) : vBulk
  const level = passive ? (vBulk-result.minBus)/(result.maxBus-result.minBus || 1)
    : (charge+loadBranch*end)/Math.max(rise,loadBranch*end,1e-12)
  const conducting = !totem && iInductor>0
  const forward = conducting && positive, backward = conducting && !positive
  const bridgeDiodes:[boolean,boolean,boolean,boolean] = [forward,backward,backward,forward]
  const vdsQl = totem && !positive ? vBulk-vdsQ1 : vdsQ1
  const line = acHalfCycle*iInductor
  const half = positive?'交流正半周(+)':'交流负半周(-)'
  const path = totem ? (positive?'慢管 SL2':'慢管 SL1')+' 导通'
    : conducting ? (positive?'D1 + D4':'D2 + D3')+' 整流' : '整流桥截止'
  const name = passive ? (iRectifier ? '峰值脉冲 · 整流桥导通' : '整流桥截止')
    : on ? (totem?(positive?'高频管 QL':'高频管 QH'):'Q1')+' ON · 电感储能'
    : !iRectifier ? '断续区 · 电感电流归零'
    : (totem ? syncOn?(positive?'QH':'QL')+' 同步续流':'死区 · 体二极管续流' : 'Q1 OFF · D1 导通')+' · 电感释能'
  return {
    acHalfCycle, bridgeDiodes, sl1On:totem&&!positive, sl2On:totem&&positive,
    name, description:[half,path,name,capBranch>0?'母线充电':'母线放电供负载'].join(' · '),
    q1On:on, d1On:!totem && iRectifier>0, qhOn, qlOn, deadTime,
    vgsQ1:on?12:0, vdsQ1, vgsQh:qhOn?12:0, vdsQh:passive?0:vBulk-vdsQl,
    vgsQl:qlOn?12:0, vdsQl, vBulk, vIn:acHalfCycle*Math.abs(a.vIn), iIn:line,
    iInductor, iSwitch, iRectifier, bridgeBranch:totem?0:line,
    inductorBranch:passive?0:totem?line:iInductor, switchBranch:iSwitch, diodeBranch:syncOn?0:iRectifier,
    capChargeSign, capBranch, loadBranch, inductorEnergy01:passive?0:(iInductor/high)**2,
    bulkLevel01:0.12+0.76*Math.min(1,Math.max(0,level)),
  }
}
