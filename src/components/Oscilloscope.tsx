import { useState } from 'react'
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
  deadTime?:number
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
  const offset=center?sum/n:0
  return {peak:Math.max(Math.abs(min),Math.abs(max)), rms:Math.sqrt(square/n), offset,
    span:Math.max(max-offset,offset-min,0.001)*1.16}
}

export function Oscilloscope({title,channels,duration,unit,info,deadTime,events}:ScopeProps) {
  const [visibility,setVisibility]=useState<Record<string,boolean>>({})
  const visible=channels.map(s=>visibility[s.label] ?? (s.enabled!==false))
  // The only enabled channel may disappear when changing topology.
  if(!visible.includes(true))visible[0]=true
  const [cursor,setCursor]=useState<number>()
  const stats=channels.map(measure)
  const first=visible.indexOf(true)
  const primary=stats[first]
  const ref=usePlot((c,width,height)=>{
    const w=width-54,h=height-29
    if(w<1||h<1)return
    c.translate(46,9)
    grid(c,w,h,primary.offset+primary.span,primary.offset-primary.span,duration,unit)
    if(deadTime){
      c.fillStyle='#ffba0150'
      for(const x of [0,w/2]) c.fillRect(x,0,Math.max(2,w*deadTime/duration),h)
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
  return <article className="glass instrument">
    <h2><Activity/>{title}<em>{info}</em></h2>
    <div className="legend">{channels.map((s,i)=><button key={s.label} aria-pressed={visible[i]}
      style={{color:palette[i]}} onClick={()=>{
        const next=visible.map((v,j)=>i===j?!v:v)
        if(next.includes(true))setVisibility({...visibility,[s.label]:next[i]})
      }}>{s.label}</button>)}</div>
    <div className="chart-area">
      <canvas ref={ref} aria-label={title} onPointerLeave={()=>setCursor(undefined)}
        onPointerDown={e=>{
          e.currentTarget.setPointerCapture(e.pointerId)
          const rect=e.currentTarget.getBoundingClientRect()
          setCursor(Math.min(1,Math.max(0,(e.clientX-rect.left-46)/(rect.width-54))))
        }}
        onPointerMove={e=>{
          const rect=e.currentTarget.getBoundingClientRect()
          setCursor(Math.min(1,Math.max(0,(e.clientX-rect.left-46)/(rect.width-54))))
        }}/>
      {cursor!==undefined && <div className="probe" style={cursor>0.5?{left:48}:{right:10}}>
        {(cursor*duration).toFixed(2)} {unit}
        {channels.map(({data,label,unit},i)=>visible[i]&&<div key={label} style={{color:palette[i]}}>
          {label} {data[Math.round(cursor*(data.length-1))].toFixed(2)} {unit}</div>)}
      </div>}
    </div>
    <footer>{channel.label} · 峰值 {primary.peak.toFixed(2)} {channel.unit} · RMS {primary.rms.toFixed(2)} {channel.unit} · <span>时间窗口 {+duration.toFixed(2)} {unit}</span></footer>
    <small>{deadTime?'金色带 · 死区 150 ns · ZVS 需换流电荷 ≥ 2Coss Vin':'各通道独立缩放 · 纵轴跟随首个开启通道'}</small>
  </article>
}
