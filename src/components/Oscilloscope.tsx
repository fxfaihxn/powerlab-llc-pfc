import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'; import { usePhase, useProbes } from './Microscope'
import type { simulateLlc } from '../engine/llc'; import { clip,line as segment,ceiling, nearest, palette, stepRange, trace, usePlot, useWheel } from './usePlot'
import {clamp} from '../engine/math'
type Sampler=(tInUnit:number)=>number
export interface Channel { label:string, unit:string, data:number[], caption?:string, stepped?:boolean, enabled?:boolean
  sampleAt?:Sampler, averageAt?:Sampler
  initialDiv?:number, center?:boolean, reference?:number }
interface ScopeProps { title:string, channels:Channel[], duration:number, unit:string, info:string, linked?:boolean, syncPhase?:boolean
  zones?:ReturnType<typeof simulateLlc>['overlapZone'], events?:[number,string][], highlight?:[number,number]
  threshold?:number, sampleStep?:number }
const left=72, right=7, bottom=19
const fmt=(n:number)=>String(+n.toPrecision(4)), channelNames:Record<string,string>={ IQ:'主开关管电流 IQ (Switch Current)',ID:'续流/整流支路电流 ID',IL:'电感电流 IL',
  Vin:'交流输入电压',Iin:'输入电流',Vbulk:'直流母线电压', 'IL+':'电感电流上包络','IL−':'电感电流下包络',Itotal:'各相电流之和', Ir:'谐振电流',Im:'励磁电流',Isec:'副边电流',Ipri:'原边电流',Ireset:'磁复位电流',
  ILout:'输出电感电流',ILk:'移相电感电流',Vab:'原边桥输出电压','Vcd′':'副边桥折算电压', Van:'A 相桥臂对中点电压','ΔN':'中点电位偏移','Vbus+':'正母线电压','Vbus−':'负母线电压', CAN_H:'CAN 高线电压',CAN_L:'CAN 低线电压',
  Vdiff:'差分电压 CAN_H − CAN_L',Bit:'总线逻辑位',SCL:'串行时钟线',SDA:'串行数据线' }
function channelName(label:string){
  const name=channelNames[label]??(label.startsWith('Vgs')?'栅源驱动电压':label.startsWith('Vds')?'漏源电压': label.startsWith('IL')?'分相电感电流':label.startsWith('V')?'相电压':'相电流')
  return name.includes(label)?name:name+' '+label }
const divText=(div:number,unit:string)=>unit==='V'&&div<1?fmt(div*1000)+'mV':fmt(div)+unit
const timeText=(t:number,u:string)=>u==='μs'&&t>=1000?fmt(t/1000)+'ms':u==='μs'&&t<1?fmt(t*1000)+'ns':u==='ms'&&t<1?fmt(t*1000)+'μs':fmt(t)+u
function stats(data:number[]){
  let min=Infinity,max=-Infinity,sum=0
  for(const v of data){min=Math.min(min,v);max=Math.max(max,v);sum+=v*v}
  return {min,max,rms:Math.sqrt(sum/data.length)} }
function measure(channel:Channel,i:number){ return {...channel,...stats(channel.data),id:'CH'+(i+1),color:palette[i]} }
type Signal=ReturnType<typeof measure>
type Scale={div:number,base:number,bipolar:boolean,zeroBulk?:boolean}
export function channelScale( {label,min,max,center,reference}:Pick<Signal,'label'|'min'|'max'|'center'|'reference'>, {auto=false,zeroBulk=false,highSide=false}={}
):Scale{
  const peak=Math.max(Math.abs(min),Math.abs(max))
  if(label==='Vbulk' && zeroBulk){ return {div:ceiling(Math.max(0.001,peak/5)),base:0,bipolar:false,zeroBulk:true} }
  if((label==='Vout'||label==='Vbus+'||label==='Vbus−') && reference!==undefined){
    const deviation=Math.max(Math.abs(max-reference),Math.abs(min-reference)); return {div:ceiling(Math.max(0.001,deviation/3)),base:reference,bipolar:true} }
  const bipolar=min<0 || label==='Vin' || label==='Iin' || (label==='IL'&&highSide)
  let base=0, div=ceiling(Math.max(0.001,peak/(bipolar?3.8:5)))
  if(reference!==undefined || (center && max>min && label!=='Vac' && (auto || label!=='Vbulk' || min>360))){
    div=ceiling(Math.max((max-min)/6,auto?0.001:label==='Vbulk'?10:peak/50)); base=reference??Math.round((max+min)/(2*div))*div }
  if(!auto && (label==='Vin'||label==='Vac'))div=100
  if(!auto && label==='Iin' && bipolar && peak<15)div=5
  return {div,base,bipolar:bipolar||base!==0} }
