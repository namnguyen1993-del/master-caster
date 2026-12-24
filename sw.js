// Serves play/ by unscrambling files from data/ with the key the lock screen saved.
importScripts('crypt.js');
const SHELL = 'mc-shell', DATA = 'mc-data', ROOT = new URL('./', self.location).href;
const FILES = ['./', 'crypt.js', 'lock.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// newest from the network, the saved copy when offline or slow
async function fresh(cacheName, req, wait = 5000) {
  const c = await caches.open(cacheName), stop = new AbortController(), t = setTimeout(() => stop.abort(), wait);
  try { const r = await fetch(req, { cache: 'no-cache', signal: stop.signal }); if (!r.ok) throw new Error(r.status); await c.put(req, r.clone()); return r; }
  catch (err) { const old = await c.match(req); if (old) return old; throw err; }
  finally { clearTimeout(t); }
}

let map = null;
async function readMap(key, renew) {
  if (map && !renew) return map;
  const url = ROOT + 'data/index.bin', c = await caches.open(DATA);
  const res = (!renew && await c.match(url)) || await fresh(DATA, url);
  map = JSON.parse(new TextDecoder().decode(await MC.open(key, await res.arrayBuffer())));
  if (renew) { const keep = new Set([url, ...Object.values(map).map((f) => ROOT + 'data/' + f.f)]); for (const q of await c.keys()) if (!keep.has(q.url)) await c.delete(q); }
  return map;
}

async function play(path, isPage) {
  const key = await MC.load(); if (!key) return Response.redirect(ROOT);
  let m; try { m = await readMap(key, isPage); } catch (err) { if (err?.name !== 'OperationError') throw err; map = null; await MC.forget(); return Response.redirect(ROOT); }
  const f = m[path || 'index.html']; if (!f) return new Response('Not found', { status: 404 });
  const url = ROOT + 'data/' + f.f, c = await caches.open(DATA);
  let res = await c.match(url);
  if (!res) { res = await fetch(url); if (!res.ok) return new Response('Missing', { status: 502 }); try { await c.put(url, res.clone()); } catch { /* storage full: play on without saving it */ } }
  const body = await MC.open(key, await res.arrayBuffer());
  return new Response(body, { headers: { 'content-type': f.t, 'content-length': String(body.byteLength), 'cache-control': 'no-store' } });
}

self.addEventListener('fetch', (e) => {
  const url = e.request.url.split(/[?#]/)[0]; if (e.request.method !== 'GET' || !url.startsWith(ROOT)) return;
  const path = url.slice(ROOT.length);
  if (path.startsWith('play/')) e.respondWith(play(decodeURIComponent(path.slice(5)), e.request.mode === 'navigate'));
  else if (!path.startsWith('data/')) e.respondWith(fresh(SHELL, url));
});
