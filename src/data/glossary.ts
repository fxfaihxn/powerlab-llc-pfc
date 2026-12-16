export const categories = ['通用电学符号','MOSFET 与开关','PFC 功率因数校正','LLC 谐振变换器'] as const
export type Category = typeof categories[number]

function group(category:Category){
  return <K extends string>(id:K,name:string,english:string,plain:string,role:string,tip:string,math?:string)=>
    ({id,name,english,plain,role,tip,math,category})
}
const [basic,mos,pfc,llc]=categories.map(group)

export const glossary=[
  basic('V','电压','Voltage','电压是两点之间推动电荷移动的势差。','每库仑电荷跨过 1 V，能量变化 1 J。','读波形先找参考点，栅极对地和栅极对源极可能差很多。'),
  basic('I','电流','Current','每秒通过一个截面的电荷越多，电流越大。','箭头给出约定的正方向，读数为负表示实际电流反向。','1 A 等于每秒通过 1 库仑电荷。'),
  basic('Pout','输出功率','Output Power','负载每秒从电源拿走多少能量。','稳态直流电阻负载的功率等于输出电压的平方除以电阻。','12 V 接 0.1728 Ω 得到约 833 W，输入端还要负担损耗。'),
  basic('RMS','有效值','Root Mean Square','让同一电阻发出同样热量的直流等效值。','把瞬时值平方、取平均再开方，可用于估算导通损耗。','220 V 正弦交流的峰值约为 311 V。'),
  basic('η','转换效率','Conversion Efficiency','输入能量里有多少最终送到了负载。','稳态下用输出有功功率除以输入有功功率，其余部分转化为损耗。','两级各 95% 时，总效率约 90.25%。'),
  mos('Id','漏极电流','Drain Current','流过 MOS 管漏极与源极的工作电流，通常以漏极流向源极为正。','导通时电流越大，沟道发热越快。电阻不变时，电流翻倍，瞬时导通损耗变为四倍。','估算平均损耗要用整个周期内沟道电流的有效值。PFC 波形中的 ID 指整流支路电流。','P_{cond}=I_{d,rms}^2 R_{ds(on)}'),
  mos('Vds','漏源电压','Drain–Source Voltage','漏极电位减去源极电位，就是开关两端的电压。','关断时器件承受电压，导通后沟道压降通常很小。','看开通瞬间的 Vds，再对照 Id，判断电压和电流是否重叠。'),
  mos('Vgs','栅源驱动电压','Gate–Source Voltage','驱动器用它控制 MOS 管的开与关。','栅电荷改变沟道的导电能力，高侧开关的源极也在变化。','本实验用 12 V 驱动。阈值电压仅表示刚开始导通。'),
  mos('Rds(on)','导通电阻','Drain–Source On-Resistance','MOS 管打开后仍会像一只小电阻那样发热。','在指定驱动电压和温度下，它决定导通压降和电阻损耗。','比较数据手册时要统一结温和 Vgs，留意升温后的阻值。'),
  mos('Coss','输出寄生电容','Output Capacitance','开关两端自带一个需要反复充放电的小电容。','死区内，谐振电流要搬走相应的电荷，桥臂中点电压才能翻转。','模型取每管 150 pF，实际电容随 Vds 变化，可查 Qoss 曲线。'),
  mos('体二极管','体二极管','Body Diode','MOS 管内部天然带有一条单向电流通路。','N 沟道器件关断后，反向电流可以从源极经它流向漏极。','死区过长会延长续流，增加压降损耗。'),
  mos('死区时间','死区时间','Dead Time','同一桥臂的上下管换班时，双方都关断一小段时间。','它给器件关断和寄生电容换流留出时间，避免上下管同时导通。','LLC 模型设为 150 ns，电流太小时仍可能来不及换流。'),
  mos('硬开关','硬开关 vs 软开关','Hard vs Soft Switching','切换时电压和电流同时很大，就容易发热。','软开关借助储能元件，让电压或电流在切换前先靠近零。','放大开关边沿，比较 Vgs 上升与 Vds 下降的先后。'),
  pfc('PFC','功率因数校正','Power Factor Correction','让电源从电网取电时，电流尽量跟着电压走。','主动调节电感电流可减少峰值附近的集中取电，改善波形。','比较相同输出功率下的输入电流有效值和波形。'),
  pfc('Vbulk','母线大电容电压','DC Bulk Capacitor Voltage','它表示前后两级之间的储能电容充到了多少伏。','前级送来的功率大于后级需求时，电容储能增加，电压上升。','本实验目标为 380–420 V，放大纵轴能看清小纹波。'),
  pfc('PF','功率因数','Power Factor','电网承担的视在功率里，有多少变成了有功功率。','输入有功功率除以电压和电流有效值的乘积，受相位和失真影响。','PF 接近 1 仍可能有明显转换损耗，效率需要另算。'),
  pfc('THD','总谐波失真','Total Harmonic Distortion','电流波形里混入了多少基波之外的整数倍频率成分。','将各次谐波有效值平方求和再开方，除以基波有效值。','基波很小时比值容易变大，比较时要看负载。'),
  pfc('CCM','连续导通模式','Continuous Conduction Mode','一个开关周期内，电感电流一直没有降到零。','电感在下一次储能前仍有电流，通常能减小相对纹波。','轻载时注意 IL 谷值，选中 CCM 也可能出现断续。'),
  pfc('CrM','临界导通模式','Critical Conduction Mode','电感电流刚好回到零，下个周期就开始。','开关频率随输入瞬时电压和负载调整，工作在连续和断续的分界。','也写作 CrCM。比较同样平均电流时的峰值。'),
  pfc('DCM','断续导通模式','Discontinuous Conduction Mode','电感电流降为零后还会停一会儿。','储能和放能之间多出零电流区间，增益会受负载影响。','找一段平坦的零电流线，只有一个触零点更接近 CrM。'),
  pfc('Boost','Boost 升压','Boost Converter','先让电感存能，再让它与输入一起给高压端送电。','开关导通时电流上升，关断时电感经整流通路向母线放能。','稳压目标需高于输入峰值，265 V 交流峰值约 375 V。'),
  pfc('图腾柱','图腾柱无桥 PFC','Totem-Pole PFC','用两个开关桥臂完成整流和升压。','快桥臂调节电感电流，慢桥臂按交流极性切换回路，减少桥式整流压降。','切换正负半周，观察快桥臂中负责储能的管子如何互换。'),
  llc('LLC','LLC 谐振腔 (Lr/Cr/Lm)','LLC Resonant Tank','两只电感和一只电容配合，让能量按节奏交换。','Lr 与 Cr 串联谐振，励磁电感 Lm 并在理想变压器原边，调频会改变增益。','半桥和全桥的驱动幅度不同，比较输出时要固定匝比。'),
  llc('Lm','励磁电感','Magnetizing Inductance','它描述给变压器磁芯建立磁场有多容易。','相同电压和时间内，Lm 越小，励磁电流变化越快。','减小 Lm 有助于轻载换流，也会增加环流。'),
  llc('fr / fm','谐振频率','Series and Lower Resonant Frequencies','谐振腔有两个常用的频率参照点。','fr 由 Lr 和 Cr 决定，次级近似开路时 Lm 也参与，得到较低的 fm。','默认参数下 fr 约 100 kHz，fm 约 40.8 kHz。','f_r=1/(2\\pi\\sqrt{L_rC_r}),\\quad f_m=f_r/\\sqrt{1+k}'),
  llc('fn','归一化频率','Normalized Frequency','用开关频率除以串联谐振频率。','把不同元件参数的增益曲线放到同一横轴上比较。','fn 为 1 时，理想基波模型的谐振腔增益为 1。'),
  llc('ZVS','零电压开关','Zero Voltage Switching','先把开关两端的电压降到接近零，再开通。','死区内方向合适的电流给桥臂电容换流，减少开通时的能量损失。','电流滞后还不够，死区内搬运的电荷也要足够。'),
  llc('ZCS','零电流开关','Zero Current Switching','等电流接近零时再切换。','可以减小关断时电压与电流的交叠，也有助于减轻整流器反向恢复。','检查具体器件切换那一刻的电流，不能只看工作频率。'),
  llc('感性区','感性区 vs 容性区','Inductive vs Capacitive Region','看电流是落后于电压，还是跑到了前面。','输入阻抗呈感性时基波电流滞后，有利于原边换流。容性时电流超前。','分界随品质因数和电感比移动，低于 fr 也可能处在感性区。'),
  llc('Im','励磁电流','Magnetizing Current','原边电流中有一部分用于建立磁场。','从谐振电流 Ir 中扣掉 Im，才得到流入理想变压器原边的电流。','轻载时输出电流很小，励磁电流仍可能很明显。'),
  llc('Q','品质因数','Quality Factor','这里用它表示负载对谐振腔的影响。','用特征阻抗除以折算到原边的交流等效负载电阻，决定增益曲线的形状。','本模型负载电阻越大，Q 越小。'),
  llc('k','电感比','Inductance Ratio','励磁电感是谐振电感的多少倍。','改变 k 会移动低频谐振点，影响增益范围与励磁电流。','默认 Lm 为 200 μH，Lr 为 40 μH，因此 k 等于 5。'),
  llc('FHA','基波等效分析','First Harmonic Approximation','把方波中最主要的正弦分量拿出来算增益。','将整流器和负载折算为交流电阻，利用阻抗关系估计稳态工作点。','远离谐振点或极轻载时，高次谐波和寄生参数会降低估算精度。'),
]
export type TermId = typeof glossary[number]['id']
export function searchTerms(keyword:string,category?:Category){
  const query=keyword.trim().toLowerCase()
  const exact=glossary.find(t=>t.id.toLowerCase()===query)
  if(exact)return !category||category===exact.category?[exact]:[]
  return glossary.filter(t=>(!category||t.category===category)&&
    [t.id,t.name,t.english,t.plain,t.role,t.tip].some(field=>field.toLowerCase().includes(query)))
}
