import { range, samples, tau } from './math'

export interface LlcInput {
  topology: 'half-bridge' | 'full-bridge'
  vInDc: number
  fswKhz: number
  lrUh: number
  crNf: number
  lmUh: number
  rLoadOhm: number
  turnsRatioN: number // Np/Ns
}

export const defaultLlc: Readonly<LlcInput> = {
  topology: 'half-bridge', vInDc: 400, fswKhz: 112,
  lrUh: 40, crNf: 63.33, lmUh: 200, rLoadOhm: 3, turnsRatioN: 4,
}

export type Region = 'zvs-inductive' | 'zcs-capacitive' | 'light-load-drift'

// Full-wave secondary, fixed physical N. Only source-referred resistance
// changes with the drive factor. Using it for tank Q would count the bridge twice.
export function tank(input: LlcInput) {
  const { topology, lrUh, lmUh, crNf, turnsRatioN: n, rLoadOhm } = input
  if (topology !== 'half-bridge' && topology !== 'full-bridge') throw new RangeError('topology')
  range('lrUh', lrUh, 0.01, 1e5)
  range('lmUh', lmUh, 0.01, 1e6)
  range('crNf', crNf, 0.01, 1e6)
  range('turnsRatioN', n, 0.01, 1e3)
  range('rLoadOhm', rLoadOhm, 0.001, 1e6)
  const drive = topology === 'half-bridge' ? 0.5 : 1
  const fr = 1e-3 / (tau * Math.sqrt(lrUh * crNf * 1e-15)) // kHz
  const k = lmUh / lrUh
  const fm = fr / Math.sqrt(1 + k)
  const rac = 8 * n ** 2 * rLoadOhm / Math.PI ** 2
  const z0 = Math.sqrt(1000 * lrUh / crNf)
  return { drive, fr, fm, k, rac, sourceRac: rac / drive ** 2, z0, q: z0 / rac }
}

export function fhaGain(fn: number, q: number, k: number) {
  if (!(fn > 0 && q >= 0 && k > 0 && Number.isFinite(fn + q + k))) throw new RangeError('FHA')
  return 1 / Math.hypot(1 + (1 - 1 / fn ** 2) / k, q * (fn - 1 / fn))
}

// Solve Im(Zin)=0 for y=fn², using the stable root on each side of b=0.
export function boundaryFn(q: number, k: number) {
  const a = (k * q) ** 2
  const b = 1 + k - a
  const d = Math.hypot(b, 2 * k * q)
  return Math.sqrt(b >= 0 ? 2 / (b + d) : (d - b) / (2 * a))
}

// Also used for instantaneous bus values outside the nominal DC input window.
export function operatingPoint(input: LlcInput) {
  const { fswKhz, vInDc, turnsRatioN: n } = input
  range('fswKhz', fswKhz, 40, 250)
  range('vInDc', vInDc, 0.01, 600)
  const params = tank(input)
  const { fr, k, q, drive, z0 } = params
  const fn = fswKhz / fr
  const gain = fhaGain(fn, q, k)
  const x = fn * k
  const parallelX = x / (1 + (q * x) ** 2)
  const re = q * x * parallelX
  const im = fn - 1 / fn + parallelX
  const phase = Math.atan2(im, re)
  const amplitude = vInDc * drive
  const iPeak = 4 * amplitude / (Math.PI * z0 * Math.hypot(re, im))
  const vOut = gain * amplitude / n
  const powerOut = vOut ** 2 / input.rLoadOhm
  const drift = q < 0.15 && fn > 1.35
  const region: Region = im <= 0 ? 'zcs-capacitive' : drift ? 'light-load-drift' : 'zvs-inductive'
  // Charge both 150 pF switch capacitances within a 150 ns dead time.
  const zvs = iPeak * Math.sin(phase) * 150e-9 >= 300e-12 * vInDc
  const conductionLoss = (0.09 + 0.035 / drive) * iPeak ** 2 / 2 + 0.45 * vOut / input.rLoadOhm
  const switchingLoss = (zvs ? 0.12 : 1) * 300e-12 * vInDc ** 2 * fswKhz * 1000 * 2 * drive
  const loss = conductionLoss + switchingLoss + 4 * (fswKhz / 100) ** 1.4
  return { ...params, fn, gain, phaseDeg: phase * 360 / tau, region, zvs, vOut, powerOut,
    conductionLoss, switchingLoss, loss, efficiency: 100 * powerOut / (powerOut + loss),
    iPeak, amplitude }
}

export function simulateLlc(input: LlcInput) {
  range('vInDc', input.vInDc, 340, 420)
  const op = operatingPoint(input)
  const { q, k, fn, gain, amplitude, iPeak, phaseDeg, z0 } = op
  const curves = [...new Set([0.2, 0.5, 0.8, q])].map(q => ({
    q, points: samples(240, t => {
      const fn = 0.1 + t * 2.4
      return {fn, gain: fhaGain(fn, q, k)}
    }),
  }))
  const boundary = samples(120, t => {
    const q = 0.03 + t * 2
    const fn = boundaryFn(q, k)
    return {q, fn, gain: fhaGain(fn, q, k)}
  })
  const lag = Math.atan2(q * (fn - 1 / fn), 1 + (1 - 1 / fn ** 2) / k)
  const waveforms = samples(256, t => {
    const angle = t * tau
    const iResonant = iPeak * Math.sin(angle - phaseDeg * tau / 360)
    const iMagnetizing = -4 * amplitude * gain * Math.cos(angle - lag) / (Math.PI * z0 * k * fn)
    return { timeUs: t * 1000 / input.fswKhz,
      vBridge: t < 0.5 || t === 1 ? amplitude : -amplitude, // AC coupled
      iResonant, iMagnetizing, iSecondary: (iResonant - iMagnetizing) * input.turnsRatioN }
  })
  return { ...op, curves, boundary, waveforms }
}
