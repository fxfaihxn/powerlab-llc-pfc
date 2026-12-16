import { useState } from 'react'
import { ChartSpline } from 'lucide-react'
import { simulateLlc, fhaGain } from '../engine/llc'
import { grid,palette,trace,usePlot } from './usePlot'

export function GainCurveChart({op,tune}:{op:ReturnType<typeof simulateLlc>, tune:(frequency:number)=>void}) {
  const [probe,setProbe]=useState<number>()
  const curves=[op.curves.find(c=>c.q===op.q)!,...op.curves.filter(c=>Math.abs(c.q-op.q)>0.005).slice(0,2)]
  const limit=Math.max(2.5,Math.ceil((250/op.fr-0.001)*2)/2)
  const ref=usePlot((c,width,height)=>{
    const w=width-42,h=height-29
    if(w<=0||h<=0)return
    const peak=Math.max(op.gain,...curves.flatMap(c=>c.points.map(p=>p.gain)))
    const top=Math.max(2,Math.ceil(peak*2.15)/2)
    const x=(n:number)=>w*n/limit
    const y=(g:number)=>h*(1-g/top)
    c.translate(34,9)
    grid(c,w,h,top,0,limit)
    // At Im(Zin)=0, M^-2 = 1 + (1 - fn^-2)/k. Complete the sampled
    // envelope down to unity. Below unity the sign changes across fn = 1.
    const edge=op.boundary.map(p=>[x(p.fn),y(p.gain)])
    c.fillStyle='#00ff9d0b'
    c.fillRect(0,0,w,h)
    c.beginPath()
    c.moveTo(0,0)
    edge.forEach(([a,b])=>c.lineTo(a,b))
    c.lineTo(x(1),y(1))
    c.lineTo(x(1),h)
    c.lineTo(0,h)
    c.fillStyle='#ff2e9325'
    c.fill()
    c.beginPath()
    edge.forEach(([a,b])=>c.lineTo(a,b))
    c.strokeStyle='#ff509a'
    c.stroke()
    c.setLineDash([4,4])
    c.strokeStyle='#b0cfe5'
    c.beginPath()
    c.moveTo(x(1),0);c.lineTo(x(1),h)
    c.stroke()
    c.setLineDash([])
    c.textAlign='left'
    c.fillStyle='#ff78ad'; c.fillText('容性区',5,14)
    c.fillStyle='#48ffc2'; c.fillText('感性区',w-46,14)
    curves.forEach((curve,i)=>{
      c.beginPath()
      c.moveTo(0,h)
      curve.points.forEach(p=>c.lineTo(x(p.fn),y(p.gain)))
      for(let f=2.51;f<=limit+0.01;f+=0.01)c.lineTo(x(f),y(fhaGain(f,curve.q,op.k)))
      trace(c,palette[i],i===0?2.4:1.4)
    })
    const a=x(op.fn),b=y(op.gain)
    c.setLineDash([3,4])
    c.beginPath()
    c.moveTo(0,b);c.lineTo(a,b);c.lineTo(a,h)
    c.strokeStyle='white';c.stroke()
    c.beginPath()
    c.arc(a,b,4,0,2*Math.PI)
    c.shadowColor=palette[0]; c.shadowBlur=10;c.fillStyle='white';c.fill()
    if(probe!==undefined)c.fillRect(x(probe),0,1,h)
  })
  function position(el:HTMLCanvasElement,client:number){
    const r=el.getBoundingClientRect()
    return Math.max(0.01,Math.min(limit,limit*(client-r.left-34)/(r.width-42)))
  }
  return <article className="glass instrument">
    <h2><ChartSpline/>电压增益曲线 <em>FHA · M(fₙ, Q, k)</em></h2>
    <div className="legend">{curves.map(({q},i)=><span key={q} style={{color:palette[i]}}>Q {q.toFixed(3)}</span>)}</div>
    <div className="chart-area">
      <canvas aria-label="增益曲线，点击调频" ref={ref}
        onPointerMove={e=>setProbe(position(e.currentTarget,e.clientX))}
        onPointerLeave={()=>setProbe(undefined)}
        onClick={e=>tune(Math.max(40,Math.min(250,Math.round(op.fr*position(e.currentTarget,e.clientX)))))}/>
      {probe!==undefined&&<div className="probe" style={{right:8}}>fₙ {probe.toFixed(2)} · M {fhaGain(probe,op.q,op.k).toFixed(2)}</div>}
    </div>
    <footer>fₙ = {op.fn.toFixed(2)} · M = {op.gain.toFixed(3)} · fr = {op.fr.toFixed(1)} kHz</footer>
    <small>点击曲线调频 · 品红线为零相位边界</small>
  </article>
}
