/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: PrecacheEntry[] }

void self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()

const offlinePage = new URL('./index.html', self.location.href).href

// Register before precaching so navigations stay network-first.
registerRoute(new NavigationRoute(async ({request}) => {
  try {
    const response = await fetch(request, {cache:'no-store'})
    if (response.status < 500) return response
    return await matchPrecache(offlinePage) ?? response
  } catch {
    return await matchPrecache(offlinePage) ?? Response.error()
  }
}))

precacheAndRoute(self.__WB_MANIFEST)
