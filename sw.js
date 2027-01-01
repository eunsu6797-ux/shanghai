// 넷이서 상하이: 인터넷이 없어도 페이지가 열리게 하는 일꾼.
// 페이지는 저장해 둔 것을 바로 띄운다(신호가 약하면 새 판을 기다리느라 5~20초씩 빈 화면이었다). 새 판은 이 파일이 바뀐 것을 브라우저가 알아채고
// 뒤에서 통째로 받는다. 다 받아서 V(페이지 글자로 만든 번호)와 맞을 때만 바꿔 끼운다. 덜 온 것이나 옛것, 와이파이 로그인 화면은 저장되지 않는다.
// 페이지 뼈대(core)는 판이 바뀔 때마다 새로 받고, 지도 자료와 사진(files)은 한 번 받으면 계속 쓴다.
const V = 'f6e902b2f9';
const CORE = 'core-' + V, FILES = 'files-1';
const SHELL = ['leaflet/leaflet.min.js', 'leaflet/leaflet.min.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

async function pageIn(c) {
  const res = await fetch('./?v=' + V, {cache: 'no-cache'}); if (!res.ok) throw new Error(res.status);
  const b = await res.arrayBuffer(), h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].map(x => x.toString(16).padStart(2, '0')).join('');
  if (!h.startsWith(V)) throw new Error('other version'); // 아직 옛 판이 온다. 다음에 열 때 다시 받는다
  await c.put('./', new Response(b, {headers: {'Content-Type': 'text/html; charset=utf-8'}}));
}
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => Promise.all([pageIn(c), c.addAll(SHELL.map(u => new Request(u, {cache: 'no-cache'})))])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('core-') && k !== CORE).map(k => caches.delete(k))))
    // 이제 안 쓰는 어두운 지도(d)와 예전 그림의 지도 조각(끝이 s가 아닌 폴더)은 휴대폰 자리만 차지하니 지운다. 같은 이름으로 바꾼 사진(2026-12-31 리바이셰)도 지워야 새 사진을 받는다
    .then(() => caches.open(FILES)).then(c => c.keys().then(rs => Promise.all(rs.filter(r => /\/tiles\/(d|l-?\d+[wqr]?\/)|\/photos\/[mf]_libaixie\.jpg/.test(r.url)).map(r => c.delete(r)))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  const path = u.pathname.slice(new URL(self.registration.scope).pathname.length);
  const page = () => caches.match('./', {cacheName: CORE}).then(res => res || caches.match('./'));
  if (path === '' || path === 'index.html') {
    // 페이지: 저장해 둔 판을 바로. 없을 때만 받는다
    e.respondWith(page().then(res => res || fetch(r)));
    return;
  }
  if (path.startsWith('video/')) return; // 영상은 누른 사람만 바로 받는다(조각으로 나눠 받아야 해서 저장해 둔 것을 쓰지 않는다)
  if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(async err => await page() || Promise.reject(err))); return; }
  if (path.startsWith('tiles/') || path.startsWith('photos/')) {
    // 지도 자료와 사진: 저장해 둔 것 먼저, 없으면 받아서 저장
    e.respondWith(caches.open(FILES).then(async c => {
      const hit = await c.match(r, {ignoreSearch: true});
      if (hit) return hit;
      try {
        const res = await fetch(r);
        if (res.ok) c.put(r, res.clone());
        return res;
      } catch { return new Response('', {status: 504}); }
    }));
    return;
  }
  // 나머지(지도 그리는 코드, 아이콘): 저장해 둔 것 먼저
  e.respondWith(caches.match(r, {ignoreSearch: true}).then(hit => hit || fetch(r)));
});