function setup(signals:Signal[],duration:number,unit:string,auto=false,zeroBulk=false){
  const scales:Record<string,Scale>={}, highSide=signals.some(s=>s.label==='Vgs(Qh)')
  for(const s of signals){ const scale=channelScale(s,{auto,zeroBulk,highSide}); if(!auto&&s.initialDiv!==undefined)scale.div=nearest(s.initialDiv); scales[s.label]=scale }
  const frame=signals.some(s=>s.label==='CAN_H'||s.label==='SCL'); return {scales,time:frame?ceiling(duration/10):nearest(duration/(unit==='μs'?5:10)),offset:0} }
type Settings=ReturnType<typeof setup>
const baseOf=(s:Signal,scale:Scale)=>scale.zeroBulk?0:s.reference??scale.base
function referenceLabel(s:Signal,scale:Scale){ const base=baseOf(s,scale); return scale.zeroBulk?' · 0V 直耦':base?' · 基准 '+fmt(base)+s.unit:'' }
const headerHeight=(stacked:boolean,n:number)=>stacked?17:16*(n>4?Math.ceil(n/2):n)
function read(signal:Signal,t:number,duration:number,sampleStep?:number){
  if(signal.sampleAt)return signal.sampleAt(t)
  const data=signal.data
  if(sampleStep && (t<0 || t>=duration))return
  const index=sampleStep?t/sampleStep:(t/duration-Math.floor(t/duration))*(data.length-1), a=Math.floor(index); if(signal.stepped)return data[a]
  return data[a]+((data[a+1]??data[a])-data[a])*(index-a) }
