import type {InterleavedPfcInput,getInterleavedPhaseState,simulateInterleavedPfc} from '../engine/interleavedPfc'
import {deadTimeUs,type simulateLlc} from '../engine/llc'
import type {PfcMode,simulatePfc} from '../engine/pfc'
import type {simulateFlyback} from '../engine/flyback'
import type {simulateForward} from '../engine/forward'
import type {simulateDab} from '../engine/dab'
import {viennaModes,type getViennaPhaseState} from '../engine/vienna'

type Item={name:string,t:number,id?:string,select?:()=>void}
export type ModeGuide={items:Item[],current:number,label?:string,devices:string,path:string,why:string}
type Circuit={amps:Record<string,number>,gates:boolean[]}
export function switches(names:string[],gates:boolean[]){
  return names.map((name,i)=>name+(gates[i]?' ON':' OFF')).join(' · ')
}
function sequence(rows:[string,number,string,string,string][],current:number):ModeGuide{
  const [,,devices,path,why]=rows[current]
  return {items:rows.map(([name,t])=>({name,t})),current,devices,path,why}
}

export function viennaGuide(s:ReturnType<typeof getViennaPhaseState>):ModeGuide{
  const {legs,sector}=s
  const t=(sector-.5)/6
  const names=['三相全储能','强送正母线','强送负母线','中点平衡微调']
  const items=viennaModes.map((id,i)=>({id,name:names[i],t}))
  const taps=legs.filter(l=>l.on)
  const plus=legs.some(l=>l.upper),minus=legs.some(l=>l.lower)
  const current=taps.length===3?0:plus&&minus?taps.length?3:-1:
    legs.every(l=>l.on===(l.i<0))?1:legs.every(l=>l.on===(l.i>0))?2:-1
  const devices=legs.map((l,k)=>{
    const a='abc'[k]
    return 'S'+a+(l.on?' ON':' OFF')+'  ·  D'+a+'+ '+(l.upper?'导通':'截止')+'  ·  D'+a+'− '+(l.lower?'导通':'截止')
  }).join('\n')
  const path=legs.map((l,k)=>{
    const a='abc'[k],line=a.toUpperCase()+' 相',coil='L'+a
    if(Math.abs(l.i)<1e-8)return line+' 过零'
    return l.i>0?line+' → '+coil+' → '+(l.on?'S'+a+' → N':'D'+a+'+ → 正母线'):
      (l.on?'N → S'+a:'负母线 → D'+a+'−')+' → '+coil+' → '+line
  }).join('\n')
  const neutral=taps.reduce((sum,l)=>sum+l.i,0)
  const why=[
    '三相都接到 N，电感同时储能。六只母线二极管全部截止，负载暂由两只母线电容供电。',
    '正相电流经上二极管流入正母线，给 Cbus+ 补电。电流经 N 和负相返回电源。',
    '正相电流从 N 流入 Cbus−，再经负母线和下二极管返回负相，给下半母线补电。',
    '两相分别接正、负母线，另一相'+(neutral>0?'向 N 注入':'从 N 抽出')+Math.abs(neutral).toFixed(1)+' A。'+
      (neutral>0?'中点上移，上电容电压减小。':'中点下移，下电容电压减小。')+'控制器按偏差方向选择作用时间。'
  ][current]??'按瞬时相电流在母线与中点之间分配能量，调节电感电流，使输入电流跟随相电压。'
  return {items,current,devices,path,why,label:current<0?'PWM 混合导通':names[current]+[' (111)',' (+'+s.vBusPos.toFixed(0)+' V)',' ('+s.vBusNeg.toFixed(0)+' V)',''][current]}
}

