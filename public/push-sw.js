/* BSG Orga – Push-Benachrichtigungen im Service Worker
   Wird vom generierten Service Worker per importScripts geladen (siehe vite.config.js). */

const VIBRATE = {
  urgent: [400, 120, 400, 120, 400, 120, 800], // 🚨🚨🚨
  medium: [250, 120, 250],
  normal: undefined,
}

self.addEventListener('push', (event) => {
  let d = {}
  try {
    d = event.data ? event.data.json() : {}
  } catch {
    d = { body: event.data ? event.data.text() : '' }
  }
  const level = d.level || 'normal'
  event.waitUntil(
    self.registration.showNotification(d.title || 'BSG Orga', {
      body: d.body || '',
      icon: 'pwa-192x192.png',
      tag: d.tag || undefined,
      renotify: Boolean(d.tag),
      // Ganz dringende Anfragen bleiben stehen, bis man draufgeht
      requireInteraction: level === 'urgent',
      vibrate: VIBRATE[level],
      timestamp: Date.now(),
      data: { url: d.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const scope = self.registration.scope
  const target = scope + '#' + (event.notification.data?.url || '/')
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of list) {
      if (client.url.startsWith(scope)) {
        await client.focus()
        if ('navigate' in client) await client.navigate(target).catch(() => {})
        return
      }
    }
    await self.clients.openWindow(target)
  })())
})
