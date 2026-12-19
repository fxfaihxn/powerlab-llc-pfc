import { range, checked, samples, tau } from './math'
export interface LlcInput { topology: 'half-bridge' | 'full-bridge', vInDc: number, fswKhz: number, lrUh: number, crNf: number, lmUh: number, rLoadOhm: number, turnsRatioN: number }
export const ratedVout = 12
const ratedBus = 400, ratedRatio = ratedBus / (2 * ratedVout), ratedLoad = 3 * (4 / ratedRatio) ** 2
export const defaultLlc: Readonly<LlcInput> = { topology: 'half-bridge', vInDc: ratedBus, fswKhz: 112,
  lrUh: 40, crNf: 63.33, lmUh: 200, rLoadOhm: ratedLoad, turnsRatioN: ratedRatio, }
export type Region = 'zvs-inductive' | 'zcs-capacitive' | 'light-load-drift'
// Full-wave secondary, fixed physical N. Only source-referred resistance changes with the drive factor. Using it for tank Q would count the bridge twice.
export function tank(input: LlcInput) {
  const { topology, lrUh, lmUh, crNf, turnsRatioN: n, rLoadOhm } = input; if (topology !== 'half-bridge' && topology !== 'full-bridge') throw new RangeError('topology')
  checked(input,{lrUh:[0.01,1e5], lmUh:[0.01,1e6], crNf:[0.01,1e6], turnsRatioN:[0.01,2e3], rLoadOhm:[0.0001,1e6]}); const drive = topology === 'half-bridge' ? 0.5 : 1
  const fr = 1e-3 / (tau * Math.sqrt(lrUh * crNf * 1e-15)) // kHz
  const k = lmUh / lrUh, fm = fr / Math.sqrt(1 + k), rac = 8 * n ** 2 * rLoadOhm / Math.PI ** 2, z0 = Math.sqrt(1000 * lrUh / crNf)
  return { drive, fr, fm, k, rac, sourceRac: rac / drive ** 2, z0, q: z0 / rac } }
export function fhaGain(fn: number, q: number, k: number) {
  if (!(fn > 0 && q >= 0 && k > 0 && Number.isFinite(fn + q + k))) throw new RangeError('FHA'); return 1 / Math.hypot(1 + (1 - 1 / fn ** 2) / k, q * (fn - 1 / fn)) }
export function boundaryFn(q: number, k: number) {
  const a = (k * q) ** 2, b = 1 + k - a, d = Math.hypot(b, 2 * k * q); return Math.sqrt(b >= 0 ? 2 / (b + d) : (d - b) / (2 * a)) }
export function operatingPoint(input: LlcInput) {
  const { fswKhz, vInDc, turnsRatioN: n } = input; range('fswKhz', fswKhz, 40, 250); range('vInDc', vInDc, 0.01, 600); const params = tank(input)
  const { fr, k, q, drive, z0 } = params, fn = fswKhz / fr, gain = fhaGain(fn, q, k), x = fn * k, parallelX = x / (1 + (q * x) ** 2), re = q * x * parallelX
  const im = fn - 1 / fn + parallelX, phase = Math.atan2(im, re), amplitude = vInDc * drive, iPeak = 4 * amplitude / (Math.PI * z0 * Math.hypot(re, im))
  const vOut = gain * amplitude / n, powerOut = vOut ** 2 / input.rLoadOhm, drift = q < 0.15 && fn > 1.35
  const region: Region = im <= 0 ? 'zcs-capacitive' : drift ? 'light-load-drift' : 'zvs-inductive'
  // Charge both 150 pF switch capacitances within a 150 ns dead time.
  const commutation = iPeak * Math.sin(phase), zvs = commutation * deadTimeUs * 1e-6 >= 300e-12 * vInDc, secondaryRms = Math.PI * (vOut / input.rLoadOhm) / (2 * Math.SQRT2)
  const conductionLoss = (0.09 + 0.035 / drive) * iPeak ** 2 / 2 + 0.002 * secondaryRms ** 2, eventsHz = 4 * drive * fswKhz * 1000, reverse = Math.max(0, -commutation)
  const qrr = zvs ? 0 : 100e-9 * iPeak + 240e-9 * reverse, residualV = zvs ? 0 : Math.max(0, vInDc - Math.max(0, commutation) * deadTimeUs / 300e-6)
  const turnOnLoss = 0.5 * residualV * Math.abs(commutation) * edgeUs * 1e-6 * eventsHz, recoveryLoss = vInDc * qrr * eventsHz
  const cossLoss = 0.5 * 300e-12 * residualV ** 2 * eventsHz, turnOffLoss = 0.12 * 0.5 * 300e-12 * vInDc ** 2 * eventsHz
  const switchingLoss = turnOffLoss + turnOnLoss + recoveryLoss + cossLoss, loss = conductionLoss + switchingLoss + 4 * (fswKhz / 100) ** 1.4
  return { ...params, fn, gain, phaseDeg: phase * 360 / tau, region, zvs, vOut, powerOut, conductionLoss, switchingLoss, turnOnLoss, recoveryLoss, cossLoss, turnOffLoss,
    loss, efficiency: 100 * powerOut / (powerOut + loss), iPeak, amplitude } }