export function llcGuide(op:ReturnType<typeof simulateLlc>,freq:number,full:boolean,t:number,{amps,gates}:Circuit):ModeGuide{
  const dead=deadTimeUs*freq/1000
  const names=full?['Q1','Q2','Q3','Q4']:['Q1','Q2']
  const body=names.filter((_,k)=>amps['body'+(k+1)])
  const rect=amps.d1?'D1':amps.d2?'D2':''
  const current=gates[0]?0:gates[1]?2:t%1<.5?3:1
  const off=current%2===1
  const next=current===1?'Q2':'Q1'
  const route=off?body.length?body.join('、')+' 体二极管':'Coss 换流':names.filter((_,i)=>gates[i]).join('、')
  const items=[{name:'Q1 正向传能',t:.25},{name:'死区 1 · Q2 '+(op.zvs?'ZVS':'换流'),t:.5+dead*.9999},
    {name:'Q2 反向传能',t:.75},{name:'死区 2 · Q1 '+(op.zvs?'ZVS':'换流'),t:dead*.9999}]
  const devices=switches(names,gates)+'\n'+(off?route+' · ':'')+(rect?rect+' 导通':'副边截止')
  const path=route+' ↔ Lr、Cr 与变压器原边\n副边 → '+(rect||'无整流电流')+' → 输出电容与负载'
  const why=op.phaseDeg<=0?'容性失谐时电流超前，换流方向不利。开通时电压和电流可能交叠，造成硬开关损耗。':
    off?op.zvs?'谐振电流先给 Coss 充放电，再由体二极管钳位，让 '+next+' 在漏源电压接近零时开通。':
      '死区内电荷不足，Coss 来不及完成换流，下一管带压开通，损耗增大。':
    (current===0?'桥臂施加正向电压。':'桥臂电压翻转，磁通反向变化。')+'谐振腔把能量送到副边，整流后负载电流方向保持不变。'
  return {items,current,devices,path,why}
}

export function pfcGuide(mode:PfcMode,op:ReturnType<typeof simulatePfc>,half:1|-1,setHalf:(h:1|-1)=>void,{amps:a,gates}:Circuit):ModeGuide{
  const pos=half===1
  const [input,back]=pos?['D1','D4']:['D2','D3']
  const bridge=input+'、'+back+' 导通'
  if(mode==='rectifier'){
    const w=op.waveforms
    let peak=pos?0:Math.floor(w.length/2)
    w.forEach((v,i)=>{if(v.acHalfCycle===half&&Math.abs(v.iIn)>Math.abs(w[peak].iIn))peak=i})
    return sequence([
      ['波峰冲击充电',(peak+.5)/(w.length-1),bridge,'交流源 → '+input+' → Cbus 与负载 → '+back+' → 交流源','交流电压超过电容电压时，整流桥在短时间内补足电荷，形成尖峰电流。'],
      ['整流桥截止',pos?0:.5,'D1～D4 全部截止','Cbus → 负载 → Cbus','输入低于母线电压，整流桥阻止倒灌，电容放电维持输出。']
    ],a.out?0:1)
  }
  const {duty,fraction,fswKhz}=op.ref,end=duty*fraction
  if(mode==='totem-pole'){
    const blank=Math.min(80e-6*fswKhz,(1-end)/2)
    const items=([1,-1] as const).flatMap(h=>['主开关储能','死区续流','同步释能'].map((name,i)=>({
      name:(h===1?'正半周':'负半周')+' · '+name,t:[end/2,end+blank/2,(end+blank+Math.min(fraction,1-blank))/2][i],select:()=>setHalf(h)
    })))
    const body=a.body1||a.body2
    const index=a.sw?0:body?1:2
    const fast=index===0?(pos?'QL':'QH'):(pos?'QH':'QL')+(body?' 体二极管':'')
    const path=pos?'交流源 → L → '+fast+(index?' → 母线':'')+' → SL2 → 交流源':
      '交流源 → SL1 → '+(index?'母线 → ':'')+fast+' → L → 交流源'
    const devices=switches(['QH','QL','SL1','SL2'],gates)+(body?'\n'+fast+' 导通':'')
    if(!a.line)return {items,current:-1,label:'电流过零',devices,path:'Cbus → 负载',why:'电感电流回到零，母线电容接替供电。'}
    return {items,current:(pos?0:3)+index,devices,path,why:[
      '主开关把电感接到交流源，电流上升，为下一步升压储能。',
      '两颗快管先同时关断，避免直通。电感电流不能突停，先借同步管的体二极管送往母线。',
      '同步管接替体二极管，降低压降。电感和交流源一起给母线补电。'][index]}
  }
  const crm=mode==='boost-crm'
  const items=[{name:'Q1 储能',t:end/2},{name:'D5 升压释能',t:(end+fraction)/2}]
  if(crm||fraction<1)items.push({name:crm?'CrM 过零换流':'断续区',t:crm?0:(fraction+1)/2})
  const current=!a.ind?2:gates[0]?0:1
  const devices='Q1 '+(gates[0]?'ON':'OFF')+' · D5 '+(a.out?'导通':'截止')+' · '+(a.ind?bridge:'整流桥无电流')
  const path=a.ind?'交流源 → '+input+' → L → '+(a.out?'D5 → 母线':'Q1')+' → '+back+' → 交流源':'电感电流为零，Cbus → 负载'
  return {items,current,devices,path,why:['Q1 把电感接到整流输出，电流爬升。D5 隔开母线，防止电容倒灌。',
    'Q1 关断，电感抬高开关节点电压，推开 D5，和输入一起给高压母线补电。',
    crm?'电流刚到零，Q1 就开始下一周期，减少二极管反向恢复损耗。':'电感已放空，电容继续供电，等待下一周期。'][current]}
}

