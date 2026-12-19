import { clamp, range, checked, samples, tau } from './math'
export type PfcMode = 'rectifier' | 'boost-ccm' | 'boost-crm' | 'totem-pole'
export interface PfcInput { vacRms: number, freqLine: 50 | 60, vBusTarget: number, powerOut: number, inductanceUh: number, fswKhz: number, mode: PfcMode }
export const defaultPfc: Readonly<PfcInput> = { vacRms: 220, freqLine: 50, vBusTarget: 400, powerOut: 1000, inductanceUh: 450, fswKhz: 100, mode: 'boost-ccm', }
export const busCapF = 0.001
const count = 2048, diodeDrop = 1.2
export function sampleVin(vacRms:number, freqLine:50|60, half:1|-1, timeUs:number) { return half*Math.SQRT2*vacRms*Math.sin(Math.PI/4 + tau*freqLine*timeUs*1e-6) }
export function validatePfc(p: PfcInput) {
  checked(p,{vacRms:[85,265], vBusTarget:[380,420], powerOut:[100,3000], inductanceUh:[1,1e5], fswKhz:[1,2000]})
  if (![50, 60].includes(p.freqLine)) throw new RangeError('freqLine')
  if (!['rectifier', 'boost-ccm', 'boost-crm', 'totem-pole'].includes(p.mode)) throw new RangeError('mode') }
// Bridge-only comparator: constant power discharge, ideal clamp after two Vf. Use a separate low-voltage 10 mF reservoir to support 3 kW at low line.
function bridgeCycle(p: PfcInput) {
  const cap = 0.01, dt = 1 / (count * p.freqLine), peak = Math.SQRT2 * p.vacRms; let energy = cap * (peak - 2 * diodeDrop) ** 2 / 2
  function step(t: number) {
    const vIn = peak * Math.sin(tau * t), v = Math.max(0, Math.abs(vIn) - 2 * diodeDrop), discharged = energy - dt * p.powerOut; energy = Math.max(discharged, cap * v ** 2 / 2)
    const iIn = v ? Math.sign(vIn) * (energy - discharged) / (dt * v) : 0; return {vIn, iIn, vBusRipple: Math.sqrt(2 * energy / cap)} }
  for (let i = 0; i < count; i++) step(i / count)
  return samples(count, step) }
// Empirical line-current harmonics and illustrative device parameters. Integrate instantaneous input power to get capacitor energy, including harmonics.
function activeCycle(p: PfcInput) {
  const {mode, powerOut, vacRms, vBusTarget, freqLine, fswKhz} = p, crm = mode === 'boost-crm', bridged = mode !== 'totem-pole', h3 = (crm ? 0.045 : 0.026) + 2 / powerOut
  const h5 = -0.015, omega = tau * freqLine
  function losses(pin: number) {
    const i1 = pin / vacRms, meanAbs = Math.SQRT2 * 2 / Math.PI * i1 * (1 + h3 / 3 + h5 / 5), rms2 = i1 ** 2 * (1 + h3 ** 2 + h5 ** 2) * (crm ? 4 / 3 : 1)
    const conductionLoss = rms2 * (bridged ? 0.074 : 0.05) + (bridged ? 2 * diodeDrop * meanAbs + 0.95 * powerOut / vBusTarget : 0)
    const f = crm ? vacRms * (1 - 2 * Math.SQRT2 / Math.PI * vacRms / vBusTarget) / (2 * p.inductanceUh * 1e-6 * i1) : fswKhz * 1000
    const switchingLoss = f * (20e-6 + 0.5 * vBusTarget * meanAbs * 24e-9) * (crm ? 0.35 : 1); return {conductionLoss, switchingLoss} }
  const residual = (pin: number) => { const loss = losses(pin); return pin - loss.conductionLoss - loss.switchingLoss - powerOut }
  let lo = powerOut, hi = powerOut * 2
  while (hi < 12000 && residual(hi) < 0) hi *= 2
  if (residual(hi) < 0) throw new RangeError('No feasible PFC operating point')
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2
    if (residual(mid) > 0) hi = mid
    else lo = mid }
  const pin = hi, {conductionLoss, switchingLoss} = losses(pin), cycle = samples(count, t => {
    const a = tau * t, vIn = Math.SQRT2 * vacRms * Math.sin(a), iIn = Math.SQRT2 * pin / vacRms * (Math.sin(a) + h3 * Math.sin(3*a) + h5 * Math.sin(5*a))
    const deltaE = powerOut / omega * ((h3 - 1) * Math.sin(2*a) / 2 + (h5 - h3) * Math.sin(4*a) / 4 - h5 * Math.sin(6*a) / 6)
    return {vIn, iIn, vBusRipple: Math.sqrt(vBusTarget ** 2 + 2 * deltaE / busCapF)} })
  return {cycle, conductionLoss, switchingLoss} }
