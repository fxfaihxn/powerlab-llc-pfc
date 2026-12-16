import {createContext,useContext,useId,useLayoutEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {glossary,type TermId} from '../data/glossary'

export const OpenGlossary=createContext<(id:TermId)=>void>(()=>{})

export function TermTip({id,children}:{id:TermId,children?:ReactNode}){
  const term=glossary.find(t=>t.id===id)!
  const navigate=useContext(OpenGlossary)
  const trigger=useRef<HTMLButtonElement>(null)
  const card=useRef<HTMLDivElement>(null)
  const [open,toggle]=useState(false)
  const uid=useId()
  useLayoutEffect(()=>{
    if(!open)return
    const panel=card.current!,button=trigger.current!
    function place(){
      const r=button.getBoundingClientRect()
      const {offsetHeight:h,offsetWidth:w}=panel
      const y=r.bottom+10+h<=innerHeight-10?r.bottom+10:r.top-10-h
      panel.style.top=Math.max(10,y)+'px'
      panel.style.left=Math.max(10,Math.min(innerWidth-w-10,r.left+r.width/2-w/2))+'px'
    }
    function outside(e:Event){
      if(!panel.contains(e.target as Node)&&!button.contains(e.target as Node))toggle(false)
    }
    function key(e:KeyboardEvent){
      if(e.key==='Escape'){toggle(false);button.focus({preventScroll:true})}
    }
    place()
    panel.focus({preventScroll:true})
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside)
    document.addEventListener('keydown',key)
    window.addEventListener('resize',place)
    window.addEventListener('scroll',place,true)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside)
      document.removeEventListener('keydown',key)
      window.removeEventListener('resize',place)
      window.removeEventListener('scroll',place,true)
    }
  },[open])
  return <>
    <button className="term" ref={trigger} aria-expanded={open} aria-haspopup="dialog"
      aria-controls={open?uid:undefined} onClick={()=>toggle(!open)}>{children??id}</button>
    {open&&createPortal(<div className="term-card" ref={card} id={uid} role="dialog" aria-label={term.name} tabIndex={-1}>
      <h2>{term.id} {term.name.replace(id,'')}</h2>
      <small>{term.english}</small>
      <p>{term.plain}</p>
      <button onClick={()=>navigate(id)}>去术语词典看更多 →</button>
    </div>,document.body)}
  </>
}
