// ============================================================
// pwa.svelte.ts — ניהול התקנת האפליקציה (PWA) והתראות אדמינים
//   1. רישום Service Worker (/sw.js)
//   2. לכידת beforeinstallprompt + זיהוי פלטפורמה (iOS / Android / Desktop)
//   3. התראות לאדמינים: ספירת משימות/דיווחים חדשים, App Badge על אייקון האפליקציה,
//      והתראות מערכת (OS Notifications) דרך ה-Service Worker.
// ============================================================
import { normalizeBoard, type BoardTask } from '$lib/teamBoard';

interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PlatformKind = 'ios' | 'android' | 'desktop';
export type NotifPermission = NotificationPermission | 'unsupported';

const NOTIF_PREF_KEY = 'freedom:admin_notif_enabled';
const POLL_INTERVAL_MS = 45_000;

class PwaManager {
	canInstallPrompt = $state(false);
	isStandalone = $state(false);
	isInstalled = $state(false);
	showInstallHelp = $state(false);
	platform = $state<PlatformKind>('desktop');
	browserHint = $state<'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'other'>('other');

	// מצב התראות לאדמינים
	adminUnreadCount = $state(0);
	notifPermission = $state<NotifPermission>('unsupported');
	notifEnabled = $state(true);

	#deferredPrompt: BeforeInstallPromptEvent | null = null;
	#swReg: ServiceWorkerRegistration | null = null;
	#initialized = false;
	#pollTimer: ReturnType<typeof setInterval> | undefined;
	#canManage = false;

	init() {
		if (this.#initialized || typeof window === 'undefined') return;
		this.#initialized = true;

		this.#detectPlatform();
		this.#updateStandalone();

		const mq = window.matchMedia?.('(display-mode: standalone)');
		mq?.addEventListener?.('change', () => this.#updateStandalone());

		window.addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault();
			this.#deferredPrompt = e as BeforeInstallPromptEvent;
			this.canInstallPrompt = true;
		});

		window.addEventListener('appinstalled', () => {
			this.#deferredPrompt = null;
			this.canInstallPrompt = false;
			this.isInstalled = true;
			this.showInstallHelp = false;
		});

		if ('Notification' in window) {
			this.notifPermission = Notification.permission;
		}
		try {
			const saved = localStorage.getItem(NOTIF_PREF_KEY);
			if (saved === '0') this.notifEnabled = false;
		} catch {}

		if ('serviceWorker' in navigator) {
			navigator.serviceWorker
				.register('/sw.js', { scope: '/' })
				.then((reg) => {
					this.#swReg = reg;
				})
				.catch(() => {});
		}
	}

	#detectPlatform() {
		const ua = navigator.userAgent || '';
		const isIOS =
			/iPad|iPhone|iPod/.test(ua) ||
			(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
		const isAndroid = /Android/i.test(ua);

		this.platform = isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';

		if (/SamsungBrowser/i.test(ua)) this.browserHint = 'samsung';
		else if (/Edg/i.test(ua)) this.browserHint = 'edge';
		else if (/Firefox|FxiOS/i.test(ua)) this.browserHint = 'firefox';
		else if (/CriOS|Chrome/i.test(ua)) this.browserHint = 'chrome';
		else if (/Safari/i.test(ua)) this.browserHint = 'safari';
		else this.browserHint = 'other';
	}

