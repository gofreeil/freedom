// ============================================================
// aboutContent.ts — הטקסטים של דף האודות (/about) ורשימת הרכזים, בשלוש השפות.
//
// מוחזק כאן ולא ב-i18n.ts: טקסט מותג ארוך, שנוח יותר לתחזק כשכל שפה
// עומדת לבדה ברצף אחד. השו"ת (aboutFaq.ts) עדיין בעברית בלבד — בעריכה.
// ============================================================
import { NETWORK_MSG } from '$lib/forms';

export type AboutLang = 'he' | 'en';

/** 'en-US' / undefined → אחת משתי השפות (ברירת מחדל: עברית). */
export function aboutLang(locale: string | null | undefined): AboutLang {
	const code = (locale ?? 'he').slice(0, 2);
	return code === 'en' ? code : 'he';
}

export interface AboutText {
	dir: 'rtl' | 'ltr';
	title: string;
	tagline: string;
	logoAlt: string;
	intro: string[];
	sitesTitle: string;
	joinTitle: string;
	joinText: string;
	register: string;
	login: string;
}

export const ABOUT_TEXT: Record<AboutLang, AboutText> = {
	he: {
		dir: 'rtl',
		title: 'יוצאים לחירות',
		tagline: 'מתקדמים לעולם סולידרי, אחראי וחופשי',
		logoAlt: 'לוגו יוצאים לחירות — יונה ממריאה מכפות ידיים פתוחות',
		intro: [
			'אנו תנועה חברתית ישראלית א-פוליטית הלוקחת את מושג האחריות צעד קדימה, ופועלת לקדם את החברה בישראל לחיזוק הסולידריות, האחריות והחירות!',
			'אנו קהילה שהולכת וגדלה, המגובשת סביב זכויות הפרט, ריכוז כוח כלכלי, ופיקוח וביקורת על רשויות המדינה — על מנת לקדם חזון של חיים חופשיים בהרמוניה עם כלל תושבי הארץ.',
			'הפרקטיקה שלנו מבוצעת על ידי התאגדות של שכונות בכל הארץ לגוף עממי אחד, כאשר בראש כל שכונה עומד רכז / ועד שכונתי המקדם את האינטרסים של אותה שכונה מול רשויות המדינה.',
			'הקמנו רשת פלטפורמות שכל אחת מהן פותרת בעיה ציבורית אחת ומאפשרת לנו לגבש את הכוח הציבורי כולו לטובת חזון זה. כל אחת מהפלטפורמות ממנפת את חברתה, בתקווה להתקדם לחיים סולידריים שבהם העם הוא חכם ואחראי, ויש לו שליטה על מוסדותיו!'
		],
		sitesTitle: 'אתרי הרשת',
		joinTitle: '🕊️ הרשמה אחת — נוכחות בכל הרשת',
		joinText:
			'מי שנרשם אצלנו מזוהה אוטומטית בכל אתרי יוצאים לחירות. בלי הרשמה חוזרת, בלי עוד סיסמה — ועם גישה מלאה לכל הפלטפורמות.',
		register: '✨ הרשמה',
		login: 'כבר רשומים? התחברות'
	},

	en: {
		dir: 'ltr',
		title: 'Going to Freedom',
		tagline: 'Advancing toward a solidary, responsible and free world',
		logoAlt: 'Going to Freedom logo — a dove taking flight from open hands',
		intro: [
			'We are a non-partisan Israeli social movement that takes the idea of responsibility one step further, working to move Israeli society toward greater solidarity, responsibility and freedom!',
			'We are a growing community united around individual rights, concentrated economic power, and oversight and scrutiny of state authorities — to advance a vision of free lives in harmony with all the residents of the land.',
			'Our practice is carried out by uniting neighborhoods across the country into one grassroots body, with each neighborhood led by a coordinator / neighborhood committee that advances its interests before the state authorities.',
			'We have built a network of platforms, each solving one public problem and together allowing us to unite the full power of the public behind this vision. Each platform strengthens the others, in the hope of moving toward a life of solidarity in which the people are wise and responsible, and in control of their institutions!'
		],
		sitesTitle: 'Network sites',
		joinTitle: '🕊️ One sign-up — present across the whole network',
		joinText:
			'Anyone who signs up with us is automatically recognized on every Going to Freedom site. No repeat registration, no extra password — and full access to all platforms.',
		register: '✨ Sign up',
		login: 'Already registered? Log in'
	}
};

