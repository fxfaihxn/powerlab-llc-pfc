import { useState, type PointerEvent } from 'react'
import { usePhase,useProbes } from './Microscope'
import type { simulateLlc } from '../engine/llc'
import { Activity } from 'lucide-react'
import { grid, palette, trace, usePlot } from './usePlot'

export interface Channel {
  label:string
  unit:string
  data:number[]
  enabled?:boolean
  center?:boolean
}
interface ScopeProps {
  title:string
  channels:Channel[]
  duration:number
  unit:string
  info:string
  linked?:boolean
  zones?:ReturnType<typeof simulateLlc>['overlapZone']
  syncPhase?:boolean
  events?:[number,string][]
}

function measure({data,center}:Channel) {
  const n = data.length-1
  let sum=0, square=0, min=Infinity, max=-Infinity
  for (let i=0;i<=n;i++){
    const v=data[i]
    min=Math.min(min,v)
    max=Math.max(max,v)
    if(i<n){sum+=v; square+=v*v}
  }
  const offset=center?sum/n:min===0&&max>0?max/2:0
  return {min,max,peak:Math.max(Math.abs(min),Math.abs(max)), rms:Math.sqrt(square/n), offset,
    span:Math.max(max-offset,offset-min,0.001)*1.16}
}

export function Oscilloscope({title,channels,duration,unit,info,linked,zones,syncPhase=linked,events}:ScopeProps) {
  const probes=useProbes()
  const {seek}=probes
  const [local,setLocal]=useState(channels.filter(s=>s.enabled!==false).map(s=>s.label))
  const active=linked?probes.active:local
  const choose=linked?probes.choose:setLocal
  const visible=channels.map(s=>active.includes(s.label))
  const [cursor,setCursor]=useState<number>()
  const stats=channels.map(measure)
  const first=Math.max(0,channels.findIndex(s=>s.label===active[0]))
  const bands=zones?.filter(({gate})=>active.includes('Vgs('+gate+')')&&active.includes('Vds('+gate+')'))
  const showZones=!!bands?.length
  const zvs=bands?.[0]?.zvs
  const primary=stats[first]
  const ref=usePlot((c,width,height)=>{
    const w=width-54,h=height-29
    if(w<1||h<1)return
    c.translate(46,9)
    grid(c,w,h,primary.offset+primary.span,primary.offset-primary.span,duration,unit)
    if(showZones){
      for(const {startUs,endUs} of bands){
        const start=w*startUs/duration
        const width=Math.max(5,w*(endUs-startUs)/duration)
        c.fillStyle=zvs?'#00ff9d55':'#ff157a99'
        c.fillRect(start,0,width,h)
        if(!zvs){
          c.strokeStyle='#ff98ca'
          c.beginPath()
          for(let y=0;y<h;y+=6){c.moveTo(start,y);c.lineTo(start+width,y-width)}
          c.stroke()
        }
      }
    }
    events?.forEach(([time,label])=>{
      const x=w*time/duration
      c.fillStyle='#ffcf69'
      c.fillRect(x,0,1,h)
      c.textAlign='left'
      c.fillText(label,x+3,12)
    })
    channels.forEach(({data},i)=>{
      if(!visible[i])return
      const {span,offset}=stats[i]
      c.beginPath()
      data.forEach((v,j)=>c.lineTo(j*w/(data.length-1),h*(1-(v-offset)/span)/2))
      trace(c,palette[i])
    })
    if(cursor!==undefined){
      c.fillStyle='#efffff'
      c.fillRect(w*cursor,0,1,h)
      stats.forEach(({offset,span},i)=>{
        if(!visible[i])return
        const values=channels[i].data
        c.beginPath()
        c.fillStyle=palette[i]
        c.arc(w*cursor,h*(1-(values[Math.round(cursor*(values.length-1))]-offset)/span)/2,3,0,2*Math.PI)
        c.fill()
      })
    }
  })
  const channel=channels[first]
  function move(e:PointerEvent<HTMLCanvasElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    const t=Math.min(1,Math.max(0,(e.clientX-rect.left-46)/(rect.width-54)))
    if(syncPhase&&e.currentTarget.hasPointerCapture(e.pointerId))seek(t)
    setCursor(t)
  }
  const bulk=channels.findIndex(c=>c.label==='Vbulk')
  const labels=channels.map(c=>c.label)
  const mos=labels.filter(x=>/^(Vgs|Vds|IL$|Ir$)/.test(x)&&!/(Q2|Qh)/.test(x))
  return <article className="glass instrument scope">
    <h2><Activity/>{title}<em>{info}</em></h2>
    <div className="combos">
      {mos.length>0&&<button onClick={()=>choose(mos)}>MOS 管体检</button>}
      {labels.includes('Vbulk')&&<button onClick={()=>choose(['Vbulk',...labels.filter(x=>/^(Vin|Iin|Ir|Isec|Vac|Vout)$/.test(x))])}>母线体检</button>}
      <button onClick={()=>choose(labels)}>全通道</button>
    </div>
    <div className="legend">{channels.map((s,i)=><button key={s.label} aria-pressed={visible[i]}
      style={{color:palette[i]}} onClick={()=>choose(visible[i]?active.filter(x=>x!==s.label):[s.label,...active])}>{s.label}</button>)}</div>
    <div className="chart-area">
      <canvas ref={ref} aria-label={title} onPointerLeave={()=>setCursor(undefined)}
        onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);move(e)}} onPointerMove={move}
        onPointerUp={()=>setCursor(undefined)} onPointerCancel={()=>setCursor(undefined)}/>
      {syncPhase&&<PhaseLine/>}
      {cursor!==undefined && <div className="probe" style={cursor>0.5?{left:48}:{right:10}}>
        {(cursor*duration).toFixed(2)} {unit}
        {channels.map(({data,label,unit},i)=>visible[i]&&<div key={label} style={{color:palette[i]}}>
          {label} {data[Math.round(cursor*(data.length-1))].toFixed(2)} {unit}</div>)}
      </div>}
    </div>
    <footer>{bulk>=0&&visible[bulk]&&stats[bulk].max!==stats[bulk].min?
      'Vbulk · '+stats[bulk].min.toFixed(3)+' – '+stats[bulk].max.toFixed(3)+' V':active.length?channel.label+' · 峰值 '+primary.peak.toFixed(2)+' '+channel.unit+' · RMS '+primary.rms.toFixed(2)+' '+channel.unit:'点击通道开始测量'}</footer>
    <small className={showZones?zvs?'good':'warn':''}>{showZones?zvs?'绿色带 · ZVS 死区 150 ns，Vds 先归零':'硬开关交叠损耗区 · 红斜纹处 Vds 尚未归零':'独立量程 · 纵轴跟随首通道'+(syncPhase?' · 拖动定相位':'')}</small>
  </article>
}

function PhaseLine(){
  const {phase}=usePhase()
  return <div className="phase-track"><i data-phase={phase} style={{left:phase*100+'%'}}/></div>
}