export function flybackGuide(op:ReturnType<typeof simulateFlyback>,t:number){
  const {duty,clampTime,end}=op
  const rows:Parameters<typeof sequence>[0]=[
    ['原边储能',duty/2,'Q1 ON · Dc、D1 截止','Vin → 原边绕组 → Q1 → Vin','原边电流上升，把能量存进磁场。副边反偏，Co 暂时供电。']]
  if(clampTime)rows.push(['RCD 吸收尖峰',duty+clampTime/3,'Q1 OFF · Dc 导通 · D1 截止','漏感 → Dc → 钳位电容 → 原边','漏感电流给钳位电容充电，限制 Q1 漏极尖峰，电阻随后耗散这部分能量。'])
  rows.push(['D1 副边释能',(duty+clampTime+end)/2,'Q1 OFF · Dc 截止 · D1 导通','副边绕组 → D1 → Co 与负载 → 副边','绕组极性翻转，D1 接通，储存的磁能变成输出电流。'])
  if(end<1)rows.push(['DCM 自由振铃',(1+end)/2,'Q1 OFF · Dc、D1 截止','Co → 负载 → Co，原边寄生电容与励磁电感振荡','磁能已放完，漏极电压自由振铃。在谷底开通可降低开关损耗。'])
  const s=op.at(t)
  return sequence(rows,s.q1On?0:s.rcdOn?1:s.d1On?1+Number(!!clampTime):rows.length-1)
}

export function forwardGuide(op:ReturnType<typeof simulateForward>,t:number){
  const s=op.at(t)
  return sequence([
    ['同步传能',op.duty/2,'Q1、Q2 ON · D3 导通 · D1、D2、D4 截止','Vin → Q1 → 原边 → Q2 → Vin\n副边 → D3 → Lo → 负载 → 副边','两管同步开通，变压器直接传能。输出电感平滑电流，并为关断期间储能。'],
    ['磁复位与续流',1.5*op.duty,'Q1、Q2 OFF · D1、D2、D4 导通 · D3 截止','原边 → D2 → 输入母线 → D1 → 原边\nLo → 负载 → D4 → Lo','反向电压让磁通复位，励磁能量回到母线，理想情况下无损。D4 接续负载电流。'],
    ['复位完成死区',(1+op.resetEnd)/2,'Q1、Q2 OFF · D1～D3 截止 · D4 导通','Lo → 负载 → D4 → Lo','励磁电流已归零，留出复位余量避免磁芯饱和。Lo 继续通过 D4 供电。']
  ],s.q1On?0:s.d1On?1:2)
}

