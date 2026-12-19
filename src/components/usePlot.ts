import { useEffectEvent, useLayoutEffect, useRef } from 'react'
export const palette = ['#00f0ff', '#ffb800', '#00ff9d', '#c793ff', '#ff639e','#78baff','#fff394','#ff996e','#99ffd4','#ef9fff','#c8d3ed']
export type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void
export function usePlot(draw: Draw) {
  const ref = useRef<HTMLCanvasElement>(null)
  const paint=useEffectEvent(()=>{
    const canvas=ref.current, ctx=canvas?.getContext('2d'); if(!canvas||!ctx)return
    const {width,height}=canvas.getBoundingClientRect(), scale=window.devicePixelRatio||1
    if(!width||!height)return
    const w=Math.round(width*scale), h=Math.round(height*scale)
    if(canvas.width!==w)canvas.width=w; if(canvas.height!==h)canvas.height=h
    ctx.setTransform(scale,0,0,scale,0,0); ctx.clearRect(0,0,width,height)
    ctx.save(); draw(ctx,width,height); ctx.restore() })
  useLayoutEffect(()=>paint(),[draw])
  useLayoutEffect(()=>{
    const resize=new ResizeObserver(paint); resize.observe(ref.current!); window.addEventListener('resize',paint)
    return ()=>{resize.disconnect();window.removeEventListener('resize',paint)} },[])
  return ref }
// Standard bench instrument ranges, in the signal's native physical unit.
export const ranges = Array.from({length:15},(_,i)=>[1,2,5].map(m=>Number(m+'e'+(i-8)))).flat()
export const ceiling=(value:number)=>ranges.find(x=>x>=value) ?? ranges[ranges.length-1]
export const stepRange=(value:number,direction:number)=>direction>0 ? ceiling(value*1.01) : ranges[ranges.indexOf(ceiling(value))-1]??ranges[0]
export function nearest(value:number) { const upper=ceiling(value), lower=stepRange(upper,-1); return value<Math.sqrt(upper*lower)?lower:upper }
export function useWheel<T extends HTMLElement|SVGSVGElement>(target:React.RefObject<T|null>, handle:(event:WheelEvent,direction:number)=>void,enabled=true){
  const dispatch=useEffectEvent(handle)
  useLayoutEffect(()=>{
    if(!enabled)return; const el=target.current!
    function wheel(e:Event){ if(!(e instanceof WheelEvent))return; const delta=e.deltaY||(e.shiftKey?e.deltaX:0); if(delta)dispatch(e,Math.sign(delta)) }
    el.addEventListener('wheel',wheel,{passive:false}); return ()=>el.removeEventListener('wheel',wheel) },[target,enabled]) }
export function grid(c: CanvasRenderingContext2D, w:number, h:number, top:number, low:number, duration:number, unit='') {
  c.font = '10px "JetBrains Mono Variable",monospace'; c.lineWidth = 1; c.strokeStyle = '#304154'; c.fillStyle = '#acbfd2'
  c.beginPath()
  for(let i=0;i<=10;i++){
    const x = i*w/10; line(c,x,0,x,h); c.textAlign = i===10?'right':i===0?'left':'center'; const tick = String(+(i*duration/10).toFixed(2))
    if(i===10) c.fillText(unit ? tick+' '+unit : tick,x,h+14)
    else if(i%2===0 && (i!==8 || !unit || w>340)) c.fillText(tick,x,h+14) }
  c.textAlign = 'right'
  for(let i=0;i<=4;i++){ const y = i*h/4; line(c,0,y,w,y); c.fillText(+(top+(low-top)*i/4).toFixed(2)+'',-5,y+3) }
  c.stroke(); clip(c,-1,-1,w+2,h+2) }
export function trace(c:CanvasRenderingContext2D, color:string, width=1.8) {
  c.strokeStyle=color; c.lineWidth=width; c.shadowColor=color; c.shadowBlur=6
  c.stroke(); c.shadowBlur=0 }
export function clip(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){ c.beginPath(); c.rect(x,y,w,h); c.clip() }
export function line(c:CanvasRenderingContext2D,x:number,y:number,x2:number,y2:number){ c.moveTo(x,y); c.lineTo(x2,y2) }
