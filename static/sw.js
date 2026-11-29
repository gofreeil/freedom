// Service Worker — יוצאים לחירות (PWA + התראות אדמינים)
const CACHE_NAME = 'freedom-pwa-v1';
const STATIC_ASSETS = [
	'/icons/icon-192.png',
	'/icons/icon-512.png',
	'/apple-touch-icon.png',
	'/favicon.ico'
];

const OFFLINE_HTML = `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>אין חיבור לרשת | יוצאים לחירות</title>
  <style>
    body { margin: 0; min-height: 100dvh; display: grid; place-items: center; background: #04150d; color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; text-align: center; padding: 1.5rem; }
    .card { max-width: 360px; background: rgba(15, 22, 38, 0.85); border: 1px solid rgba(255,255,255,0.12); border-radius: 1rem; padding: 1.5rem; }
    h1 { margin: 0 0 .5rem; font-size: 1.25rem; }
    p { margin: 0 0 1rem; color: #cbd5e1; font-size: .95rem; }
    button { background: linear-gradient(135deg, #4f46e5, #7c3aed); color: #fff; border: 0; border-radius: .75rem; padding: .6rem 1.25rem; font-weight: 700; cursor: pointer; font-size: .95rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>אין חיבור לאינטרנט</h1>
    <p>בדקו את החיבור ונסו שוב כדי לטעון את יוצאים לחירות.</p>
    <button onclick="location.reload()">נסה שוב</button>
  </div>
</body>
</html>`;

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE_NAME)
			.then((cache) => cache.addAll(STATIC_ASSETS).catch(() => {}))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
			)
			.then(() => self.clients.claim())
	);
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;

	const url = new URL(req.url);
	if (url.origin !== self.location.origin) return;

	// לא מיירטים API, אימות או קבצי build של SvelteKit
	if (
		url.pathname.startsWith('/api/') ||
		url.pathname.startsWith('/auth/') ||
		url.pathname.startsWith('/_app/')
	) {
		return;
	}

	// ניווט: רשת תחילה, ובחוסר רשת מלא מחזירים דף אופליין נקי
	if (req.mode === 'navigate') {
		event.respondWith(
			fetch(req).catch(
				() =>
					new Response(OFFLINE_HTML, {
						status: 503,
						headers: { 'Content-Type': 'text/html; charset=utf-8' }
					})
			)
		);
		return;
	}

	// אייקונים ופונטים: Cache-first עם עדכון ברקע
	if (url.pathname.startsWith('/icons/') || url.pathname.startsWith('/fonts/')) {
		event.respondWith(
			caches.match(req).then((cached) => {
				if (cached) return cached;
				return fetch(req).then((res) => {
					if (res && res.ok) {
						const copy = res.clone();
						caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
					}
					return res;
				});
			})
		);
	}
});

// תמיכה בהתראות Push מהשרת (לעתיד) והודעות מהאפליקציה לאדמינים
self.addEventListener('push', (event) => {
	let data = {};
	try {
		data = event.data ? event.data.json() : {};
	} catch {
		data = { body: event.data ? event.data.text() : '' };
	}
	const title = data.title || 'יוצאים לחירות — התראת צוות';
	const options = {
		body: data.body || 'יש עדכון חדש בלוח הניהול',
		icon: '/icons/icon-192.png',
		badge: '/icons/icon-192.png',
		tag: data.tag || 'freedom-admin',
		dir: 'rtl',
		lang: 'he',
		data: { url: data.url || '/admin' }
	};
	event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('message', (event) => {
	const msg = event.data;
	if (!msg || msg.type !== 'SHOW_NOTIFICATION') return;
	const title = msg.title || 'יוצאים לחירות — התראת צוות';
	const options = {
		body: msg.body || '',
		icon: '/icons/icon-192.png',
		badge: '/icons/icon-192.png',
		tag: msg.tag || 'freedom-admin',
		renotify: true,
		dir: 'rtl',
		lang: 'he',
		data: { url: msg.url || '/admin' }
	};
	event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const targetUrl = (event.notification.data && event.notification.data.url) || '/admin';
	event.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
			for (const client of clients) {
				if ('focus' in client) {
					const u = new URL(client.url);
					if (u.origin === self.location.origin) {
						if ('navigate' in client) {
							return client.navigate(targetUrl).then((c) => (c ? c.focus() : client.focus()));
						}
						return client.focus();
					}
				}
			}
			if (self.clients.openWindow) {
				return self.clients.openWindow(targetUrl);
			}
		})
	);
});