export function dabGuide(op:ReturnType<typeof simulateDab>,shift:number,t:number,dead:boolean,drive:boolean[],body:boolean[]):ModeGuide{
  const {gates,vAb,vCd,iLk}=op.at(t)
  const reverse=shift<0
  const start=Math.max(0,shift),end=.5+Math.min(0,shift)
  const direction=reverse?'反向回馈':shift?'正向传能':'零净功率'
  const items=[
    {name:shift?'内环流储能':'同相运行',t:shift<0?.5+.25*shift:.75*shift},
    {name:'移相'+direction,t:(start+end)/2},
    {name:'死区换流',t:.5,id:'dab-dead'},
    {name:'对称半周传能',t:.5+(start+end)/2}]
  if(!shift){
    items.splice(0,2,{name:'同相上半周',t:.25})
    items[2].name='同相下半周'
  }
  const current=dead?2:vAb*vCd<0?0:vAb>0?1:3
  const names=gates.map((_,i)=>'Q'+(i+1))
  const devices=switches(names.slice(0,4),drive.slice(0,4))+'\n'+switches(names.slice(4),drive.slice(4))+
    (body.some(Boolean)?'\n'+names.filter((_,k)=>body[k]).join('、')+' 体二极管导通':'')
  const path = (iLk>0?'原边桥 A → Lk → 变压器 → 原边桥 B':iLk<0?'原边桥 B → 变压器 → Lk → 原边桥 A':'Lk 电流为零')+
    (iLk?'\n副边 · '+(iLk>0?'绕组上端 → 桥臂 → 绕组下端':'绕组下端 → 桥臂 → 绕组上端'):'')+
    '\n周期净功率 · '+(reverse?'V2 → V1':shift?'V1 → V2':'无净传能')
  const why=[
    '两桥电压反相，电压差加在 Lk 上，电流快速变化，为后续'+direction+'建立电流。',
    '两桥电压同向，漏感电流传递能量。'+(reverse?'副边领先，把能量回馈到 V1。':'原边领先，把能量送到 V2。'),
    op.primaryZvs?'原边关断后，漏感电流给 Coss 换流，体二极管钳位后可实现 ZVS。':'此时原边电流极性或幅值不支持 ZVS，强行开通会增加损耗。',
    '两桥电压与电流同时反向，仍维持'+direction+'，并抵消前半周的磁通偏移。'
  ][current]
  return {items,current:shift?current:current-1,devices,path,why:!shift&&!dead?'两桥没有移相，平均功率为零。电压不匹配时仍可能有环流。':why}
}

type MultiMode=InterleavedPfcInput['mode']
type MultiOp=ReturnType<typeof simulateInterleavedPfc>
type MultiState=ReturnType<typeof getInterleavedPhaseState>

