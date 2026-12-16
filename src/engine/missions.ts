import { defaultCascade, simulateCascade, type CascadeInput } from './cascade'
import { simulatePfc } from './pfc'
import { operatingPoint } from './llc'
import { clamp } from './math'

export type Lab = 'pfc' | 'llc' | 'cascade'
export type LabState = CascadeInput

export interface Mission {
  id: string
  module: Lab
  title: string
  beginner: string
  advanced: string
  preset: LabState
  evaluate: (state: LabState) => {passed: boolean, progress: number, diagnosticHint: string}
}

function result(passed: boolean, progress: number, hint: string) {
  return { passed, progress: passed ? 100 : clamp(Math.floor(progress), 0, 99),
    diagnosticHint: passed ? '目标已达成' : hint }
}

const {pfc, llc} = defaultCascade
export const missions: readonly Mission[] = [
  {
    id: 'harmonics', module: 'pfc', title: '消除尖峰电流',
    beginner: '切换整流方式，让电流跟随电压变化。',
    advanced: '将 PF 提高到 0.99 以上，同时让电流 THD 低于 5%。',
    preset: {...defaultCascade, pfc: {...pfc, mode: 'rectifier'}},
    evaluate({pfc}) {
      const {pf, thd} = simulatePfc(pfc)
      return result(pf > 0.99 && thd < 5, 100 * Math.min(pf / 0.99, 5 / thd),
        '试试 Boost CCM，观察电流尖峰和 THD。')
    },
  },
  {
    id: 'bridgeless', module: 'pfc', title: '省下整流桥损耗',
    beginner: '试着减少整流过程中白白消耗的电能，让效率提升至少 1.2 个百分点。',
    advanced: '与同工况 CCM 相比，效率至少提升 1.2 个百分点。',
    preset: {...defaultCascade, pfc: {...pfc}},
    evaluate({pfc}) {
      const delta = simulatePfc(pfc).efficiency - simulatePfc({...pfc, mode:'boost-ccm'}).efficiency
      return result(pfc.mode === 'totem-pole' && delta >= 1.2, delta / 1.2 * 100,
        '选择图腾柱。适当降低输入电压，观察桥损占比。')
    },
  },
  {
    id: 'zvs', module: 'llc', title: '找到 ZVS 甜蜜点',
    beginner: '调整参数让绿色 ZVS 亮起，同时把电压增益稳在 0.95–1.05（效率 ≥ 96%）。',
    advanced: '实现 ZVS，保持增益在 0.95 至 1.05 之间，效率至少 96%。',
    preset: {...defaultCascade, llc: {...llc, fswKhz: 50}},
    evaluate({llc}) {
      const {zvs, gain, efficiency} = operatingPoint(llc)
      const near = gain >= 0.95 && gain <= 1.05
      const efficient = efficiency >= 96
      const score = (zvs ? 40 : 0) + (near ? 35 : 0) + (efficient ? 25 : 0)
      return result(zvs && near && efficient, zvs ? score : Math.min(30, score),
        !zvs ? '提高频率至谐振点附近，先点亮 ZVS。' :
          !near ? '将增益调至 0.95–1.05。' : '调节负载，让效率达到 96%。')
    },
  },
  {
    id: 'drift', module: 'llc', title: '排查轻载频率上飘',
    beginner: '保持轻载，让电压增益回到 1 附近。',
    advanced: '在 Q < 0.15 的轻载下，退出上飘区并将增益恢复至 1 ± 3%。',
    preset: {...defaultCascade, llc: {...llc, fswKhz: 210, rLoadOhm: 2}},
    evaluate({llc}) {
      const {q, region, gain} = operatingPoint(llc)
      const error = Math.abs(gain - 1)
      return result(q < 0.15 && region === 'zvs-inductive' && error <= 0.03,
        100 - error * 600, '保持较高的负载电阻，将频率下调至谐振点附近。')
    },
  },
  {
    id: 'ride-through', module: 'cascade', title: '输入跌落稳压',
    beginner: '输入电压跌落后，让母线回到 400 V，输出保持 12 V。',
    advanced: '母线目标设为 400 V，输出目标为 12 V。输入跌至 110 V 或以下时，末段母线均值误差小于 2 V，输出瞬时误差小于 0.25 V。',
    preset: {...defaultCascade, pfc: {...pfc, vBusTarget: 380}},
    evaluate(state) {
      if (state.pfc.mode === 'rectifier') return result(false, 0, '启用有源 PFC。')
      const {busError:error,outputError:peak} = simulateCascade(state)
      const sag = state.sagVacRms <= 110 && state.sagVacRms < state.pfc.vacRms
      const targetGap = Math.abs(state.pfc.vBusTarget-400) + Math.abs(state.targetVout-defaultCascade.targetVout)
      return result(sag && targetGap === 0 && error < 2 && peak < 0.25,
        100 - (targetGap + error) * 4 - peak * 10,
        sag ? '调节 PFC 母线目标值至 400 V，查看稳态输出。' : '把跌落后的输入电压调至 110 V 或更低。')
    },
  },
]