type Cursor={x:number,time:number,values:(number|undefined)[]}
function drawScope(c:CanvasRenderingContext2D,width:number,height:number,props:ScopeProps,tracks:Signal[],settings:Settings,stacked:boolean,focus:Signal,probe?:Cursor){
  const {duration,unit,zones,events,sampleStep}=props, {time,offset,scales}=settings, w=width-left-right,h=height-bottom,span=time*10; if(w<1||h<1||!tracks.length)return
  const x=(t:number)=>(t-offset)*w/span, start=sampleStep?0:Math.floor(offset/duration), end=sampleStep?0:Math.floor((offset+span)/duration), lane=h/(stacked?tracks.length:1)
  const compact=!stacked&&tracks.length>4, header=headerHeight(stacked,tracks.length), dense=end-start>w/3, plot=lane-header-4
  c.translate(left,0); c.font='11px "JetBrains Mono Variable", monospace'; c.textBaseline='middle'; c.lineWidth=1
  const bar=(color:string,x:number,y:number,w:number,h:number)=>{c.fillStyle=color;c.fillRect(x,y,w,h)}
  // Anchor tick labels to physical time while the trace is panned.
  const firstTick=Math.ceil(offset/time-1e-9), ms=unit==='μs'&&time>=1000
  for(let j=firstTick;j<=firstTick+10;j++){
    const px=x(j*time); if(px>w+0.01)break; bar('#2b4054',px,0,1,h)
    if(j%(w<280?5:2)===0){ c.fillStyle='#adc1d6'; c.textAlign=px<20?'left':px>w-26?'right':'center'; c.fillText(fmt(j*time/(ms?1000:1)),px,h+10) } }
  c.textAlign='right'; c.fillStyle='#adc1d6'; c.fillText(ms?'ms':unit,-5,h+10); c.save()
  clip(c,0,0,w,h)
  for(let k=start;!dense&&k<=end;k++){
    for(const zone of zones??[]){
      const x0=x(k*duration+zone.startUs), band=Math.max(3,(zone.endUs-zone.startUs)*w/span); bar(zone.zvs?'#00ff9d55':'#ff166588',x0,0,band,h)
      if(!zone.zvs){
        c.save(); clip(c,x0,0,band,h); c.strokeStyle='#ff93b6'; c.beginPath()
        for(let y=0;y<h+band;y+=6){segment(c,x0,y,x0+band,y-band)}
        c.stroke(); c.restore() } }
    for(const [t,label] of events??[]){
      const px=x(k*duration+t); bar('#ffc764',px,0,1,h); c.textAlign='left'
      c.fillText(label,px+3,header+7) } }
  c.restore(); const origins=new Set<number>()
  // A shared zero must leave room for both the negative Vin half-cycle and the DC bus.
  const sharedZero=!stacked && tracks.some(s=>scales[s.label].zeroBulk) && tracks.some(s=>s.label==='Vin')
  tracks.forEach((s,i)=>{
    const {data,color,label,id,unit:u}=s, {div,bipolar}=scales[label], base=baseOf(s,scales[label]), top=stacked?lane*i:0, divisions=sharedZero?10:stacked&&!bipolar?6:8
    const dy=plot/divisions, origin=top+header+dy*(sharedZero||bipolar?divisions/2:stacked?5.3:7), y=(v:number)=>origin-(v-base)*dy/div
    if(stacked||!i){
      c.fillStyle='#213549'
      for(let j=-divisions;j<=divisions;j++){ const line=origin+dy*j; if(line>=top+header&&line<top+lane)c.fillRect(0,line,w,0.8) } }
    const sample=s.sampleAt, visible=sample&&Array.from({length:Math.ceil(w)+1},(_,px)=>sample(offset+px*span/w)), {min,max}=visible?stats(visible):s
    const peak=Math.max(Math.abs(min),Math.abs(max)), clipped=y(min)>top+lane||y(max)<top+header
    c.textAlign='right'
    const badge=top+(stacked?0:compact?Math.floor(i/2)*16:i*16)
    const badgeWidth=compact?width/2:width, badgeX=compact&&i%2?width/2-left:-left; bar(s===focus?'#183046':'#0b1929',badgeX,badge,badgeWidth,16)
    c.fillStyle=color
    const mark=dense&&!s.sampleAt?' 密集':clipped?' 溢出':'', ref=referenceLabel(s,scales[label]), pk=compact?'':' · Pk '+peak.toFixed(1)+u
    const warning=zones&&i===0, maxWidth=badgeWidth-10-(warning?(compact?38:92):0)
    c.fillText(id+' '+(s.caption??label)+' · '+divText(div,u)+'/div'+ref+pk+mark,badgeX+badgeWidth-9,badge+8,maxWidth)
    if(zones&&i===0){
      c.textAlign='left'; c.fillStyle=zones[0].zvs?'#4effba':'#FF7A90'; c.fillText(zones[0].zvs?(compact?'ZVS':'ZVS · 150ns'):(compact?'硬开关':'硬开关交叠'),-left+5,8) }
    bar(color+'72',0,origin,w,1); c.fillStyle=color; c.textAlign='right'
    if(stacked){
      c.save()
      if(s===focus){ c.shadowColor=color; c.shadowBlur=7; c.fillRect(-left,top+header,3,plot) }
      if(!base)c.fillText(id+' ▸',-2,origin,left-3); if(base)c.fillText(id,-left+23,origin,21); c.restore(); const delta=bipolar?3:4
      c.fillText(fmt(base+div*delta),-4,origin-dy*delta,left-5); if(bipolar)c.fillText(fmt(base-div*delta),-4,origin+dy*delta,left-5)
      if(base)c.fillText(fmt(base)+'▸',-2,origin,left-27)
    }else if(!origins.has(origin)){
      origins.add(origin)
      const shared=tracks.filter(a=>sharedZero||scales[a.label].bipolar===bipolar), common=shared.every(a=>baseOf(a,scales[a.label])===base)
      c.fillStyle='#dceafa'; c.fillText((common?fmt(base):'REF')+' ▸',-2,origin,left-3) }
    c.save(); clip(c,0,top+header,w,plot+4)
    if(props.highlight){
      const [a,b]=props.highlight; bar('#55e3ff27',x(a),top+header,Math.max(2,x(b)-x(a)),plot+4); c.fillStyle='#71ebffad'
      c.fillRect(x(b),top+header,1,plot+4) }
    c.beginPath(); const dt=sampleStep??duration/(data.length-1)
    if(visible)visible.forEach((v,px)=>c.lineTo(px,y(v)))
    else if(dense){
      bar(color+'80',0,y(s.max),w,Math.max(1,y(s.min)-y(s.max))) }
    for(let k=start;!s.sampleAt&&!dense&&k<=end;k++){
      const t0=k*duration, lo=Math.max(0,Math.floor((offset-t0)/dt)), hi=Math.min(data.length-1,Math.ceil((offset+span-t0)/dt))
      for(let n=lo;n<=hi;n++){
        if(s.stepped&&n>lo){ if(data[n]===data[n-1]&&n<hi)continue; c.lineTo(x(t0+n*dt),y(data[n-1])) }
        c.lineTo(x(t0+n*dt),y(data[n])) }
      if(sampleStep&&hi===data.length-1)c.lineTo(x(duration),y(data[hi])) }
    trace(c,color,1.65)
    if(props.threshold!==undefined&&(stacked||!i)){
      const line=y(props.threshold); c.save(); c.strokeStyle='#ff927e'; c.setLineDash([5,4])
      c.beginPath(); segment(c,0,line,w,line); c.stroke(); c.fillStyle='#09131fef'
      c.fillRect(w-102,line-15,102,15); c.fillStyle='#ffaf97'; c.textAlign='right'; c.fillText(props.threshold+'V 高电平门槛',w-3,line-7)
      c.restore() }
    const value=probe?.values[i]
    if(probe&&value!==undefined){ c.fillStyle=color; c.beginPath(); c.arc(w*probe.x,y(value),3.2,0,Math.PI*2); c.fill() }
    c.restore() })
  if(probe)bar('#f4ffff',w*probe.x,0,1,h)
}
function PhaseLine({settings,duration,stopped,finite,count,stacked}:{settings:Settings,duration:number,stopped:boolean,finite:boolean,count:number,stacked:boolean }){
  const {phase}=usePhase(), last=useRef(phase)
  useLayoutEffect(()=>{if(!stopped)last.current=phase},[phase,stopped])
  const current=stopped?last.current:phase
  const {offset,time}=settings, cycle=finite?0:Math.ceil(offset/duration-current), ratio=((cycle+current)*duration-offset)/(10*time); if(ratio<0||ratio>1)return null
  const header=headerHeight(stacked,count), lane=stacked?100/count:100
  return <div className="phase-track" style={{left,right,bottom, maskImage:'repeating-linear-gradient(transparent 0 '+header+'px,black '+header+'px '+lane+'%)'}}>
    <i data-phase={current} style={{left:ratio*100+'%'}}/></div> }