// Each 360°/N sector starts with a rising gate. The falling gate inside it
// occurs at D mod (1/N). Coincident edges have no finite overlap interval.
function continuousSteps(n:number,d:number,phase:number){
  const items:Item[]=[]
  const sector=Math.floor(phase*n)
  const local=phase-sector/n
  const edge=d-Math.floor(d*n)/n
  const coincident=Math.abs(d*n-Math.round(d*n))<1e-10
  if(n===2){
    const late=d>.5&&!coincident
    const overlap=coincident?'180° 完美对消换相点':late?'双相共储能':'双相共释能'
    for(let k=0;k<2;k++){
      // Above 50%, the overlap following the mixed interval extends into
      // the next sector. The last such interval wraps through 0°.
      const start=late?edge:0,end=late||coincident ? .5 : d
      items.push({name:`相${k+1}储 · 相${2-k}释`,t:k/2+(start+end)/2},
        {name:(k?'对称重叠':'双相重叠')+' · '+overlap,t:((k+1)/2+(d-.5)/2)%1})
    }
    const mixed=sector*2
    const current=coincident?local===0?(mixed+3)%4:mixed:
      local<edge?(late?(mixed+3)%4:mixed):(late?mixed:mixed+1)
    return {items,current}
  }

  const count=(on:number)=>on===3?'三相共储':on===0?'三相共释':on+'储'+(3-on)+'释'
  const rising=coincident?Math.round(n*d):Math.ceil(n*d)
  const secondStart=(k:number)=>coincident?(k+.5)/n:k/n+edge
  for(let k=0;k<n;k++){
    // Sample just after simultaneous edges to avoid floating point ties
    // in the simulator's local time subtraction at 120° and 240°.
    items.push({name:`L${k+1}开通 · ${count(rising)}`,t:k/n+(coincident?1e-12:0)},
      {name:`${k*120}°段 · ${count(coincident?rising:rising-1)}`,t:coincident?secondStart(k):(secondStart(k)+(k+1)/n)/2})
  }
  return {items,current:sector*2+Number(phase>=secondStart(sector))}
}

function valleySteps(mode:MultiMode,n:number,op:MultiOp,dead:number){
  const items:Item[]=[]
  const d=op.duty,reverse=op.iNeg/op.phaseRipple
  // In the 180° case sample the intersection of positive main-switch
  // current and positive synchronous current, even at extreme duty.
  const offset=n===2?(Math.max(d*reverse,d-.5)+Math.min(d,.5-(1-d)*reverse))/2:1/6
  for(let k=0;k<n;k++){
    const lead='相'+(k+1)
    const peers=[1,2,3].filter(i=>i!==k+1).join('/')
    const active=offset<d*reverse?'反向回零':'储'
    items.push({name:lead+(mode==='crm'?'过零 · ZCS':'负流 · ZVS'),
      t:mode==='crm'?k/n:(k===0?1:k/n)-dead/2},
      {name:n===2?lead+'储 · 相'+(2-k)+'释':lead+active+' · '+peers+'交错',t:k/n+offset})
  }
  return items
}

