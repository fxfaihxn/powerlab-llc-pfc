import type {Lab,LabState} from '../engine/missions'
import {operatingPoint} from '../engine/llc'

export function explanation(lab:Lab,old:LabState,next:LabState){
  const {pfc:p,llc:l}=next
  const direction=(a:number,b:number)=>a>b?'升高':'降低'
  if(lab==='llc'){
    const op=operatingPoint(l)
    const prev=old.llc
    const reason=l.topology!==prev.topology?'切至'+(op.drive===1?'全桥，激励翻倍':'半桥，激励减半')
      :l.turnsRatioN!==prev.turnsRatioN?'匝比 n '+direction(l.turnsRatioN,prev.turnsRatioN)+'，折算负载随之变化'
      :l.rLoadOhm!==prev.rLoadOhm?'负载电阻'+direction(l.rLoadOhm,prev.rLoadOhm)+'，Q 值'+direction(prev.rLoadOhm,l.rLoadOhm)
      :l.vInDc!==prev.vInDc?'母线电压'+direction(l.vInDc,prev.vInDc)+'，输出随之变化'
      :l.lrUh!==prev.lrUh||l.crNf!==prev.crNf?'谐振点移至 '+op.fr.toFixed(1)+' kHz'
      :l.lmUh!==prev.lmUh?'励磁电感变化，换流电流随之改变'
      :'开关频率 '+l.fswKhz+' kHz'
    return reason+' → '+(op.phaseDeg<=0?'容性区电流超前，失去 ZVS！':op.zvs?'电流滞后，死区内足以将 Vds 拉到零。':'电流虽滞后，换流电荷仍不足，有硬开关风险。')
  }
  if(lab==='cascade'){
    if(next.loadFactor!==old.loadFactor)return '负载变化 → 取电功率改变，PFC 调整补能，LLC 调频稳压。'
    if(next.sagVacRms!==old.sagVacRms||p.vacRms!==old.pfc.vacRms)
      return '输入跌落 '+(p.vacRms-next.sagVacRms)+' V → 跌幅越大，越需要母线电容短时补能。'
  }
  const prev=old.pfc
  if(p.mode==='rectifier')return '无 PFC → 只有输入峰值附近能给电容补电，电流集中成尖峰。'
  if(p.mode!==prev.mode)return p.mode==='totem-pole'?'图腾柱绕过整流桥 → 减少二极管压降损耗。':
    p.mode==='boost-crm'?'CrM 等电感电流归零才再开通 → 频率随输入变化。':'Boost 主动储能 → 电流跟随输入电压，减小尖峰。'
  if(p.vacRms!==prev.vacRms)return '输入电压'+direction(p.vacRms,prev.vacRms)+' → 稳住 '+p.vBusTarget+' V 所需升压占空比'+direction(prev.vacRms,p.vacRms)+'。'
  if(p.powerOut!==prev.powerOut)return '输出功率'+direction(p.powerOut,prev.powerOut)+' → 输入电流随之'+direction(p.powerOut,prev.powerOut)+'，母线纹波也会改变。'
  if(p.freqLine!==prev.freqLine)return '工频改变 → 母线每秒经历 '+2*p.freqLine+' 次充放电。'
  if(p.inductanceUh!==prev.inductanceUh||p.fswKhz!==prev.fswKhz)
    return p.mode==='boost-crm'?'电感越大，电流爬升越慢 → CrM 自动降频。':'电感或频率越高 → 每周期电流变化越小，三角波更平缓。'
  return '母线目标 '+p.vBusTarget+' V → 目标越高，升压所需的储能时间占比越大。'
}
