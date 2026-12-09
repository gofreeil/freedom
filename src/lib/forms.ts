// ============================================================
// עזרי "טפסים סלחניים" — משותפים לדפדפן ולשרת.
//
// הרקע (index.gofreeil.com, 2026-12): שדה אופציונלי אחד ארוך מ-255 תווים הפיל
// הגשה שלמה ב-500 גנרי, ההודעה נכתבה מחוץ למסך, ובדפדפני-פנים של וואטסאפ/טלגרם
// בועת ה-`required` של הדפדפן לא מוצגת — "לחצתי ולא קרה כלום".
//
// הכללים (C:\Users\User\.claude\patterns\forgiving-forms.md):
//   • קלט לא חוקי באופציונלי לא חוסם: מתאימים ושומרים (clip / normalizeLink).
//   • לא מסתמכים על בועת הדפדפן: `novalidate` + invalidFields() + תיבת משוב
//     ליד הכפתור + גלילה אליה (showFeedback).
//   • שגיאת רשת לא מציגה "Failed to fetch" באנגלית (failureText).
// ============================================================

/** עמודת string ב-Strapi מוגבלת ל-255 תווים; ערך ארוך יותר = 500 ולא הודעה */
export const STRING_MAX = 255;

/** מחרוזת נקייה וחתוכה לאורך המותר */
export function clip(v: unknown, max = STRING_MAX): string {
	return String(v ?? '')
		.trim()
		.slice(0, max);
}

/**
 * קישור אופציונלי → כתובת http(s) תקינה שנכנסת באורך המותר, או '' אם אי אפשר.
 *   • טקסט מודבק (הודעה שלמה): מחלצים ממנו את ה-URL עצמו.
 *   • דומיין חשוף ("example.com/page"): מוסיפים https://.
 *   • עדיין ארוך מדי: בלי ?query/#hash; ואם גם זה ארוך — לא שומרים (ושומרים את השאר).
 */
export function normalizeLink(raw: unknown, max = STRING_MAX): string {
	const v = String(raw ?? '').trim();
	if (!v) return '';
	let url = v.match(/https?:\/\/\S+/i)?.[0] ?? '';
	if (!url) {
		const bare = v.match(/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]\S*)?$/i)?.[0];
		url = bare ? `https://${bare}` : '';
	}
	if (url.length > max) url = url.split(/[?#]/)[0];
	return url && url.length <= max ? url : '';
}

// ── דפדפן ────────────────────────────────────────────────────

/** מה מציגים כש-fetch לא הגיע לשרת בכלל (רשת, timeout) */
export const NETWORK_MSG =
	'הבקשה לא הגיעה לשרת (בעיית אינטרנט, או שהשרת לא ענה). מה שמילאתם נשמר בטופס — נסו שוב בעוד רגע.';

/** כשל רשת / timeout של fetch (TypeError — "Failed to fetch" / "Load failed" — או Abort/Timeout) */
export function isNetworkError(e: unknown): boolean {
	const timeout = e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError');
	return e instanceof TypeError || timeout;
}

/**
 * טקסט שגיאה למשתמש מתוך חריגה שנזרקה סביב fetch. כשל רשת זורק TypeError
 * ("Failed to fetch" / "Load failed") — אותו לא מציגים באנגלית. הודעות שהשרת
 * שלח (בעברית) עוברות כמו שהן; כל השאר מקבל את ברירת המחדל שמסבירה מה לעשות.
 */
export function failureText(e: unknown, fallback: string): string {
	if (isNetworkError(e)) return NETWORK_MSG;
	const m = e instanceof Error ? e.message : '';
	return /[\u0590-\u05FF]/.test(m) ? m : fallback;
}

export type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const tidy = (s: string) => {
	const t = s
		.replace(/\([^)]*\)/g, '')
		.replace(/[*:]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return t.length > 40 ? `${t.slice(0, 38)}…` : t;
};

/**
 * שם קצר של שדה להודעה "חסר למלא". לפי `names` (name → שם), אחר כך aria-label,
 * <label for>, label עוטף, placeholder.
 */
export function fieldLabel(el: FormField, names: Record<string, string> = {}): string {
	if (el.name && names[el.name]) return names[el.name];
	const aria = el.getAttribute('aria-label');
	if (aria) return tidy(aria);
	if (el.id) {
		const l = el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`);
		if (l?.textContent) return tidy(l.textContent);
	}
	const wrap = el.closest('label');
	if (wrap?.textContent && el.type !== 'checkbox') return tidy(wrap.textContent);
	return tidy(el.getAttribute('placeholder') ?? '') || 'שדה חובה';
}

/**
 * שדות הטופס שהדפדפן היה מסמן כלא תקינים — בלי הבועה שלו. שימו לב לסלקטור:
 * `:invalid` לבד תופס גם את ה-form וה-fieldset.
 */
export function invalidFields(form: HTMLFormElement | null | undefined): FormField[] {
	if (!form) return [];
	return [...form.querySelectorAll<FormField>('input:invalid, select:invalid, textarea:invalid')].filter(
		(el) => !el.disabled && !(el instanceof HTMLInputElement && el.type === 'hidden')
	);
}

/** רשימת "חסר למלא": שם השדה, ואם הוא מלא אבל לא תקין — גם למה */
export function describeInvalid(fields: FormField[], names: Record<string, string> = {}): string[] {
	const out = fields.map((el) => {
		const label = fieldLabel(el, names);
		const v = el.validity;
		if (v.valueMissing) return label;
		if (v.tooShort) return `${label} (לפחות ${el.getAttribute('minlength')} תווים)`;
		if (v.typeMismatch || v.patternMismatch) return `${label} (לא נראה תקין)`;
		return `${label} (ערך לא תקין)`;
	});
	return [...new Set(out)];
}

/** גולל אל תיבת המשוב שליד הכפתור (אחרי `await tick()`), ומתמקד בשדה הראשון הבעייתי */
export function showFeedback(id: string, focusEl?: FormField | null): void {
	document.getElementById(id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	focusEl?.focus({ preventScroll: true });
}

/** גולל אל אלמנט (למשל תיבת אישור תנאים) ומהבהב אותו, כדי שהמשתמש יסמן אותו */
export function flashEl(el: Element | null | undefined): void {
	if (!el) return;
	el.scrollIntoView({ block: 'center', behavior: 'smooth' });
	el.classList.remove('attn-blink');
	void (el as HTMLElement).offsetWidth; // מאפס את האנימציה אם כבר רצה
	el.classList.add('attn-blink');
	setTimeout(() => el.classList.remove('attn-blink'), 3400);
}