export function multiGuide(mode:MultiMode,op:MultiOp,phase:number,s:MultiState){
  const n=s.legs.length,t=phase===1?0:phase
  const half=s.sl1On?-1:1
  const line=s.sl1On?'负半周':'正半周'
  // The board illustrates at most 80 ns of dead time, entirely inside
  // the negative tail of the synchronous ramp. Share it with the guide.
  const deadFraction=mode==='tcm'?Math.min(80e-6*op.fswKhz,op.iNeg*(1-op.duty)/op.phaseRipple):0
  const legs=s.legs.map(({current,highOn,on},k)=>{
    const local=(t-k/n+1)%1
    const dead=current<0&&local>1-deadFraction
    const zero=mode==='crm'&&Math.abs(current)<1e-8
    const high=dead?s.sl1On:highOn
    const qh='QH'+(k+1),ql='QL'+(k+1)
    const state=dead?'负流 ZVS 死区':zero?'过零 ZCS':current<0?(on?'负流回零':'反向蓄流'):on?'储能':'向母线释能'
    return {id:'L'+(k+1),qh,ql,high,dead,zero,on,state,i:half*current,via:high?qh:ql}
  })
  const event=legs.findIndex(l=>l.dead||l.zero)
  const {items,current}=mode==='ccm'?continuousSteps(n,op.duty,t):{
    items:valleySteps(mode,n,op,deadFraction),
    current:event>=0?2*event:2*Math.floor(t*n)+1
  }

  const groups=new Map<string,string[]>()
  for(const {id,state} of legs){
    const ids=groups.get(state)??[]
    ids.push(id)
    groups.set(state,ids)
  }
  const summary=Array.from(groups,([state,ids])=>ids.length+' 相'+state+'（'+ids.join('、')+'）').join('，')
  const devices=[`开关周期 ${(360*t).toFixed(2)}° · 占空比 D = ${(100*op.duty).toFixed(2)}%`,
    line+' · 工频慢管 '+switches(['SL1','SL2'],[s.sl1On,s.sl2On]),
    (s.sl1On?'上管 QH 主开关，下管 QL 同步整流':'下管 QL 主开关，上管 QH 同步整流')+'（各桥臂）',
    ...legs.map(l=>l.id+' '+l.state+' · '+switches([l.qh,l.ql],[l.high&&!l.dead,!l.high&&!l.dead])+
      (l.dead?' · '+l.via+' 体二极管导通':''))].join('\n')
  const slowPath=['交流下端',s.sl1On?'SL1':'SL2',s.sl1On?'正母线':'负母线']
  const path=[line+' · '+(s.iIn>0?slowPath.reverse():slowPath).join(' → ')+'（净电流）',
    ...legs.map(l=>{
      const via=l.via+(l.dead?' 体二极管':'')
      const rail=l.high?'正母线':'负母线'
      if(l.zero)return l.id+' 电流过零，'+via+' 刚开通'
      const nodes=['交流上端',l.id,via,rail]
      return (l.i<0?nodes.reverse():nodes).join(' → ')+'（'+l.state+'）'
    })].join('\n')

  const rising=legs.filter(l=>l.on).length
  const slopes=rising===n?'电感电流同时上升，输入能量先存入磁场，负载暂由母线电容供电。':
    rising===0?'电感电流同时下降，正向电流汇入母线，超过负载需求的部分给电容充电。':
    `${rising} 路电流上升、${n-rising} 路下降，输入端只看到相加后剩下的变化。`
  const soft=mode==='ccm'?'CCM 谷值仍大于零，换管时电流不断，需注意硬开关损耗。':
    mode==='crm'?(event>=0?legs[event].id+' 的同步管电流刚好降到零，主开关此时接手（ZCS），避免强行截断电流，减轻反向恢复损耗。':
      '主开关接通时电感吸收能量，同步管接手后电感向母线送电。等电流自然归零再开通（ZCS），可减轻反向恢复。'):
    (event>=0?legs[event].id+' 的主开关和同步管都已关断。':'同步管延迟关断，让电感短暂反向蓄流。')+
      '死区内负电流给桥臂的输出电容 Coss 充放电，主开关体二极管把管压钳在零附近。此时开通（ZVS）可降低开通损耗，代价是额外的反向电流发热。'
  const ripple=op.totalRipple<1e-8?'此时各路上升和下降的斜率之和恰好为零，理想输入纹波完全对消。':
    `相比所有支路同步开关，输入纹波峰峰值从 ${(n*op.phaseRipple).toFixed(2)} A 降到 ${op.totalRipple.toFixed(2)} A。`
  const cap=n===2&&mode==='crm'?'以 D = 50% 为例，相比同步开关，轮流送电使母线电容的高频纹波电流峰峰值减半。':
    '母线分批收到能量，电容需要吞吐的高频纹波电流通常更小。'
  const why=summary+'。'+slopes+soft+'\n'+
    `各路错开 ${360/n}°，每个开关周期重复 ${n} 次相同的接力，合成纹波呈 ${n} 倍频。`+ripple+
    '高频小纹波更容易滤掉，EMI 滤波器可做小。'+cap+'这有助于减少并联电容，但仍要满足低频储能需求。\n'+
    `均流时每路平均承担总电流的 1/${n}。导通发热随电流的平方增长（I²R），分流可降低每组开关和电感绕组的温升。`
  const label=mode!=='ccm'&&event<0&&(
    n===2&&!(groups.has('储能')&&groups.has('向母线释能'))||
    n===3&&legs[Math.floor(t*n)].state!=='储能'
  )?summary:undefined
  return {items,current,devices,path,why,label,legs} satisfies ModeGuide & {legs:typeof legs}
}