export function simulatePfc(p: PfcInput, switchingHalf:1|-1=1) {
  validatePfc(p); if(switchingHalf!==1 && switchingHalf!==-1) throw new RangeError('switchingHalf'); const passive = p.mode === 'rectifier'; const crm = p.mode === 'boost-crm'
  const totem = p.mode === 'totem-pole', {cycle, switchingLoss, conductionLoss} = passive ? {cycle: bridgeCycle(p), switchingLoss: 0, conductionLoss: 0} : activeCycle(p)
  let watts = 0, rms2 = 0, sin = 0, cos = 0; let minBus = Infinity, maxBus = 0, iPeak = 0, deltaIL = 0
  const waveforms = cycle.map(({vIn, iIn, vBusRipple}, index) => {
    const angle = tau * index / count
    if (index < count) { watts += vIn * iIn / count; rms2 += iIn ** 2 / count; sin += iIn * Math.sin(angle) / count; cos += iIn * Math.cos(angle) / count }
    minBus = Math.min(minBus, vBusRipple); maxBus = Math.max(maxBus, vBusRipple); const avg = Math.abs(iIn); const v = Math.abs(vIn)
    const duty = passive ? 0 : Math.max(0, 1 - v / vBusRipple), slope = v * duty / (p.inductanceUh * 1e-6), hz = crm && avg > 1e-9 ? slope / (2 * avg) : p.fswKhz * 1000
    // At light load a fixed-frequency stage enters DCM. Preserve triangle area.
    const ideal = passive ? 0 : crm ? 2 * avg : slope / hz, fraction = ideal > 2 * avg ? Math.sqrt(2 * avg / ideal) : 1, ripple = ideal * fraction
    const low = Math.max(0, avg - ripple / 2), high = low + ripple; deltaIL = Math.max(deltaIL, ripple); iPeak = Math.max(iPeak, high)
    const sw = avg * duty, output = avg - sw, acHalfCycle:1|-1 = index%count < count/2 ? 1 : -1
    return { timeMs: index * 1000 / (count * p.freqLine), acHalfCycle, vIn, iIn, vBusRipple,
      iInductorEnvelopeHigh: high, iInductorEnvelopeLow: low, duty, fraction, fswKhz: hz / 1000, branches: {line: iIn, bridge: totem ? 0 : avg, inductor: passive ? 0 : avg,
        switch: sw, rectifier: output, slowLeg: totem ? iIn : 0, capacitor: output - p.powerOut / vBusRipple, load: p.powerOut / vBusRipple} } })
  const ref = waveforms[!passive && switchingHalf<0 ? 5*count/8 : count/8], cycleState = {ref, waveforms, minBus, maxBus, iPeak}
  const switching = samples(passive ? count : 200, t => ({ ...getPfcPhaseState(p, cycleState, t, passive ? (t>=0.5&&t<1?-1:1) : switchingHalf),
    ...(!passive && {vIn:sampleVin(p.vacRms,p.freqLine,switchingHalf,1000*t/ref.fswKhz)}), timeUs: passive ? 1e6*t/p.freqLine : 1000*t/ref.fswKhz, }))
  const fundamental2 = 2 * (sin ** 2 + cos ** 2)
  return { pf: Math.min(1, watts / (p.vacRms * Math.sqrt(rms2))), thd: 100 * Math.sqrt(Math.max(0, rms2 / fundamental2 - 1)), iPeak, deltaIL,
    deltaVBus: maxBus - minBus, minBus, maxBus, powerIn: watts, conductionLoss: passive ? watts - p.powerOut : conductionLoss, switchingLoss,
    efficiency: 100 * p.powerOut / watts, waveforms, ref, switching } }
