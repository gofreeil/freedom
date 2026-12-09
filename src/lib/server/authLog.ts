// יומן כשלי כניסה/הרשמה/שחזור סיסמה — כדי שאפשר יהיה לבדוק "למה לא הצלחתי להתחבר" בלי
// לנחש. נכתב ליומן הפונקציות של Vercel (`vercel logs ... -x -q "[auth]"`).
//
// בלי תוכן אישי: לא אימייל, לא סיסמה, לא שם. רק מה נכשל, באיזה סטטוס, ואורכי השדות.

/** @param event מה נכשל (למשל "register failed") @param info סיכום מה נשלח ומה השרת ענה */
export function logAuthFailure(event: string, info: Record<string, unknown> = {}): void {
	console.warn(`[auth] ${event}`, JSON.stringify(info));
}

/** גוף תשובת שגיאה של Strapi → הודעה קצרה לשימוש ביומן (בלי להדפיס גוף ארוך) */
export function strapiMessage(body: string): string {
	try {
		const j = JSON.parse(body) as { error?: { message?: string } };
		if (j?.error?.message) return String(j.error.message).slice(0, 160);
	} catch {
		/* לא JSON */
	}
	return body.slice(0, 160);
}
