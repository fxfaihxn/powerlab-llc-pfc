import { useLayoutEffect, useRef } from 'react'

export const palette = ['#00f0ff', '#ffb800', '#00ff9d', '#c793ff', '#ff639e','#78baff','#fff394','#ff996e','#99ffd4','#ef9fff','#c8d3ed']
export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

export function usePlot(draw: Draw) {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef(draw)
  const repaint = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    latest.current = draw
    repaint.current()
  }, [draw])
  useLayoutEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    function paint() {
      const {width, height} = canvas.getBoundingClientRect()
      if (!ctx || !width || !height) return
      const scale = window.devicePixelRatio || 1
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      ctx.scale(scale, scale)
      latest.current(ctx, width, height)
    }
    repaint.current = paint
    const resize = new ResizeObserver(paint)
    resize.observe(canvas)
    window.addEventListener('resize', paint)
    paint()
    return () => {
      repaint.current = () => {}
      resize.disconnect()
      window.removeEventListener('resize', paint)
    }
  }, [])
  return ref
}

export function grid(c: CanvasRenderingContext2D, w:number, h:number, top:number, low:number, duration:number, unit='') {
  c.font = '10px "JetBrains Mono Variable",monospace'
  c.lineWidth = 1
  c.strokeStyle = '#304154'
  c.fillStyle = '#acbfd2'
  c.beginPath()
  for(let i=0;i<=10;i++){
    const x = i*w/10
    c.moveTo(x,0)
    c.lineTo(x,h)
    c.textAlign = i===10?'right':i===0?'left':'center'
    const tick = String(+(i*duration/10).toFixed(2))
    if(i===10) c.fillText(unit ? tick+' '+unit : tick,x,h+14)
    else if(i%2===0 && (i!==8 || !unit || w>340)) c.fillText(tick,x,h+14)
  }
  c.textAlign = 'right'
  for(let i=0;i<=4;i++){
    const y = i*h/4
    c.moveTo(0,y)
    c.lineTo(w,y)
    c.fillText(+(top+(low-top)*i/4).toFixed(2)+'',-5,y+3)
  }
  c.stroke()
  c.beginPath()
  c.rect(-1,-1,w+2,h+2)
  c.clip()
}

export function trace(c:CanvasRenderingContext2D, color:string, width=1.8) {
  c.strokeStyle=color
  c.lineWidth=width
  c.shadowColor=color
  c.shadowBlur=6
  c.stroke()
  c.shadowBlur=0
}