	#updateStandalone() {
		const nav = navigator as Navigator & { standalone?: boolean };
		const standalone =
			Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches) ||
			Boolean(nav.standalone);
		this.isStandalone = standalone;
		if (standalone) this.isInstalled = true;
	}

	async triggerInstall(): Promise<void> {
		if (this.#deferredPrompt) {
			try {
				await this.#deferredPrompt.prompt();
				const { outcome } = await this.#deferredPrompt.userChoice;
				if (outcome === 'accepted') {
					this.isInstalled = true;
					this.canInstallPrompt = false;
					this.#deferredPrompt = null;
					return;
				}
			} catch {
				// fallback להוראות ידניות
			}
		}
		this.showInstallHelp = true;
	}

	closeInstallHelp() {
		this.showInstallHelp = false;
	}

	// ── התראות אדמינים ──

	setAdminMode(canManage: boolean) {
		if (typeof window === 'undefined') return;
		this.#canManage = canManage;

		if (this.#pollTimer) {
			clearInterval(this.#pollTimer);
			this.#pollTimer = undefined;
		}

		if (!canManage) {
			this.adminUnreadCount = 0;
			this.#updateAppBadge(0);
			return;
		}

		void this.checkAdminNotifications();
		this.#pollTimer = setInterval(() => {
			if (document.visibilityState === 'visible' && this.#canManage) {
				void this.checkAdminNotifications();
			}
		}, POLL_INTERVAL_MS);
	}

	/** לאן ההתראה לוקחת: ישר לפריט החדש ביותר, לא רק לראש /admin */
	adminUnreadUrl = $state('/admin');

	syncUnreadCount(count: number, url = '/admin') {
		this.adminUnreadCount = Math.max(0, count);
		this.adminUnreadUrl = url;
		this.#updateAppBadge(this.adminUnreadCount);
	}

	async requestAdminNotifications(): Promise<boolean> {
		if (typeof window === 'undefined' || !('Notification' in window)) {
			this.notifPermission = 'unsupported';
			return false;
		}

		let perm = Notification.permission;
		if (perm === 'default') {
			perm = await Notification.requestPermission();
		}
		this.notifPermission = perm;

		if (perm === 'granted') {
			this.notifEnabled = true;
			try {
				localStorage.setItem(NOTIF_PREF_KEY, '1');
			} catch {}
			await this.#showOsNotification(
				'התראות האדמינים הופעלו ✓',
				'מעכשיו תקבלו התראות על משימות ודיווחים חדשים ישירות לאפליקציה.',
				'/admin',
				'freedom-admin-welcome'
			);
			return true;
		}
		return false;
	}

	async toggleAdminNotifications(): Promise<void> {
		if (this.notifPermission !== 'granted') {
			await this.requestAdminNotifications();
			return;
		}
		this.notifEnabled = !this.notifEnabled;
		try {
			localStorage.setItem(NOTIF_PREF_KEY, this.notifEnabled ? '1' : '0');
		} catch {}
	}

	async checkAdminNotifications(): Promise<void> {
		if (!this.#canManage || typeof window === 'undefined') return;
		try {
			const res = await fetch('/api/team-board', { cache: 'no-store' });
			if (!res.ok) return;
			const json = (await res.json()) as {
				me?: { id: string };
				board?: unknown;
			};
			const meId = json.me?.id;
			if (!meId) return;

			const board = normalizeBoard(json.board);
			const seen = this.#readSeen(meId);

			const lastActivity = (task: BoardTask) => {
				let last = task.createdBy !== meId ? task.createdAt : '';
				for (const e of task.entries) if (e.by !== meId && e.at > last) last = e.at;
				return last;
			};

			const unreadTasks = board.tasks.filter((t) => {
				const last = lastActivity(t);
				return !!last && last > (seen.t[t.id] ?? seen.base);
			});

			const newReports = board.reports.filter(
				(r) => r.by !== meId && r.at > (seen.r || seen.base)
			);

			const total = unreadTasks.length + newReports.length;

			let newestAt = '';
			let sampleTitle = '';
			let targetUrl = '/admin';

			for (const t of unreadTasks) {
				const at = lastActivity(t);
				if (at > newestAt) {
					newestAt = at;
					sampleTitle = t.title;
					targetUrl = `/admin?task=${encodeURIComponent(t.id)}`;
				}
			}
			for (const r of newReports) {
				if (r.at > newestAt) {
					newestAt = r.at;
					sampleTitle = r.text.slice(0, 60);
					targetUrl = '/admin?tab=reports';
				}
			}

			this.syncUnreadCount(total, targetUrl);
			if (total === 0) return;

			// שולחים התראת מערכת רק על פריטים שטרם התרענו עליהם בדפדפן הזה
			const notifiedKey = `teamboard:last_notified:${meId}`;
			let lastNotified = '';
			try {
				lastNotified = localStorage.getItem(notifiedKey) ?? '';
			} catch {}

			if (newestAt && newestAt > lastNotified) {
				try {
					localStorage.setItem(notifiedKey, newestAt);
				} catch {}

				if (this.notifPermission === 'granted' && this.notifEnabled) {
					const title =
						total === 1
							? 'עדכון חדש לצוות — יוצאים לחירות'
							: `${total} עדכונים חדשים לצוות — יוצאים לחירות`;
					const body = sampleTitle || 'יש משימות או דיווחים שממתינים לך בלוח הניהול';
					await this.#showOsNotification(title, body, targetUrl, 'freedom-admin-board');
				}
			}
		} catch {
			// שגיאת רשת שקטה ברקע
		}
	}

	#readSeen(meId: string): { base: string; t: Record<string, string>; r: string } {
		const now = new Date().toISOString();
		try {
			const raw = JSON.parse(localStorage.getItem(`teamboard:seen:${meId}`) ?? 'null');
			if (raw && typeof raw.base === 'string') {
				return { base: raw.base, t: raw.t ?? {}, r: raw.r ?? raw.base };
			}
		} catch {}
		const fresh = { base: now, t: {}, r: now };
		try {
			localStorage.setItem(`teamboard:seen:${meId}`, JSON.stringify(fresh));
		} catch {}
		return fresh;
	}

	#updateAppBadge(count: number) {
		const nav = navigator as Navigator & {
			setAppBadge?: (contents?: number) => Promise<void>;
			clearAppBadge?: () => Promise<void>;
		};
		try {
			if (count > 0 && typeof nav.setAppBadge === 'function') {
				void nav.setAppBadge(count);
			} else if (count === 0 && typeof nav.clearAppBadge === 'function') {
				void nav.clearAppBadge();
			}
		} catch {}
	}

	async #showOsNotification(title: string, body: string, url: string, tag: string) {
		if (typeof window === 'undefined' || !('Notification' in window)) return;
		if (Notification.permission !== 'granted') return;

		try {
			const reg =
				this.#swReg ??
				('serviceWorker' in navigator ? await navigator.serviceWorker.ready : null);
			if (reg?.active) {
				reg.active.postMessage({ type: 'SHOW_NOTIFICATION', title, body, url, tag });
				return;
			}
			if (reg && typeof reg.showNotification === 'function') {
				await reg.showNotification(title, {
					body,
					icon: '/icons/icon-192.png',
					badge: '/icons/icon-192.png',
					tag,
					dir: 'rtl',
					lang: 'he',
					data: { url }
				});
				return;
			}
		} catch {}

		try {
			const n = new Notification(title, {
				body,
				icon: '/icons/icon-192.png',
				tag,
				dir: 'rtl',
				lang: 'he'
			});
			n.onclick = () => {
				window.focus();
				window.location.href = url;
			};
		} catch {}
	}
}

export const pwa = new PwaManager();
