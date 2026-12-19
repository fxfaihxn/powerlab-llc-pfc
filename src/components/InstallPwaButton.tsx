import {useEffect,useRef,useState} from 'react'; import {Download,PlusSquare,Ellipsis,X} from 'lucide-react'
interface InstallPrompt extends Event {prompt():Promise<void>,userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
export function InstallPwaButton(){
  const [display]=useState(()=>matchMedia('(display-mode: standalone)')), [hidden,setHidden]=useState(display.matches), [busy,setBusy]=useState(false)
  const pending=useRef<InstallPrompt|null>(null), guide=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const events=new AbortController(), options={signal:events.signal}
    window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pending.current=e as InstallPrompt},options)
    window.addEventListener('appinstalled',()=>{pending.current=null;guide.current?.close();setHidden(true)},options)
    display.addEventListener('change',()=>setHidden(display.matches),options)
    if(import.meta.env.PROD && 'serviceWorker' in navigator){
      const sw=navigator.serviceWorker; let current=sw.controller, refreshing=false
      sw.addEventListener('controllerchange',()=>{
        if(current && sw.controller && sw.controller!==current && !refreshing){refreshing=true;location.reload()} current=sw.controller },options)
      const check=()=>{if(!document.hidden&&navigator.onLine)sw.getRegistration().then(r=>r?.update()).catch(()=>{})}; if(current)check()
      window.addEventListener('online',check,options); document.addEventListener('visibilitychange',check,options) }
    return ()=>events.abort() },[display])
  async function install(){
    const event=pending.current; if(!event)return guide.current?.showModal(); pending.current=null;setBusy(true)
    try{await event.prompt();if((await event.userChoice).outcome==='accepted')setHidden(true)}
    catch{guide.current?.showModal()}finally{setBusy(false)} }
  return hidden?null:<><button className="install-app" aria-label="安装 App" title="安装 App" disabled={busy} onClick={install}><Download/></button>
    <dialog className="install-guide" ref={guide} aria-labelledby="install-title" onClick={e=>{if(e.target===e.currentTarget)guide.current?.close()}}>
      <div><h2 id="install-title"><Download/>安装 PowerLab<button className="icon ml-auto" aria-label="关闭安装说明" onClick={()=>guide.current?.close()}><X/></button></h2>
        <ol><li><Ellipsis/>1. 打开浏览器菜单</li><li><PlusSquare/>2. 选择「安装应用」</li></ol><small>首次联网加载完成后，即可离线使用实验室。</small></div></dialog></> }
