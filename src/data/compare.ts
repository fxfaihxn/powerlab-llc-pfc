import type {Module} from '../components/LayoutShell'
import type {PfcMode} from '../engine/pfc'
import type {InterleavedPfcInput} from '../engine/interleavedPfc'
export const categories=['AC-DC 前级','隔离 DC-DC','电源通讯']
export const headers=[
  ['功率段','开关管数','效率 / PF','纹波特点','核心优势','典型场景','一句话选型'],
  ['功率段','MOS 耐压应力','能量方向','开关方式','变压器利用率','核心优势','典型场景'],
  ['信号线','通信距离','抗干扰','速率','仲裁 / 应答','典型场景']
]
type Target={lab:'pfc',mode:PfcMode}|{lab:'interleaved',mode:InterleavedPfcInput['mode']}|
  {lab:Exclude<Module,'compare'|'glossary'|'pfc'|'interleaved'>}
export type Option=Target & {name:string,group:number,values:string[],principle:string}
const ac=(name:string,target:Target,principle:string,...values:[string,string,string,string,string,string,string]):Option=>({name,...target,principle,values,group:0})
const dc=(name:string,lab:'flyback'|'forward'|'llc'|'dab',principle:string,...values:[string,string,string,string,string,string,string]):Option=>({name,lab,principle,values,group:1})
export const options:Option[]=[
  ac('无 PFC',{lab:'pfc',mode:'rectifier'},'二极管桥直接充电','小功率','0','桥损耗 / PF 低','窄脉冲输入','器件最少','小型辅助源','成本优先，先核对谐波要求'),
  ac('Boost PFC · CCM',{lab:'pfc',mode:'boost-ccm'},'整流桥后连续升压','百瓦至 kW','1','桥损耗 / PF 高','电流连续，纹波较小','定频易滤波','工控电源','重载优先，控制成熟'),
  ac('Boost PFC · CrM',{lab:'pfc',mode:'boost-crm'},'电感过零时开通','几十至数百瓦','1','恢复损耗低 / PF 高','变频，峰值较大','过零开通','照明驱动','中小功率可简化换流'),
  ac('单相图腾柱',{lab:'pfc',mode:'totem-pole'},'快慢桥臂无桥整流','百瓦至 kW','4','导通损耗低 / PF 高','单路开关纹波','省去整流桥','高密度电源','优先降低导通损耗'),
  ...(['ccm','crm','tcm'] as const).map((mode,i)=>ac('多相图腾柱 · '+['CCM','CrM','TCM'][i],{lab:'interleaved',mode},
    ['多路连续电流交错','多路临界电流交错','交错并引入负电流'][i],'kW 级','6 / 8（2 / 3 相）',['分摊导通损耗','低恢复损耗','低开通损耗'][i]+' / PF 高',
    ['定频交错抵消','变频交错抵消','负谷值，交错抵消'][i],['分流散热','过零换流','利于 ZVS'][i],['服务器电源','高频电源','高密度充电机'][i],
    ['高功率兼顾滤波','降低反向恢复损耗','用环流换软开关'][i])),
  ac('三相维也纳',{lab:'vienna'},'三电平中点钳位','数至数十 kW','6（背靠背）','低电压应力 / PF 高','三相分担，中点有波动','单管承受半母线','直流充电桩','三相单向大功率'),
  dc('反激 Flyback','flyback','先储能，再传能','几瓦至百瓦','Vin + 反射电压 + 尖峰','单向','通常硬开关','气隙储能，分时传递','单管、器件少','适配器、辅助源'),
  dc('双管正激','forward','开通直传，关断复位','百瓦级','每管约 Vin','单向','通常硬开关','单向励磁，需复位','双管钳位、磁能回收','工业电源'),
  dc('LLC 谐振','llc','谐振腔变频调压','百瓦至数 kW','原边约 Vin','单向','感性区可实现 ZVS','双向励磁，利用率高','谐振降低开关损耗','服务器电源、电视'),
  dc('双有源桥 DAB','dab','双桥移相调功','kW 至数十 kW','各桥约为本侧母线电压','双向','匹配时易实现 ZVS','双向励磁，环流占容量','移相控制双向功率','储能、双向充电'),
  {lab:'can',group:2,name:'CAN 总线',principle:'差分广播',values:['CAN_H / CAN_L','1 Mb/s 约 40 m','差分，抗共模干扰','经典 CAN ≤ 1 Mb/s','逐位仲裁，帧级 ACK','电池管理、充电桩']},
  {lab:'i2c',group:2,name:'I2C / PMBus',principle:'时钟同步寻址',values:['SCL / SDA','板级，受总线电容限制','单端，依赖上拉','常用 100 / 400 kb/s','线与仲裁，逐字节 ACK','板上遥测、电源配置']}
]
export const popular=[['反激 vs 双管正激','flyback','forward'],['Boost PFC vs 图腾柱','boost-ccm','totem-pole'],['LLC vs DAB','llc','dab'],['CAN vs I2C','can','i2c']]
export const keyOf=(o:Option)=>'mode' in o?o.mode:o.lab
export const findOption=(id:string)=>options.find(o=>keyOf(o)===id)!
export function differences(a:Option,b:Option){
  const group=a.group
  const rows=[['工作机制',a.principle,b.principle]]
  if(group===b.group){
    const priority=[[1,3,4,2,0,6,5],[2,1,3,4,5,0,6],[1,4,2,3,0,5]][group]
    for(const i of priority)if(a.values[i]!==b.values[i])rows.push([headers[group][i],a.values[i],b.values[i]])
  }else for(const title of ['类别','典型场景'])rows.push([title,...[a,b].map(o=>title==='类别'?categories[o.group]:o.values[headers[o.group].indexOf(title)])])
  return rows.slice(0,3)
}
