/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, matchPrecache, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: PrecacheEntry[] }

void self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()

// Register before precaching so / and /index.html never take the cache-first route.
registerRoute(new NavigationRoute(async ({request}) => {
  try {
    const response = await fetch(request, {cache:'no-store'})
    if (response.status < 500) return response
    return await matchPrecache('/index.html') ?? response
  } catch {
    return await matchPrecache('/index.html') ?? Response.error()
  }
}))

precacheAndRoute(self.__WB_MANIFEST)
