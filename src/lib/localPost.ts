// ============================================================
// עזרים לפוסטים שנשמרים במכשיר (localStorage) — הישגים והצלחות.
//
// הרקע (טפסים סלחניים): תמונה מהטלפון שוקלת 4-12MB. החסימה הישנה ("גודל התמונה מוגבל
// ל-5MB") גרמה ל"לא מצליח להעלות תמונה"; במקומה — מקטינים אוטומטית. ושמירה שנכשלה
// (מכסה של ~5MB לכל האתר) לא נבלעת בשקט: הפוסט כן מוצג, אבל המשתמש יודע שהוא ייעלם ברענון.
// ============================================================
import { shrinkImage } from '$lib/shrinkImage';

/** יעד לתמונה בפוסט מקומי: קטן מהרגיל, כי כל התמונות חולקות מכסה אחת של ~5MB */
const LOCAL_IMAGE_BYTES = 400 * 1024;
/** מעל זה (גם אחרי ניסיון הקטנה) לא שומרים — כנראה פורמט שהדפדפן לא מפענח (HEIC) */
const GIVE_UP_BYTES = 1.5 * 1024 * 1024;

export const SAVE_FAILED_MSG =
	'הפוסט מוצג, אבל לא נשמר במכשיר (הזיכרון של הדפדפן מלא או חסום), ולכן ברענון הדף הוא ייעלם. כדי לפנות מקום: מחקו פוסטים ישנים עם תמונות, או הדביקו קישור לתמונה במקום להעלות אותה.';

const readAsDataUrl = (file: Blob) =>
	new Promise<string>((resolve, reject) => {
		const r = new FileReader();
		r.onload = () => resolve(String(r.result));
		r.onerror = () => reject(r.error);
		r.readAsDataURL(file);
	});

/** קובץ תמונה → data URL קטן, או הודעת שגיאה בעברית שאומרת מה לעשות */
export async function imageToDataUrl(file: File): Promise<{ dataUrl: string } | { error: string }> {
	if (!file.type.startsWith('image/')) {
		return { error: 'הקובץ שנבחר אינו תמונה — בחרו קובץ תמונה (JPG / PNG).' };
	}
	try {
		const small = await shrinkImage(file, LOCAL_IMAGE_BYTES);
		if (small.size > GIVE_UP_BYTES) {
			return {
				error:
					'לא הצלחנו להקטין את התמונה (ייתכן שהפורמט שלה לא נתמך בדפדפן). נסו תמונה בפורמט JPG או PNG, או הדביקו קישור לתמונה.'
			};
		}
		return { dataUrl: await readAsDataUrl(small) };
	} catch {
		return { error: 'לא הצלחנו לקרוא את התמונה. נסו תמונה אחרת.' };
	}
}

/** שמירה ל-localStorage. false אם נכשלה (מכסה מלאה, מצב פרטי) — הקורא מציג הודעה */
export function saveLocal(key: string, value: unknown): boolean {
	try {
		localStorage.setItem(key, JSON.stringify(value));
		return true;
	} catch (e) {
		console.error('[localPost] save failed', key, e instanceof Error ? e.name : e);
		return false;
	}
}