export function Oscilloscope(live:ScopeProps) {
  const probes=useProbes(), [freeze,setFreeze]=useState<ScopeProps>(), props=freeze??live, {channels,duration,unit,title,info,linked,syncPhase=linked,sampleStep}=props
  const measured=useMemo(()=>channels.map(measure),[channels]), [local,setLocal]=useState(()=>channels.filter(s=>s.enabled!==false).map(s=>s.label))
  const active=linked?probes.active:local, choose=linked?probes.choose:setLocal, [stacked,setStacked]=useState(true)
  const [settings,set]=useState(()=>setup(measured,duration,unit)), averaged=settings.time*10>Math.min(50*duration,5000), signals=averaged?measured.map(s=>s.averageAt?
    {...s,sampleAt:s.averageAt,caption:s.label+' · 工频基波'}:s):measured
  const [rippleScale,saveRippleScale]=useState<Scale>(), [cursor,setCursor]=useState<number>(), drag=useRef<{x:number,y:number,offset:number}|undefined>(undefined)
  const tracks=signals.filter(s=>active.includes(s.label)); tracks.sort((a,b)=>Number(!!b.sampleAt)-Number(!!a.sampleAt))
  const focus=tracks.find(s=>s.label===active[0])??tracks[0]??signals[0], {time,offset,scales}=settings, bulk=tracks.find(s=>s.label==='Vbulk')
  const zeroBulk=!!scales.Vbulk?.zeroBulk
  function toggleReference(signal:Signal){
    const next=rippleScale??channelScale(signal,{zeroBulk:true}); saveRippleScale(zeroBulk?undefined:scales.Vbulk); set({...settings,scales:{...scales,Vbulk:next}}) }
  const span=10*time, vin=signals.find(s=>s.label==='Vin'&&s.sampleAt)
  // Keep a separate fixed vertical range for the local slope near the trigger.
  const micro=vin?.sampleAt && span<=25 && Math.abs(offset)<=25, [microDiv,setMicroDiv]=useState(0.5), [rippleDiv,setRippleDiv]=useState<number>()
  const display=micro?{...settings,scales:{...scales,Vin:{ div:microDiv,base:vin.sampleAt!(offset+span/2),bipolar:true }}}:settings
  const iin=signals.find(s=>s.label==='Iin'&&s.averageAt)
  if(micro&&iin?.sampleAt){
    const local=Array.from({length:129},(_,k)=>iin.sampleAt!(offset+span*k/128)), min=Math.min(...local),max=Math.max(...local)
    display.scales.Iin={base:(min+max)/2,bipolar:true,div:rippleDiv??ceiling(Math.max(0.001,(max-min)/6))} }
  const t=offset+(cursor??0)*span
  const probe=cursor===undefined?undefined:{x:cursor,time:t,values:tracks.map(s=>read(s,t,duration,sampleStep))}
  const div=display.scales[focus.label].div, ref=usePlot((ctx,w,h)=>drawScope(ctx,w,h,props,tracks,display,stacked,focus,probe))
  function position(x:number){ const rect=ref.current!.getBoundingClientRect(); return clamp((x-rect.left-left)/(rect.width-left-right),0,1) }
  const pan=(start:number,width:number)=>sampleStep?clamp(start,0,Math.max(0,duration-width)):start
  function step(vertical:boolean,direction:number,anchor=0,target=focus){
    const change=(value:number)=>stepRange(value,direction)
    if(vertical&&micro&&(target===vin||target===iin)){
      const adjust=(prev?:number)=>clamp(change(prev??display.scales[target.label].div),1e-8,5e6); return target===vin?setMicroDiv(adjust):setRippleDiv(adjust) }
    set(prev=>{
      if(vertical){ const scale=prev.scales[target.label], div=clamp(change(scale.div),1e-8,5e6); return {...prev,scales:{...prev.scales,[target.label]:{...scale,div}}} }
      const next=clamp(change(prev.time),ceiling(duration/10000),vin?10000:ceiling(duration*(sampleStep?0.1:2))), start=prev.offset+10*anchor*(prev.time-next)
      return {...prev,time:next,offset:pan(start,10*next)} }) }
  function hit(clientX:number,clientY:number){
    const rect=ref.current!.getBoundingClientRect(), x=clientX-rect.left,y=clientY-rect.top,h=rect.height-bottom; if(y<0||y>=h||!tracks.length)return {}; const n=tracks.length
    if(stacked){ const i=Math.floor(y*n/h); return {track:tracks[i],vertical:x<=left||y-i*h/n<headerHeight(true,n)} }
    if(y<headerHeight(false,n)){ const row=Math.floor(y/16); return {track:tracks[n>4?2*row+Number(x>=rect.width/2):row],vertical:true} }
    return {track:focus,vertical:x<=left} }
  function select(track:Signal){ if(track!==focus)choose([track.label,...active.filter(label=>label!==track.label)]) }
  const channelRow=useRef<HTMLDivElement>(null)
  function wheel(e:WheelEvent,direction:number){
    const label=(e.target as Element).closest('button')?.dataset.channel, row=e.currentTarget===channelRow.current
    const hitTest=row?{track:signals.find(s=>s.label===label),vertical:true}:hit(e.clientX,e.clientY), target=e.shiftKey?focus:hitTest.vertical?hitTest.track:undefined
    if(row&&!target)return; e.preventDefault()
    if(target){select(target);step(true,direction,0,target)}
    else step(false,direction,position(e.clientX)) }
  useWheel(channelRow,wheel); useWheel(ref,wheel)
  function move(e:PointerEvent<HTMLCanvasElement>){
    if(!e.isPrimary)return; const x=position(e.clientX); setCursor(x)
    if(drag.current){ const start=drag.current.offset+(drag.current.x-x)*span; set(prev=>({...prev,offset:pan(start,span)})) } }
  function release(e:PointerEvent<HTMLCanvasElement>){
    const x=position(e.clientX)
    if(drag.current && Math.abs(drag.current.x-x)<0.006 && Math.abs(drag.current.y-e.clientY)<5){
      const {track,vertical}=hit(e.clientX,e.clientY); if(track)select(track)
      if(syncPhase&&!freeze&&!vertical){ const cycle=(offset+x*span)/duration; probes.seek(sampleStep?clamp(cycle,0,1):cycle-Math.floor(cycle)) } }
    drag.current=undefined }
  const labels=signals.map(s=>s.label), mos=labels.filter(x=>/^(Vgs|Vds|IL$|Ir$)/.test(x)&&!/(Q2|Qh)/.test(x))
  function dial(vertical:boolean,value:string){
    const name=vertical?focus.label+' 纵向档位':'时基'
    return <div className="scope-dial" style={{color:vertical?focus.color:undefined}}>{vertical&&<b>{focus.id}{value.length<4?':':''}</b>}
      <button aria-label={name+'减小'} onClick={()=>step(vertical,-1)}>−</button><span>{value}/div</span><button aria-label={name+'增大'} onClick={()=>step(vertical,1)}>+</button>
    </div> }
  return <article className="glass instrument scope"><div className="scope-row scope-tools"><h2 title={info}>{title}</h2>{dial(false,timeText(time,unit))}
      {dial(true,divText(div,focus.unit))}{bulk&&<button className="bulk-reference" aria-pressed={zeroBulk} title={zeroBulk?'恢复 Vbulk 直流基准，放大纹波':'去掉 Vbulk 直流基准，从 0V 显示绝对电压'}
        onClick={()=>toggleReference(bulk)}>{zeroBulk?'0V 基准':'去基准'}</button>}
      <button onClick={()=>setStacked(!stacked)} title={stacked?'切换到叠加模式':'切换到分轨模式'}>{stacked?'叠加':'分轨'}</button>
      <button onClick={()=>{setMicroDiv(0.5);setRippleDiv(undefined);set(setup(signals,duration,unit,true,zeroBulk))}}>AUTO</button>
      <button className="acquire" aria-pressed={!freeze} title={freeze?'恢复采集':'冻结波形'} onClick={()=>setFreeze(freeze?undefined:live)}>{freeze?'STOP':'RUN'}</button></div>
    <div ref={channelRow} className="scope-row scope-channels"><select aria-label="通道预设" value="" onChange={e=>{
        const value=e.target.value; choose(value==='mos'?mos:value==='bus'?['Vbulk',...labels.filter(x=>/^(Vin|Iin|Ir|Isec)$/.test(x))]:labels) }}>
        <option disabled value="">体检</option>{mos.length>0&&<option value="mos">MOS 体检</option>}{labels.includes('Vbulk')&&<option value="bus">母线体检</option>}
        <option value="all">全通道</option></select>{signals.map(s=>{
        const selected=s===focus,visible=tracks.includes(s), reference=referenceLabel(s,display.scales[s.label])
        return <button key={s.label} style={{color:s.color}} aria-pressed={visible}
          data-channel={s.label} data-focus={selected} title={channelName(s.label)+reference+' · RMS '+fmt(s.rms)+s.unit+' · 滚轮调纵轴 · 点击选中，再点隐藏'} onClick={()=>{
            const rest=active.filter(x=>x!==s.label); choose(selected&&tracks.length>1?rest:[s.label,...rest]) }}>{s.label}{selected&&tracks.length>1?' ×':''}</button> })}
      <span>{info}</span></div><div className="scope-scroll">
      <div className="chart-area" style={{minHeight:(stacked?tracks.length*74:headerHeight(false,tracks.length)+100)+bottom}}>
        <canvas ref={ref} aria-label={title} onPointerLeave={()=>{if(!drag.current)setCursor(undefined)}} onPointerDown={e=>{
            if(!e.isPrimary||e.button!==0)return; e.currentTarget.setPointerCapture(e.pointerId); drag.current={x:position(e.clientX),y:e.clientY,offset}; move(e)
          }} onPointerMove={move} onPointerUp={release} onPointerCancel={()=>{drag.current=undefined;setCursor(undefined)}}/>
        {syncPhase&&<PhaseLine settings={settings} duration={duration} stopped={!!freeze} finite={!!sampleStep} count={tracks.length} stacked={stacked}/>}
        {probe&&<div className="probe" style={probe.x>0.5?{left}:{right}}>{probe.time.toFixed(3)} {unit}{tracks.map((s,i)=>{
            const value=probe.values[i]
            return <div key={s.label} style={{color:s.color}}>{s.label} {value===undefined?'—':value.toFixed(2)+' '+s.unit}</div> })}</div>}</div></div>
    {vin?<footer className="scope-hint line-hint">{vin.caption} · {micro?'短窗放大微斜率':'工频连续采样'} ·<button onClick={()=>{
        const pair=signals.filter(s=>s.label==='Vin'||s.label==='Iin'); choose(pair.map(s=>s.label)); const ranges={...scales}
        for(const s of pair)ranges[s.label]=channelScale(s,{auto:true})
        set({...settings,time:2000,offset:0,scales:ranges}) }}>2ms/div 看正弦</button></footer>:signals.some(s=>s.stepped)?<footer className="scope-hint line-hint">
      {[1,5].map(k=><button key={k} onClick={()=>{choose(['Van']);set({...settings,time:0.01,offset:k*duration/8})}}>{k===1?'正':'负'}半周 PWM</button>)} ·
      <button onClick={()=>{choose(labels);set(setup(signals,duration,unit))}}>完整工频</button></footer>:<footer className="scope-hint">滚轮: 波形区调横轴 · 左侧刻度区调纵轴</footer>}</article> }
type Field<T> = {[K in keyof T]-?:T[K] extends number|undefined?K:never}[keyof T]
type TraceSpec<T> = readonly [label:string,field:Field<T>,options?:Partial<Omit<Channel,'label'|'unit'|'data'>>]
export function channels<T>(samples:T[],...spec:TraceSpec<T>[]):Channel[]{
  return spec.map(([label,key,options])=>({label,unit:label.startsWith('I')?'A':'V',data:samples.map(x=>Number(x[key])),...options})) }