type LinePoint = { vIn:number, iIn:number, vBusRipple:number, fraction:number, duty:number, fswKhz:number, iInductorEnvelopeHigh:number, iInductorEnvelopeLow:number }
// Signed branch currents in A. Positive capacitor current enters the positive plate.
export function getPfcPhaseState(p:PfcInput, result:{
  waveforms:LinePoint[], ref:LinePoint, minBus:number, maxBus:number, iPeak:number
}, phase01:number, acHalfCycle:1|-1 = p.mode==='rectifier' && phase01>=0.5 && phase01<1 ? -1 : 1) {
  if(acHalfCycle!==1 && acHalfCycle!==-1) throw new RangeError('acHalfCycle'); const positive = acHalfCycle===1; const t = range('phase', phase01, 0, 1) % 1
  const passive = p.mode === 'rectifier', totem = p.mode === 'totem-pole', a = passive ? result.waveforms[Math.floor(t*count)] : result.ref
  const {fraction, duty, iInductorEnvelopeLow:low, iInductorEnvelopeHigh:high} = a, end = duty*fraction, on = !passive && t < end
  const ramp = on ? t/end : Math.max(0,(fraction-t)/(fraction-end)), iInductor = passive ? Math.abs(a.iIn) : low + (high-low)*ramp, iSwitch = on ? iInductor : 0
  const iRectifier = on ? 0 : iInductor, blank = totem ? Math.min(80e-6*a.fswKhz,(1-end)/2) : 0, syncOn = totem && t >= end+blank && t < Math.min(fraction,1-blank)
  const qhOn = positive ? syncOn : totem && on, qlOn = positive ? totem && on : syncOn, deadTime = totem && !qhOn && !qlOn && (t < end+blank || t >= 1-blank)
  const loadBranch = p.powerOut/a.vBusRipple, elapsed = Math.max(0,Math.min(t,fraction)-end), charge = elapsed*(high+iRectifier)/2 - loadBranch*t
  const capBranch = iRectifier-loadBranch, capChargeSign = capBranch > 0 ? 1 : -1, fall = (high-low)/(fraction-end)
  const peakAt = Math.max(0,Math.min(fraction-end,(high-loadBranch)/fall)), rise = peakAt*(high-loadBranch-fall*peakAt/2)
  // At very low CrM frequencies the small-ripple approximation breaks down. Scale the whole cycle together, preserving charge/discharge slopes and extrema.
  const valley = -loadBranch*end, final = (fraction-end)*(high+low)/2-loadBranch, maxCharge = Math.max(-valley, Math.abs(valley+rise), Math.abs(final))
  const limit = 0.2*p.vBusTarget, ripple = charge/Math.max(busCapF*a.fswKhz*1000, maxCharge/limit)
  const vBulk = passive ? a.vBusRipple : Math.max(10, a.vBusRipple+clamp(ripple,-limit,limit))
  const vdsQ1 = passive || on ? 0 : t >= fraction ? Math.min(vBulk,Math.abs(a.vIn)) : vBulk, level = passive ? (vBulk-result.minBus)/(result.maxBus-result.minBus || 1)
    : (charge+loadBranch*end)/Math.max(rise,loadBranch*end,1e-12)
  const conducting = !totem && iInductor>0, forward = conducting && positive, backward = conducting && !positive
  const bridgeDiodes:[boolean,boolean,boolean,boolean] = [forward,backward,backward,forward], vdsQl = totem && !positive ? vBulk-vdsQ1 : vdsQ1, line = acHalfCycle*iInductor
  const half = positive?'交流正半周(+)':'交流负半周(-)', path = totem ? (positive?'慢管 SL2':'慢管 SL1')+' 导通' : conducting ? (positive?'D1 + D4':'D2 + D3')+' 整流' : '整流桥截止'
  const name = passive ? (iRectifier ? '峰值脉冲 · 整流桥导通' : '整流桥截止') : on ? (totem?(positive?'高频管 QL':'高频管 QH'):'Q1')+' ON · 电感储能' : !iRectifier ? '断续区 · 电感电流归零'
    : (totem ? syncOn?(positive?'QH':'QL')+' 同步续流':'死区 · 体二极管续流' : 'Q1 OFF · D1 导通')+' · 电感释能'
  return { acHalfCycle, bridgeDiodes, sl1On:totem&&!positive, sl2On:totem&&positive, name, description:[half,path,name,capBranch>0?'母线充电':'母线放电供负载'].join(' · '),
    q1On:on, d1On:!totem && iRectifier>0, qhOn, qlOn, deadTime, vgsQ1:on?12:0, vdsQ1, vgsQh:qhOn?12:0, vdsQh:passive?0:vBulk-vdsQl,
    vgsQl:qlOn?12:0, vdsQl, vBulk, vIn:acHalfCycle*Math.abs(a.vIn), iIn:line, iInductor, iSwitch, iRectifier, bridgeBranch:totem?0:line,
    inductorBranch:passive?0:totem?line:iInductor, switchBranch:iSwitch, diodeBranch:syncOn?0:iRectifier,
    capChargeSign, capBranch, loadBranch, inductorEnergy01:passive?0:(iInductor/high)**2, bulkLevel01:0.12+0.76*Math.min(1,Math.max(0,level)), } }
