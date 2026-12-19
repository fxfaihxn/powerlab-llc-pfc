// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {InstallPwaButton} from './InstallPwaButton'

beforeEach(()=>{
  vi.stubGlobal('matchMedia',()=>Object.assign(new EventTarget(),{matches:false}))
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  HTMLDialogElement.prototype.close=function(){this.open=false}
})
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.unstubAllEnvs()})

function openPanel(){
  render(<InstallPwaButton/>)
  fireEvent.click(screen.getByRole('button',{name:'安装到本地'}))
  return screen.getByRole('dialog',{name:'安装 PowerLab'})
}

it('offers a relative download and browser guidance without a native prompt',()=>{
  const panel=openPanel()
  expect(panel.textContent).toContain('地址栏右侧')
  const link=screen.getByRole('link',{name:/下载离线单文件版/})
  expect(link.getAttribute('href')).toBe('./PowerLab-v7.0-offline.html')
  expect(link.getAttribute('download')).toBe('PowerLab-v7.0-offline.html')
  fireEvent.click(screen.getByRole('button',{name:'关闭安装说明'}))
  expect(screen.queryByRole('dialog')).toBeNull()
})

function readyPrompt(){
  const prompt=vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('__pwaPrompt',{prompt,userChoice:Promise.resolve({outcome:'dismissed'})})
  return prompt
}

it.each(['before mount','while open'])('uses a prompt received %s once and keeps download available after dismissal',async timing=>{
  if(timing==='while open')openPanel()
  const prompt=readyPrompt()
  if(timing==='before mount')openPanel()
  else fireEvent(window,new Event('pwa-prompt-ready'))
  fireEvent.click(screen.getByRole('button',{name:'立即安装'}))
  expect(prompt).toHaveBeenCalledOnce()
  await waitFor(()=>expect(screen.queryByText('立即安装')).toBeNull())
  expect(screen.getByRole('link')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'关闭安装说明'}))
  fireEvent.click(screen.getByRole('button',{name:'安装到本地'}))
  expect(screen.queryByText('立即安装')).toBeNull()
})

it('falls back to manual installation if the browser revokes the prompt',async()=>{
  readyPrompt().mockRejectedValue(new Error('expired'))
  openPanel()
  fireEvent.click(screen.getByText('立即安装'))
  expect(await screen.findByText(/地址栏右侧/)).toBeTruthy()
})

it('hides the whole panel when installation completes',()=>{
  openPanel()
  fireEvent(window,new Event('appinstalled'))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByText('安装到本地')).toBeNull()
})

it.each(['standalone','file:','installed'])('skips registration and the button in %s mode',mode=>{
  vi.stubEnv('PROD',true)
  const register=vi.fn()
  vi.stubGlobal('navigator',{serviceWorker:{register}})
  if(mode==='standalone')vi.stubGlobal('matchMedia',()=>Object.assign(new EventTarget(),{matches:true}))
  if(mode==='file:')vi.stubGlobal('location',{protocol:'file:'})
  if(mode==='installed')vi.stubGlobal('__pwaInstalled',true)
  render(<InstallPwaButton/>)
  expect(screen.queryByRole('button')).toBeNull()
  expect(register).not.toHaveBeenCalled()
})

it('counts only the active app precache and rechecks it after a refresh',async()=>{
  const scope=new URL('./',location.href).href, name='workbox-precache-v2-'+scope
  const items=['index.html?__WB_REVISION__=1','assets/app.js','assets/app.css']
  const update=vi.fn(async()=>{items.push('assets/font.woff2')})
  const registration={scope,active:{},update}
  vi.stubGlobal('navigator',{onLine:true,serviceWorker:Object.assign(new EventTarget(),{getRegistration:async()=>registration})})
  vi.stubGlobal('caches',{keys:async()=>[name+'other/',name],open:async(key:string)=>({
    keys:async()=>key===name?items.map(path=>({url:scope+path})):[]
  })})
  openPanel()
  expect(await screen.findByText(/离线缓存已就绪 · 已缓存 3 项/)).toBeTruthy()
  fireEvent.click(screen.getByText('刷新缓存'))
  expect(await screen.findByText(/已缓存 4 项/)).toBeTruthy()
  expect(update).toHaveBeenCalledOnce()
})

it('keeps the download available if Cache Storage is blocked',async()=>{
  const scope=new URL('./',location.href).href
  vi.stubGlobal('navigator',{serviceWorker:{getRegistration:async()=>({scope,active:{}})}})
  vi.stubGlobal('caches',{keys:async()=>{throw new DOMException('blocked','SecurityError')}})
  openPanel()
  expect(await screen.findByText('无法读取离线缓存')).toBeTruthy()
  expect(screen.getByRole('link')).toBeTruthy()
})

it('does not report an incomplete app shell as ready',async()=>{
  const scope=new URL('./',location.href).href
  vi.stubGlobal('navigator',{serviceWorker:{getRegistration:async()=>({scope,active:{}})}})
  vi.stubGlobal('caches',{keys:async()=>['workbox-precache-v2-'+scope],open:async()=>({
    keys:async()=>[{url:scope+'index.html'}]
  })})
  openPanel()
  expect(await screen.findByText('离线缓存尚未就绪')).toBeTruthy()
})

it('skips updating the worker when offline',async()=>{
  const update=vi.fn(),scope=new URL('./',location.href).href
  vi.stubGlobal('navigator',{onLine:false,serviceWorker:{getRegistration:async()=>({scope,active:{},update})}})
  openPanel()
  fireEvent.click(screen.getByText('刷新缓存'))
  expect(await screen.findByText('请联网后刷新缓存')).toBeTruthy()
  expect(update).not.toHaveBeenCalled()
})
