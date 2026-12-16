import { useEffect, useRef, useState } from 'react'
import { Download, Share, PlusSquare, Ellipsis, X } from 'lucide-react'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function standalone() {
  return matchMedia('(display-mode: standalone)').matches ||
    !!(navigator as Navigator & {standalone?:boolean}).standalone
}

function useServiceWorkerUpdate() {
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const sw = navigator.serviceWorker
    let controller = sw.controller
    let refreshing = false
    function changed() {
      // Initial clientsClaim should not interrupt the first visit.
      if (controller && sw.controller && sw.controller !== controller && !refreshing) {
        refreshing = true
        location.reload()
      }
      controller = sw.controller
    }
    async function check() {
      if (document.hidden || !navigator.onLine) return
      try {
        const registration = await sw.getRegistration()
        await registration?.update()
      } catch {
        // Keep the installed version usable if connectivity drops during the check.
      }
    }
    sw.addEventListener('controllerchange', changed)
    if (controller) void check()
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      sw.removeEventListener('controllerchange', changed)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
}

export function InstallPwaButton() {
  useServiceWorkerUpdate()
  const [hidden, setHidden] = useState(standalone)
  const [busy, setBusy] = useState(false)
  const pending = useRef<InstallPrompt | null>(null)
  const guide = useRef<HTMLDialogElement>(null)
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

  useEffect(() => {
    const display = matchMedia('(display-mode: standalone)')
    function capture(event:Event) {
      event.preventDefault()
      pending.current = event as InstallPrompt
    }
    function installed() {
      pending.current = null
      guide.current?.close()
      setHidden(true)
    }
    function sync() {
      setHidden(standalone())
    }
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', installed)
    display.addEventListener('change', sync)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', installed)
      display.removeEventListener('change', sync)
    }
  }, [])

  async function install() {
    const event = pending.current
    if (!event) {
      guide.current?.showModal()
      return
    }
    pending.current = null
    setBusy(true)
    try {
      await event.prompt()
      if ((await event.userChoice).outcome === 'accepted') setHidden(true)
    } catch {
      guide.current?.showModal()
    } finally {
      setBusy(false)
    }
  }

  if (hidden) return null
  return <>
    <button className="install-app" aria-label="安装 App" title="安装 App" disabled={busy} onClick={install}>
      <Download/><span>安装 App</span>
    </button>
    <dialog className="install-guide" ref={guide} aria-labelledby="install-title"
      onClick={event => { if (event.target === event.currentTarget) guide.current?.close() }}>
      <div>
        <h2 id="install-title"><Download/>安装 PowerLab
          <button className="icon ml-auto" aria-label="关闭安装说明" onClick={() => guide.current?.close()}><X/></button>
        </h2>
        <ol>
          <li>{ios ? <Share/> : <Ellipsis/>}{ios ? '1. 点击浏览器底部的分享图标' : '1. 打开浏览器菜单'}</li>
          <li><PlusSquare/>{ios ? '2. 选择「添加到主屏幕」' : '2. 选择「安装应用」或「添加到主屏幕」'}</li>
        </ol>
        <small>首次联网加载完成后，即可离线使用实验室。</small>
      </div>
    </dialog>
  </>
}
