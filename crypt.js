// Shared by the lock screen and the service worker. The password itself is never stored, only a key the browser won't give back.
const MC = (() => {
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('master-caster-lock', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const run = async (mode, fn) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('k', mode), q = fn(t.objectStore('k')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  return {
    load: () => run('readonly', (s) => s.get('key')),
    save: (k) => run('readwrite', (s) => s.put(k, 'key')),
    forget: () => run('readwrite', (s) => s.delete('key')),
    async derive(password, { salt, rounds }) {
      const text = new TextEncoder().encode(password.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const base = await crypto.subtle.importKey('raw', text, 'PBKDF2', false, ['deriveKey']);
      return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salt), (c) => c.charCodeAt(0)), iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    },
    // file = 12 byte nonce, then AES-GCM of the gzipped content
    async open(key, box) {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(box, 0, 12) }, key, new Uint8Array(box, 12));
      return new Response(new Response(plain).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    },
  };
})();
