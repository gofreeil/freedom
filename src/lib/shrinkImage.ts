// ============================================================
// הקטנה אוטומטית של תמונה לפני שמירה/העלאה — בדפדפן, בלי לשאול את המשתמש.
// (הועתק מאתר index — `src/lib/shrinkImage.js`, טפסים סלחניים.)
//
// למה: תמונת טלפון שוקלת 4-8MB. בלי הקטנה אי אפשר לשמור אותה ב-localStorage
// (מכסה ~5MB), והשרת (Vercel) חותך בקשה מעל ~4.5MB בלי הודעה ברורה. כל קובץ שמעל
// היעד כאן מוקטן (רזולוציה, ואם צריך גם איכות) עד שהוא קטן מהיעד.
//
// מה לא נוגעים בו (עובר כמו שהוא): קבצים שכבר קטנים, GIF (אנימציה), SVG, ופורמט
// שהדפדפן לא יודע לפענח (למשל HEIC).
// ============================================================

/** יעד לכל קובץ */
export const TARGET_BYTES = 700 * 1024;
const MAX_SIDES = [1800, 1400, 1100, 800, 600];
const QUALITIES = [0.86, 0.74, 0.62];

const toBlob = (canvas: HTMLCanvasElement, type: string, q?: number) =>
	new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));

async function decode(file: File): Promise<ImageBitmap | null> {
	try {
		return await createImageBitmap(file, { imageOrientation: 'from-image' });
	} catch {
		return null;
	}
}

function asFile(blob: Blob, orig: File): File {
	const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
	const base = orig.name.replace(/\.[^.]+$/, '') || 'image';
	return new File([blob], `${base}.${ext}`, { type: blob.type, lastModified: Date.now() });
}

/** מחזיר קובץ קטן מהיעד, או את הקובץ המקורי אם אין מה/איך להקטין */
export async function shrinkImage(file: File, targetBytes = TARGET_BYTES): Promise<File> {
	if (typeof document === 'undefined') return file;
	if (!file.type.startsWith('image/')) return file;
	if (file.size <= targetBytes) return file;
	if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file;

	const bmp = await decode(file);
	if (!bmp) return file;

	// PNG/WebP עלולים להכיל שקיפות (לוגו) — נשארים בפורמט שמחזיק אותה
	const keepsAlpha = file.type === 'image/png' || file.type === 'image/webp';
	let best: Blob | null = null;

	try {
		for (const side of MAX_SIDES) {
			const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.max(1, Math.round(bmp.width * scale));
			canvas.height = Math.max(1, Math.round(bmp.height * scale));
			const ctx = canvas.getContext('2d');
			if (!ctx) return file;
			if (!keepsAlpha) {
				ctx.fillStyle = '#fff';
				ctx.fillRect(0, 0, canvas.width, canvas.height);
			}
			ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);

			for (const q of QUALITIES) {
				const blob = await toBlob(canvas, keepsAlpha ? 'image/webp' : 'image/jpeg', q);
				if (!blob) continue;
				if (!best || blob.size < best.size) best = blob;
				if (blob.size <= targetBytes) return asFile(blob, file);
			}
			// דפדפן בלי קידוד WebP (סאפארי ישן) מחזיר PNG — מקטינים רק ברזולוציה
		}
	} finally {
		bmp.close?.();
	}
	// לא הגענו ליעד גם ברזולוציה הנמוכה — הכי קטן שיצא, אם הוא קטן מהמקור
	return best && best.size < file.size ? asFile(best, file) : file;
}
