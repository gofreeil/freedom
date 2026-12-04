export interface TvLiveStream {
	title: string;
	embedUrl: string;
	watchUrl: string;
	posterUrl: string;
}

interface AVideoLiveApp {
	title?: string;
	href?: string;
	link?: string;
	embed?: string;
	embedlink?: string;
	poster?: string;
	posterURL?: string;
	img?: string;
	photo?: string;
	html?: string;
	htmlExtra?: string;
	comingsoon?: boolean | number;
	isPrivate?: boolean;
	expires?: number;
}

const TV_BASE = 'https://tv.gofreeil.com';
const STATS_URL = `${TV_BASE}/plugin/Live/stats.json.php?Menu`;
const CACHE_TTL_MS = 15_000;
const FETCH_TIMEOUT_MS = 2_500;

let cachedAt = 0;
let cachedResult: TvLiveStream | null = null;

function collectApplications(payload: unknown): AVideoLiveApp[] {
	if (!payload || typeof payload !== 'object') return [];
	const list: AVideoLiveApp[] = [];
	const obj = payload as Record<string, unknown>;

	const pushApps = (apps: unknown) => {
		if (!apps) return;
		if (Array.isArray(apps)) {
			for (const item of apps) {
				if (item && typeof item === 'object') list.push(item as AVideoLiveApp);
			}
		} else if (typeof apps === 'object') {
			for (const item of Object.values(apps as Record<string, unknown>)) {
				if (item && typeof item === 'object') list.push(item as AVideoLiveApp);
			}
		}
	};

	pushApps(obj.applications);
	for (let i = 0; i < 10; i++) {
		const sub = obj[String(i)];
		if (!sub || typeof sub !== 'object') break;
		pushApps((sub as Record<string, unknown>).applications);
	}
	return list;
}

function withQueryParam(rawUrl: string, key: string, value: string): string {
	try {
		const u = new URL(rawUrl, TV_BASE);
		u.searchParams.set(key, value);
		return u.toString();
	} catch {
		const sep = rawUrl.includes('?') ? '&' : '?';
		return `${rawUrl}${sep}${key}=${encodeURIComponent(value)}`;
	}
}

function extractImgFromHtml(html?: string): string | null {
	if (!html) return null;
	const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
	if (!match?.[1]) return null;
	try {
		return new URL(match[1], TV_BASE).toString();
	} catch {
		return null;
	}
}

export async function getFreedomTvLiveStream(): Promise<TvLiveStream | null> {
	const now = Date.now();
	if (now - cachedAt < CACHE_TTL_MS) {
		return cachedResult;
	}

	try {
		const res = await fetch(STATS_URL, {
			headers: {
				Referer: `${TV_BASE}/`,
				Accept: 'application/json'
			},
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
		});
		if (!res.ok) {
			cachedAt = now;
			cachedResult = null;
			return null;
		}

		const data = (await res.json()) as unknown;
		const apps = collectApplications(data);
		const nowSec = Math.floor(now / 1000);

		const match = apps.find((app) => {
			if (!app || app.comingsoon || app.isPrivate) return false;
			if (app.expires && app.expires < nowSec) return false;
			const title = (app.title ?? '').trim();
			if (!title || /Restream test/i.test(title)) return false;
			return title.includes('שידור חי');
		});

		if (!match) {
			cachedAt = now;
			cachedResult = null;
			return null;
		}

		const watchUrl = match.href || match.link || TV_BASE;
		const baseEmbed = match.embed || match.embedlink || withQueryParam(watchUrl, 'embed', '1');
		const embedUrl = withQueryParam(baseEmbed, 'autoplay', '1');
		const posterUrl =
			match.poster ||
			match.posterURL ||
			match.img ||
			extractImgFromHtml(match.htmlExtra) ||
			extractImgFromHtml(match.html) ||
			match.photo ||
			`${TV_BASE}/videos/video_261203202825_v0908/video_261203202825_v0908.jpg`;

		cachedAt = now;
		cachedResult = {
			title: (match.title ?? 'שידור חי').trim(),
			embedUrl,
			watchUrl,
			posterUrl
		};
		return cachedResult;
	} catch {
		cachedAt = now;
		cachedResult = null;
		return null;
	}
}
