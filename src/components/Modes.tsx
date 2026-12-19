import {useContext} from 'react'
import {ArrowLeft,ArrowRight,Pause,Play} from 'lucide-react'
import {Presenting,useShortcut} from './LayoutShell'
import {usePhase} from './Microscope'
import type {ModeGuide} from '../data/circuitModes'
type Item=ModeGuide['items'][number]
export type Inspect=(t:number,id:string|undefined,i:number)=>[ModeGuide,string,string?]
export function timeline({items,current}:ModeGuide,sector?:number){
  const steps=sector?Array.from({length:6},(_,k)=>items.map(item=>({...item,t:(k+.5)/6,name:'S'+(k+1)+' · '+item.name}))).flat():items
  const index=((sector??1)-1)*items.length+current
  return {steps,index,move:(delta:number)=>(index+delta+(current<0&&delta<0?1:0)+steps.length)%steps.length}
}
export function useModes(guide:ModeGuide,sector?:number){
  const demo=useContext(Presenting), {seek,play,playing}=usePhase()
  const {steps,index,move}=timeline(guide,sector)
  function select({t,id,select}:Item){select?.();seek(t,id)}
  const step=(delta:number)=>select(steps[move(delta)])
  const dock=demo&&<Dock step={step} playing={playing} toggle={()=>play(!playing)}
    name={guide.current<0?guide.label:steps[index]?.name} index={guide.current<0?-1:index} total={steps.length}/>
  return {steps,index,select,dock}
}
type DockProps={step:(delta:number)=>void,playing:boolean,toggle:()=>void,name?:string,index:number,total:number,unit?:string}
export function Dock({step,playing,toggle,name,index,total,unit='模态'}:DockProps){
  useShortcut(true,{arrowleft:()=>step(-1),arrowright:()=>step(1),' ':toggle})
  return <div className="dock">
    <button onClick={()=>step(-1)}><ArrowLeft/>上一{unit}</button>
    <strong>{name} <b>{index<0?'–':index+1} / {total}</b></strong>
    <button onClick={()=>step(1)}>下一{unit}<ArrowRight/></button>
    <button aria-label={playing?'暂停':'播放'} onClick={toggle}>{playing?<><Pause/>暂停</>:<><Play/>播放</>}<kbd>Space</kbd></button>
  </div>
}
function conducting(devices:string){
  const parts=devices.split(/\n| · /).map(x=>x.trim()).filter(x=>/\bON\b|导通|换流|体二极管/.test(x)&&!x.includes('占空比'))
  return parts.map(x=>x.replace(/.*慢管 | ON$| 导通$/g,'')).join('、')||'无主动导通'
}
export function Matrix({guide,inspect,model}:{guide:ModeGuide,inspect:Inspect,model:ReturnType<typeof useModes>}){
  return <div className="matrix table-scroll"><table aria-label="模态对比表">
    <thead><tr>{['模态','导通器件','电流路径','能量去向','核心作用'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{model.steps.map((item,i)=>{
      const [data,energy,purpose]=inspect(item.t,item.id,i), active=guide.current>=0&&i===model.index
      return <tr key={item.name} aria-selected={active} onClick={()=>model.select(item)}>
        <th><button aria-pressed={active}>{item.name}</button></th>
        <td title={data.devices}>{conducting(data.devices)}</td><td>{data.path}</td><td>{energy}</td>
        <td title={data.why}>{purpose??data.why.split('。')[0]}</td></tr>
    })}</tbody></table></div>
}