// ── רשימת הרכזים (NetworkAdmins) ──

export interface AdminsText {
	title: string;
	loading: string;
	loadError: string;
	notAssigned: string;
	msgTo: (name: string) => string;
	waTo: (name: string) => string;
	emailTo: (name: string) => string;
	waWarnTitle: string;
	waWarnText: (name: string) => string;
	leaveMessage: string;
	email: string;
	waUrgent: string;
	msgTitle: (name: string) => string;
	msgSent: (name: string) => string;
	close: string;
	loginNeeded: string;
	login: string;
	orEmail: string;
	msgLabel: string;
	msgPlaceholder: string;
	msgHint: string;
	sending: string;
	send: string;
	cancel: string;
	sendFailed: string;
	/** כותרת תיבת המשוב כשההודעה לא נשלחה */
	msgNotSent: string;
	msgTooShort: string;
	/** בקשה שלא הגיעה לשרת (רשת / timeout) — הטופס נשאר מלא */
	networkError: string;
	/** תווית ה"משרה פנויה" בשפות שבהן שם הרכז (עברית, מהנתונים) לא מתאים להצגה */
	vacantLabel: string;
	/** "הגשת מועמדות" לרכז — הטופס שנפתח מהקישור "דרוש רכז" */
	apply: {
		linkTitle: (site: string) => string;
		title: string;
		intro: (site: string) => string;
		name: string;
		phone: string;
		email: string;
		emailOptional: string;
		city: string;
		cityPlaceholder: string;
		availability: string;
		availabilityPlaceholder: string;
		/** תוויות לפי הסדר של APPLY_AVAILABILITY */
		availabilityLabels: string[];
		advantage: string;
		advantagePlaceholder: string;
		experience: string;
		experiencePlaceholder: string;
		hint: string;
		submit: string;
		sending: string;
		sent: string;
		failed: string;
		/** תיבת המשוב ליד הכפתור: כותרת, "חסר למלא", ופירוט לשדה מלא-אבל-לא-תקין */
		notSent: string;
		missingLabel: string;
		advantageShort: string;
		minChars: (n: number) => string;
		invalid: string;
		/** אחרי הצלחה: האימייל לא נראה תקין והושמט (לא חוסמים על שדה אופציונלי) */
		emailDropped: string;
	};
	/** שמות האתרים לפי id; חסר = השם העברי מ-sitesData */
	siteNames: Record<string, string>;
}

/**
 * ערכי הזמינות בטופס "הגשת מועמדות". הערכים עצמם בעברית — הם מגיעים לתיבה של מנהל
 * הרשת כמו שהם, והשרת בודק מולם. התוויות המוצגות בכל שפה ב-ADMINS_TEXT.*.apply.
 */
export const APPLY_AVAILABILITY = [
	'עד 2 שעות בשבוע',
	'2–5 שעות בשבוע',
	'5–10 שעות בשבוע',
	'יותר מ-10 שעות בשבוע'
];

/** האם שם האחראי בנתונים הוא סימון של משרה פנויה ("דרוש רכז") */
export function isVacantCoordinator(name: string | undefined | null): boolean {
	return /^\s*דרוש(ה|ים)?\s+רכז/.test(name ?? '');
}

