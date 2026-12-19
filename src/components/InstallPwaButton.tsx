import {useEffect,useRef,useState} from 'react'; import {Download,MonitorDown,RefreshCw,X} from 'lucide-react'
declare global { interface Window {
  __pwaPrompt?: Event & {prompt():Promise<void>,userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
  __pwaInstalled?: boolean
} }
export function InstallPwaButton(){
  const [display]=useState(()=>matchMedia('(display-mode: standalone)'))
  const [hidden,setHidden]=useState(!!window.__pwaInstalled||display.matches)
  useEffect(()=>{
    const sync=()=>setHidden(!!window.__pwaInstalled||display.matches), installed=()=>setHidden(true)
    display.addEventListener('change',sync); window.addEventListener('appinstalled',installed); sync()
    return ()=>{display.removeEventListener('change',sync); window.removeEventListener('appinstalled',installed)}
  },[display])
  return hidden||location.protocol==='file:'||('standalone' in navigator&&navigator.standalone===true)?null:<InstallPanel/>
}
async function cacheStatus(sw:ServiceWorkerContainer,refresh:boolean){
  if(refresh&&!navigator.onLine)return '请联网后刷新缓存'
  const reg=await sw.getRegistration()
  if(!reg||reg.scope!==new URL('./',location.href).href)return '离线缓存尚未启用'
  if(refresh)await reg.update()
  if(!reg.active||reg.installing)return '正在准备离线缓存…'
  if(!('caches' in window))return '浏览器不支持读取离线缓存'
  const name=(await caches.keys()).find(key=>key.startsWith('workbox-precache-')&&key.endsWith('-'+reg.scope))
  const items=name?await (await caches.open(name)).keys():[], paths=items.map(item=>item.url.split('?')[0])
  if(!paths.includes(reg.scope+'index.html')||!['.js','.css'].every(ext=>paths.some(path=>path.endsWith(ext))))return '离线缓存尚未就绪'
  return `离线缓存已就绪 · 已缓存 ${items.length} 项`
}
function InstallPanel(){
  const guide=useRef<HTMLDialogElement>(null), [ready,setReady]=useState(!!window.__pwaPrompt), [busy,setBusy]=useState(false)
  const sw=navigator.serviceWorker, [status,setStatus]=useState('正在检查离线缓存…'), request=useRef(0)
  async function inspect(refresh=false){
    if(!sw)return setStatus('当前浏览器不支持离线缓存')
    const id=++request.current
    if(refresh)setStatus('正在刷新缓存…')
    const message=await cacheStatus(sw,refresh).catch(()=>refresh?'刷新失败，请检查网络后重试':'无法读取离线缓存')
    if(id===request.current)setStatus(message)
  }
  useEffect(()=>{
    const events=new AbortController(), options={signal:events.signal}, sync=()=>setReady(!!window.__pwaPrompt)
    window.addEventListener('pwa-prompt-ready',sync,options); sync()
    if(import.meta.env.PROD && sw){
      let current=sw.controller, refreshing=false
      sw.register(import.meta.env.BASE_URL+'sw.js').catch(()=>setStatus('离线缓存注册失败'))
      sw.addEventListener('controllerchange',()=>{
        if(current && sw.controller && sw.controller!==current && !refreshing){refreshing=true;location.reload()}
        current=sw.controller; if(guide.current?.open)void inspect() },options)
      const check=()=>{if(!document.hidden&&navigator.onLine)void inspect(true)}
      window.addEventListener('online',check,options); document.addEventListener('visibilitychange',check,options) }
    return ()=>events.abort() },[sw])
  async function install(){
    const event=window.__pwaPrompt; if(!event||busy)return
    window.__pwaPrompt=undefined; setBusy(true)
    try{await event.prompt();if((await event.userChoice).outcome==='accepted')guide.current?.close()}
    catch{/* The browser may revoke a saved prompt. Keep both fallback options available. */}
    finally{setBusy(false);setReady(!!window.__pwaPrompt)}
  }
  return <><button className="install-app" aria-haspopup="dialog" onClick={()=>{guide.current?.showModal(); void inspect()}}><Download/>安装到本地</button>
    <dialog className="install-guide" ref={guide} aria-labelledby="install-title" onClick={e=>{if(e.target===e.currentTarget)guide.current?.close()}}>
      <div><h2><span id="install-title">安装 PowerLab</span><button className="icon ml-auto" aria-label="关闭安装说明" onClick={()=>guide.current?.close()}><X/></button></h2>
        <section><h3><MonitorDown/>安装为桌面独立应用（PWA）</h3>
          {ready?<button className="install-native" disabled={busy} onClick={install}>立即安装</button>:
            <p>可点击 Chrome 或 Edge 地址栏右侧的安装图标。</p>}
          <div className="cache"><span role="status">{status}</span>{sw&&<button onClick={()=>inspect(true)} disabled={status==='正在刷新缓存…'}><RefreshCw/>刷新缓存</button>}</div>
        </section>
        <section><a href="./PowerLab-v7.0-offline.html" download="PowerLab-v7.0-offline.html"><Download/>下载离线单文件版</a>
          <p>双击 PowerLab-v7.0-offline.html 即可断网运行。</p></section>
      </div></dialog></> }
