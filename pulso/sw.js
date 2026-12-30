// Guarda la "cáscara" para que la app abra aunque la señal tarde; los datos siempre vienen de la app.
const CACHE = 'pulso-app-v6';
const ARCHIVOS = ['./', 'index.html', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png', 'icono-maskable-512.png', 'icono-apple-180.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pulso-app-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

// Avisos: el servidor manda un push vacío (sin datos); acá se le piden a la app los avisos nuevos, con la clave que
// dejó la página al activarlos, y se muestran. Sin señal queda uno genérico para que abran la app.
const CACHE_AV = 'avisos-pulso', NOMBRE_AV = 'Pulso App', CONF_AV = new URL('avisos-conf', self.location.href).href;
const leerConf = () => caches.open(CACHE_AV).then((c) => c.match(CONF_AV)).then((r) => (r ? r.json() : {})).catch(() => ({}));
const guardarConf = (v) => caches.open(CACHE_AV).then((c) => c.put(CONF_AV, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } })));
const mostrar = (a) => self.registration.showNotification(a.t || NOMBRE_AV, { body: a.x || '', icon: 'icono-192.png', tag: 'aviso-' + a.n, timestamp: a.c || Date.now() });
self.addEventListener('push', (e) => e.waitUntil((async () => {
  // Primero mostramos algo ya: en iPhone el service worker puede cortarse si espera una consulta lenta.
  await self.registration.showNotification(NOMBRE_AV, { body: 'Tenés una novedad en Pulso. Tocá para verla.', icon: 'icono-192.png', tag: 'avisos' });
  const conf = await leerConf();
  let nuevos = null;
  if (conf.app && conf.clave) {
    try {
      const r = await fetch('https://script.google.com/macros/s/' + encodeURIComponent(conf.app) + '/exec', { method: 'POST', body: JSON.stringify({ accion: 'avisos', clave: conf.clave, desde: conf.visto || 0 }) });
      const j = await r.json();
      if (Array.isArray(j.avisos)) nuevos = j.avisos.filter((a) => a && a.n > (conf.visto || 0));
    } catch (err) { /* sin señal */ }
  }
  const cerrarGenerica = async () => { try { const ns = await self.registration.getNotifications({ tag: 'avisos' }); ns.forEach((n) => n.close()); } catch (err) { } };
  if (nuevos && nuevos.length) {
    conf.visto = Math.max.apply(null, nuevos.map((a) => a.n));
    conf.ultimo = nuevos[nuevos.length - 1];
    await guardarConf(conf);
    await cerrarGenerica();
    return Promise.all(nuevos.slice(-3).map(mostrar));
  }
  // Dos avisos casi juntos: el primero ya trajo los dos. Se vuelve a poner el último (mismo tag: lo reemplaza).
  if (nuevos && conf.ultimo) { await cerrarGenerica(); return mostrar(conf.ultimo); }
  // Si no se pudo consultar, queda la notificación genérica de arriba.
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((x) => x.url.indexOf(self.registration.scope) === 0);
    return w ? w.focus() : self.clients.openWindow('./');
  }));
});