export const ADMINS_TEXT: Record<AboutLang, AdminsText> = {
	he: {
		title: 'צוות הרכזים',
		loading: 'טוען…',
		loadError: 'לא הצלחנו לטעון את בעלי התפקידים ברשת. נסו לרענן את הדף.',
		notAssigned: 'טרם מונה',
		msgTo: (n) => `השאירו הודעה ל${n}`,
		waTo: (n) => `וואטסאפ ל${n} (דחוף בלבד)`,
		emailTo: (n) => `אימייל ל${n}`,
		waWarnTitle: '⚠️ וואטסאפ — למקרים דחופים בלבד',
		waWarnText: (n) =>
			`פנייה בוואטסאפ ל${n} נועדה למקרים דחופים בלבד. בכל נושא אחר — נא להשאיר הודעה או לפנות במייל, והרכז יחזור אליכם.`,
		leaveMessage: '✉️ השארת הודעה',
		email: '📧 מייל',
		waUrgent: '💬 זה דחוף — לוואטסאפ',
		msgTitle: (n) => `✉️ הודעה ל${n}`,
		msgSent: (n) =>
			`ההודעה נשלחה ✓ היא ממתינה בתיבה האישית של ${n} בקהילה בשכונה, ונשלחה עליה התראה לנייד. התשובה תגיע אליכם למייל.`,
		close: 'סגירה',
		loginNeeded: 'כדי להשאיר הודעה צריך להתחבר — כך הרכז יודע ממי ההודעה ולאן להשיב.',
		login: '🕊️ התחברות',
		orEmail: '📧 או במייל',
		msgLabel: 'תוכן ההודעה',
		msgPlaceholder: 'במה אפשר לעזור?',
		msgHint: 'ההודעה תגיע לתיבה האישית של הרכז בקהילה בשכונה, ותישלח אליו התראה ב-SMS.',
		sending: 'שולח…',
		send: 'שליחה',
		cancel: 'ביטול',
		sendFailed: 'שליחת ההודעה נכשלה — נסו שוב',
		msgNotSent: 'ההודעה עוד לא נשלחה',
		msgTooShort: 'ההודעה קצרה מדי — כתבו לפחות 5 תווים.',
		networkError: NETWORK_MSG,
		vacantLabel: 'דרוש רכז',
		apply: {
			linkTitle: (s) => `הגשת מועמדות לתפקיד רכז — ${s}`,
			title: '🙋 הגשת מועמדות לתפקיד רכז',
			intro: (s) =>
				`רוצים להוביל את "${s}"? מלאו את הפרטים וספרו לנו למה אתם מתאימים לתפקיד — ניצור איתכם קשר.`,
			name: 'שם מלא',
			phone: 'טלפון',
			email: 'אימייל',
			emailOptional: '(לא חובה)',
			city: 'עיר / שכונה',
			cityPlaceholder: 'איפה אתם גרים?',
			availability: 'כמה זמן אפשר להקדיש לתפקיד?',
			availabilityPlaceholder: 'בחרו…',
			availabilityLabels: APPLY_AVAILABILITY,
			advantage: 'מה היתרון שלכם? למה אתם מתאימים לתפקיד?',
			advantagePlaceholder: 'כישורים, תכונות, מוטיבציה — כל מה שיעזור לנו להכיר אתכם…',
			experience: 'ניסיון רלוונטי',
			experiencePlaceholder: 'התנדבות, ניהול, פעילות קהילתית, תחום מקצועי קשור — אם יש…',
			hint: 'הפרטים מגיעים ישירות למנהל הרשת, ולא יפורסמו.',
			submit: 'שליחת מועמדות',
			sending: 'שולח…',
			sent: 'תודה! המועמדות התקבלה ✓ נחזור אליכם בהקדם.',
			failed: 'שליחת המועמדות נכשלה — נסו שוב',
			notSent: 'המועמדות עוד לא נשלחה',
			missingLabel: 'חסר למלא:',
			advantageShort: 'היתרון שלכם',
			minChars: (n) => `לפחות ${n} תווים`,
			invalid: 'לא נראה תקין',
			emailDropped: 'כתובת האימייל לא נראתה תקינה, אז לא צירפנו אותה — ניצור איתכם קשר בטלפון.'
		},
		siteNames: {}
	},

	en: {
		title: 'Coordinators team',
		loading: 'Loading…',
		loadError: "We couldn't load the network's coordinators. Please try refreshing the page.",
		notAssigned: 'Not yet assigned',
		msgTo: (n) => `Leave a message for ${n}`,
		waTo: (n) => `WhatsApp ${n} (urgent only)`,
		emailTo: (n) => `Email ${n}`,
		waWarnTitle: '⚠️ WhatsApp — urgent matters only',
		waWarnText: (n) =>
			`WhatsApp messages to ${n} are for urgent matters only. For anything else, please leave a message or send an email, and the coordinator will get back to you.`,
		leaveMessage: '✉️ Leave a message',
		email: '📧 Email',
		waUrgent: "💬 It's urgent — go to WhatsApp",
		msgTitle: (n) => `✉️ Message to ${n}`,
		msgSent: (n) =>
			`Message sent ✓ It is waiting in ${n}'s personal inbox on Community in the Neighborhood, and a notification was sent to their phone. The reply will reach you by email.`,
		close: 'Close',
		loginNeeded: 'You need to log in to leave a message — so the coordinator knows who it is from and where to reply.',
		login: '🕊️ Log in',
		orEmail: '📧 Or by email',
		msgLabel: 'Message',
		msgPlaceholder: 'How can we help?',
		msgHint:
			"The message will reach the coordinator's personal inbox on Community in the Neighborhood, with an SMS notification.",
		sending: 'Sending…',
		send: 'Send',
		cancel: 'Cancel',
		sendFailed: 'Sending the message failed — please try again',
		msgNotSent: 'The message was not sent yet',
		msgTooShort: 'The message is too short — please write at least 5 characters.',
		networkError:
			'The request did not reach the server (internet problem, or no answer). What you typed is still in the form — please try again in a moment.',
		vacantLabel: 'Coordinator needed',
		apply: {
			linkTitle: (s) => `Apply to be the coordinator — ${s}`,
			title: '🙋 Apply to be a coordinator',
			intro: (s) =>
				`Want to lead "${s}"? Fill in your details and tell us why you're a good fit — we'll get in touch.`,
			name: 'Full name',
			phone: 'Phone',
			email: 'Email',
			emailOptional: '(optional)',
			city: 'City / neighborhood',
			cityPlaceholder: 'Where do you live?',
			availability: 'How much time can you give the role?',
			availabilityPlaceholder: 'Choose…',
			availabilityLabels: [
				'Up to 2 hours a week',
				'2–5 hours a week',
				'5–10 hours a week',
				'More than 10 hours a week'
			],
			advantage: 'What is your advantage? Why are you a good fit for the role?',
			advantagePlaceholder: 'Skills, qualities, motivation — anything that helps us get to know you…',
			experience: 'Relevant experience',
			experiencePlaceholder: 'Volunteering, management, community work, a related profession — if any…',
			hint: 'Your details go straight to the network manager and will not be published.',
			submit: 'Send application',
			sending: 'Sending…',
			sent: "Thank you! Your application was received ✓ We'll get back to you soon.",
			failed: 'Sending the application failed — please try again',
			notSent: 'The application was not sent yet',
			missingLabel: 'Missing:',
			advantageShort: 'Your advantage',
			minChars: (n) => `at least ${n} characters`,
			invalid: "doesn't look valid",
			emailDropped: "The email address didn't look valid, so we left it out — we'll contact you by phone."
		},
		siteNames: {
			portal: 'Going to Freedom',
			community_neighborhood: 'Community in the Neighborhood',
			courts_reconciliation: 'Courts & Reconciliation',
			national_gemach: 'National Gemach',
			singles: 'Singles',
			lost_and_found: 'Lost & Found',
			neighborhood_committees: 'Neighborhood Committees',
			state_auditor: 'State Authorities Auditor',
			public_rating: 'Public Rating',
			experts: 'The Experts',
			referendum: 'Referendums',
			purchasing_group: 'Group Purchasing',
			professionals: 'Our Professionals',
			freedom_store: 'Freedom Store'
		}
	},
};
