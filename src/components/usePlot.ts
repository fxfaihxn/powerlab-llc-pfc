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
      const w = Math.round(width * scale), h = Math.round(height * scale)
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      ctx.setTransform(scale,0,0,scale,0,0)
      ctx.clearRect(0,0,width,height)
      ctx.save()
      latest.current(ctx, width, height)
      ctx.restore()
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

// Standard bench instrument ranges, in the signal's native physical unit.
export const ranges = Array.from({length:15},(_,i)=>[1,2,5].map(m=>Number(m+'e'+(i-8)))).flat()
export function ceiling(value:number) {
  return ranges.find(x=>x>=value) ?? ranges[ranges.length-1]
}
export function stepRange(value:number, direction:number) {
  return direction>0 ? ceiling(value*1.01) : ranges[ranges.indexOf(ceiling(value))-1]??ranges[0]
}
export function nearest(value:number) {
  const upper=ceiling(value), lower=stepRange(upper,-1)
  return value<Math.sqrt(upper*lower)?lower:upper
}

export function useScopeGestures(canvas:React.RefObject<HTMLCanvasElement|null>, actions:{
  step:(vertical:boolean,direction:number,anchor:number)=>void
  pinch:(vertical:boolean,factor:number,anchor:number,finish:boolean)=>void
  position:(x:number)=>number
  cancelDrag:()=>void
}) {
  const latest=useRef(actions)
  useLayoutEffect(()=>{latest.current=actions})
  useLayoutEffect(()=>{
    const el=canvas.current!
    let gesture:{vertical:boolean,distance:number,anchor:number}|undefined
    function wheel(e:WheelEvent) {
      if(!e.deltaY)return
      e.preventDefault()
      latest.current.step(e.shiftKey,Math.sign(e.deltaY),latest.current.position(e.clientX))
    }
    function touch(e:TouchEvent){
      if(e.touches.length<2){
        if(gesture)latest.current.pinch(gesture.vertical,1,gesture.anchor,true)
        gesture=undefined
        return
      }
      if(e.cancelable)e.preventDefault()
      latest.current.cancelDrag()
      const [a,b]=[e.touches[0],e.touches[1]]
      const dx=a.clientX-b.clientX,dy=a.clientY-b.clientY
      const distance=Math.max(1,Math.hypot(dx,dy))
      if(!gesture){
        gesture={vertical:Math.abs(dy)>=Math.abs(dx),distance,anchor:latest.current.position((a.clientX+b.clientX)/2)}
      }else{
        latest.current.pinch(gesture.vertical,gesture.distance/distance,gesture.anchor,false)
        gesture.distance=distance
      }
    }
    const types=['touchstart','touchmove','touchend','touchcancel'] as const
    types.forEach(type=>el.addEventListener(type,touch,{passive:false}))
    el.addEventListener('wheel',wheel,{passive:false})
    return ()=>{
      types.forEach(type=>el.removeEventListener(type,touch))
      el.removeEventListener('wheel',wheel)
    }
  },[canvas])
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
