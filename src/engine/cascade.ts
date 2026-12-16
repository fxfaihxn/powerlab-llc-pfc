import { busCapF, defaultPfc, simulatePfc, validatePfc, type PfcInput } from './pfc'
import { boundaryFn, defaultLlc, fhaGain, operatingPoint, ratedVout, tank, type LlcInput } from './llc'
import { clamp, range, tau } from './math'

export interface CascadeInput {
  pfc: PfcInput // powerOut is derived from the LLC load
  llc: LlcInput // vInDc and fswKhz are controlled
  targetVout: number
  sagVacRms: number
  loadFactor: number // output conductance multiplier
}

export const defaultCascade: CascadeInput = {
  pfc: defaultPfc, llc: defaultLlc, targetVout: ratedVout, sagVacRms: 110, loadFactor: 1.25,
}

export const loadStepPreset: CascadeInput = {
  ...defaultCascade, sagVacRms: defaultPfc.vacRms, loadFactor: 5,
  llc: {...defaultLlc, rLoadOhm: defaultLlc.rLoadOhm * 5},
}

// Follow the monotonic inductive branch. Saturation is observable at both limits.
function regulator(input: LlcInput, target: number) {
  const {k, q, fr, drive} = tank(input)
  const lower = clamp(fr * boundaryFn(q, k), 40, 250)
  return (bus: number, correction = 0) => {
    const required = target * input.turnsRatioN / (drive * bus)
    const setpoint = required * (1 + correction)
    let lo = lower, hi = 250
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (fhaGain(mid / fr, q, k) > setpoint) lo = mid
      else hi = mid
    }
    return {required, command: hi, saturated: hi - lower < 0.001 || 250 - hi < 0.001}
  }
}

export function simulateCascade(input: CascadeInput) {
  const {pfc, llc, targetVout, sagVacRms, loadFactor} = input
  if (pfc.mode === 'rectifier') throw new RangeError('Cascade requires active PFC')
  validatePfc(pfc)
  range('sagVacRms', sagVacRms, 85, pfc.vacRms)
  range('loadFactor', loadFactor, 0.1, 5)
  range('targetVout', targetVout, 1, 500)
  const loaded = {...llc, rLoadOhm: llc.rLoadOhm / loadFactor}
  const before = regulator(llc, targetVout)
  const after = regulator(loaded, targetVout)
  const nominal = pfc.vBusTarget
  let fswKhz = before(nominal).command
  const initial = operatingPoint({...llc, vInDc: nominal, fswKhz})
  let delivered = initial.powerOut + initial.loss
  range('initial bus load', delivered, 100, 3000)
  const targetEnergy = busCapF * nominal ** 2 / 2
  let energy = targetEnergy
  let averageEnergy = energy
  let correction = 0
  let output = 0, llcLoss = 0
  const dt = 0.00025
  const waveforms = []
  // 40 ms line sag, 100 ms load step. Averaged current loop (3 ms),
  // filtered bus feedback (8 ms), frequency actuator (0.5 ms).
  for (let i = 0; i < 800; i++) {
    const timeMs = i / 4
    const vacRms = timeMs < 40 ? pfc.vacRms : sagVacRms
    if (timeMs === 40) delivered *= vacRms / pfc.vacRms
    const bus = Math.sqrt(2 * energy / busCapF)
    const stepped = timeMs >= 100
    const {required, command, saturated} = (stepped ? after : before)(bus, correction)
    fswKhz += (command - fswKhz) * dt / 0.0005
    const op = operatingPoint({...(stepped ? loaded : llc), vInDc: bus, fswKhz})
    // Integral trim on top of bus feed-forward, with anti-windup at the frequency limits.
    correction = saturated ? 0 : clamp(correction + (1 - op.vOut / targetVout) * dt / 0.001, -0.1, 0.1)
    const demand = op.powerOut + op.loss
    const commandW = clamp(demand + (targetEnergy - averageEnergy) / 0.014, 0, 3000)
    delivered += (commandW - delivered) * dt / 0.003
    const pulsating = delivered * (1 - Math.cos(2 * tau * pfc.freqLine * (i + 0.5) * dt))
    energy += (pulsating - demand) * dt
    if (energy <= 0) throw new RangeError('Bus energy depleted')
    averageEnergy += (energy - averageEnergy) * dt / 0.008
    waveforms.push({timeMs, vacRms, bus, fswKhz, gain: op.gain, requiredGain: required,
      saturated, vOut: op.vOut, powerOut: op.powerOut, delivered})
    if (i >= 600) {
      output += op.powerOut / 200
      llcLoss += op.loss / 200
    }
  }
  // Final 50 ms spans an integer number of double-line-frequency cycles.
  const stage = simulatePfc({...pfc, vacRms: sagVacRms, powerOut: output + llcLoss})
  const losses = {pfcConduction: stage.conductionLoss, pfcSwitching: stage.switchingLoss, llc: llcLoss}
  const tail = waveforms.slice(-200)
  const meanVout = tail.reduce((sum,x)=>sum+x.vOut,0)/tail.length
  const busError = Math.abs(tail.reduce((sum,x)=>sum+x.bus,0)/tail.length-pfc.vBusTarget)
  const outputError = Math.max(...tail.map(x=>Math.abs(x.vOut-input.targetVout)))
  return {waveforms, sampleMs:dt*1000, durationMs:waveforms.length*dt*1000,
    busError, outputError, meanVout, powerOut: output, powerIn: stage.powerIn, losses,
    efficiency: 100 * output / stage.powerIn, pfcEfficiency: stage.efficiency,
    llcEfficiency: 100 * output / (output + llcLoss)}
}