export function simulateLlc(input: LlcInput) { range('vInDc', input.vInDc, 340, 420); const op = operatingPoint(input); const { q, k } = op
  const curves = [...new Set([0.2, 0.5, 0.8, q])].map(q => ({ q, points: samples(240, t => {   const fn = 0.1 + t * 2.4; return {fn, gain: fhaGain(fn, q, k)} }), }))
  const boundary = samples(120, t => { const q = 0.03 + t * 2, fn = boundaryFn(q, k); return {q, fn, gain: fhaGain(fn, q, k)} })
  // Resolve the 50 ns turn-on edge even at the lowest switching frequency.
  const sample=(t:number)=>({...getLlcPhaseState(input,op,t),timeUs:t*1000/input.fswKhz}), waveforms=samples(256,sample), switching=samples(1024,sample)
  const overlapZone = (['Q1','Q2'] as const).map((gate,i)=>{
    const startUs = i*500/input.fswKhz + (op.zvs?0:deadTimeUs); return {gate,startUs,endUs:startUs+(op.zvs?deadTimeUs:edgeUs),zvs:op.zvs} })
  return { ...op, curves, boundary, waveforms, switching, overlapZone } }
export const deadTimeUs = 0.15
export const edgeUs = 0.05
export function getLlcPhaseState(input:LlcInput, op:ReturnType<typeof operatingPoint>, phase01:number) {
  const t = range('phase',phase01,0,1)%1, { q,k,fn,gain,amplitude,iPeak,phaseDeg,z0 } = op, lag = Math.atan2(q*(fn-1/fn),1+(1-1/fn**2)/k), angle = t*tau
  const phi = phaseDeg*tau/360, iResonant = iPeak*Math.sin(angle-phi), iMagnetizing = -4*amplitude*gain*Math.cos(angle-lag)/(Math.PI*z0*k*fn)
  const primary = iResonant-iMagnetizing, secondaryBranch = primary*input.turnsRatioN, vBulk = input.vInDc, positive = t<0.5, us = (t%0.5)*1000/input.fswKhz
  const deadTime = us<deadTimeUs, slew = Math.max(0,iPeak*Math.sin(phi))/(300e-6*vBulk), residual = op.zvs ? 0 : Math.max(0,1-slew*deadTimeUs)
  const remaining = deadTime ? Math.max(0,1-slew*us) : residual*Math.max(0,1-(us-deadTimeUs)/edgeUs)
  const vdsQ1 = vBulk*(positive?remaining:1-remaining), q1On = !deadTime && positive, q2On = !deadTime && !positive, hardSwitchWarning = !deadTime && remaining>0
  const zvsTransition = deadTime && op.zvs, full = input.topology==='full-bridge', commutating = deadTime && slew>0 && remaining>0, upper = deadTime ? iResonant<0 : positive
  const supply = upper ? iResonant : -iResonant, name = deadTime ? !op.zvs?'死区 · 换流电荷不足':remaining?'死区 · 电流给开关电容换流':'ZVS · 体二极管续流'
    : (positive ? full?'Q1 + Q4':'Q1' : full?'Q2 + Q3':'Q2')+' ON'
  const l = Math.sin(angle-phi)**2, c = Math.cos(angle-phi)**2
  return { name, description:name+(hardSwitchWarning?' · Vds 未归零，硬开关损耗！': deadTime?' · 两管均 OFF':(supply<0?' · 能量回送母线':' · 谐振腔传能')+(primary>0?' · D1 导通':' · D2 导通')),
    q1On,q2On,commutating,deadTime,zvsTransition,hardSwitchWarning, overlapZone:hardSwitchWarning?'hard':zvsTransition?'zvs':'none',
    vgsQ1:q1On?12:0, vgsQ2:q2On?12:0, vdsQ1, vdsQ2:vBulk-vdsQ1,vBulk, vBridge:positive?amplitude:-amplitude, iResonant,iMagnetizing,iSecondary:Math.abs(secondaryBranch),
    dcSupply:op.powerOut/(vBulk*(op.efficiency/100)), bridgeBranch:supply, tankBranch:iResonant, magnetizingBranch:iMagnetizing, secondaryBranch,
    q1Branch:upper?iResonant:0, q2Branch:upper?0:-iResonant, q3Branch:full && !upper ? -iResonant:0, q4Branch:full && upper ? iResonant:0,
    inductorEnergy01:l, capacitorEnergy01:c, tankEnergy01:(l+c/fn**2)/Math.max(1,1/fn**2), bulkLevel01:(vBulk/420)**2, } }
