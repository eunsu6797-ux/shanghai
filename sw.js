// 넷이서 상하이: 인터넷이 없어도 페이지가 열리게 하는 일꾼.
// 페이지 뼈대(core)는 판이 바뀔 때마다 새로 받고, 지도 조각과 사진(files)은 한 번 받으면 계속 쓴다.
const V = '53db03e120';
const CORE = 'core-' + V, FILES = 'files-1';
const SHELL = ['./', 'leaflet/leaflet.min.js', 'leaflet/leaflet.min.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(SHELL.map(u => new Request(u, {cache: 'no-cache'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('core-') && k !== CORE).map(k => caches.delete(k))))
    // 예전 그림의 지도 조각(끝에 r이 안 붙은 폴더)은 휴대폰 자리만 차지하니 지운다
    .then(() => caches.open(FILES)).then(c => c.keys().then(rs => Promise.all(rs.filter(r => /\/tiles\/[ld]-?\d+[wq]?\//.test(r.url)).map(r => c.delete(r)))))
    .then(() => self.clients.claim()));
});

// 인터넷이 느리거나 막히면 오래 기다리지 않고 저장해 둔 것을 쓴다.
const timed = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const path = u.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (r.mode === 'navigate' || path === '' || path === 'index.html') {
    // 페이지: 새 판을 먼저 받아 보고, 4초 안에 안 오면 저장해 둔 판
    e.respondWith(timed(fetch(r, {cache: 'no-cache'}), 4000)
      .then(res => { if (res.ok) { const c = res.clone(); caches.open(CORE).then(k => k.put('./', c)); } return res; })
      .catch(() => caches.match('./', {cacheName: CORE}).then(res => res || caches.match('./'))));
    return;
  }
  if (path.startsWith('tiles/') || path.startsWith('photos/')) {
    // 지도 조각과 사진: 저장해 둔 것 먼저, 없으면 받아서 저장
    e.respondWith(caches.open(FILES).then(async c => {
      const hit = await c.match(r, {ignoreSearch: true});
      if (hit) return hit;
      try {
        const res = await fetch(r);
        if (res.ok) c.put(r, res.clone());
        return res;
      } catch (err) {
        // 인터넷이 없을 때, 밝은 지도와 어두운 지도 중 저장된 쪽이라도 보여 준다
        const m = path.match(/^tiles\/([ld])(-?\d+r?\/.*)$/);
        const other = m && await c.match(new URL('tiles/' + (m[1] === 'l' ? 'd' : 'l') + m[2], self.registration.scope).href);
        return other || new Response('', {status: 504});
      }
    }));
    return;
  }
  // 나머지(지도 그리는 코드, 아이콘): 저장해 둔 것 먼저
  e.respondWith(caches.match(r, {ignoreSearch: true}).then(hit => hit || fetch(r)));
});
