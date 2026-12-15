import { fail } from '@sveltejs/kit';
import { CharterEmailConfigError, sendCharterEmail } from '$lib/server/charterEmail';
import type { Actions, PageServerLoad } from './$types';

const EMAIL_RE = /^[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']{2,}$/;
const ID_RE = /^\d{5,9}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const MAX_SIG_BASE64_LEN = 200_000;

export const load: PageServerLoad = async ({ locals }) => {
	const session = await locals.auth().catch(() => null);
	return {
		user: session?.user
			? {
					name: String(session.user.name ?? '').trim(),
					email: String(session.user.email ?? '').trim()
				}
			: null
	};
};

export const actions: Actions = {
	sign: async ({ request }) => {
		const form = await request.formData();
		const fullName = String(form.get('fullName') ?? '').trim().slice(0, 120);
		const idNumber = String(form.get('idNumber') ?? '').replace(/\D/g, '').slice(0, 9);
		const birthDate = String(form.get('birthDate') ?? '').trim().slice(0, 20);
		const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 254);
		const agree = form.get('agree');
		const rawSig = String(form.get('signature') ?? '').trim();

		const baseFields = { fullName, idNumber, birthDate, email };

		if (fullName.length < 2) {
			return fail(400, {
				error: 'יש להזין שם מלא (לפחות 2 תווים).',
				field: 'fullName',
				...baseFields
			});
		}

		if (!ID_RE.test(idNumber)) {
			return fail(400, {
				error: 'יש להזין מספר תעודת זהות תקין (5–9 ספרות).',
				field: 'idNumber',
				...baseFields
			});
		}

		if (!DATE_RE.test(birthDate)) {
			return fail(400, {
				error: 'יש להזין תאריך לידה.',
				field: 'birthDate',
				...baseFields
			});
		}

		if (!EMAIL_RE.test(email)) {
			return fail(400, {
				error: 'יש להזין כתובת מייל תקינה לשליחת האמנה.',
				field: 'email',
				...baseFields
			});
		}

		if (!agree) {
			return fail(400, {
				error: 'יש לסמן את תיבת האישור כדי לחתום על האמנה.',
				field: 'agree',
				...baseFields
			});
		}

		let signaturePngBase64: string | undefined;
		if (rawSig.startsWith(PNG_DATA_URL_PREFIX)) {
			const b64 = rawSig.slice(PNG_DATA_URL_PREFIX.length);
			if (b64.length > 0 && b64.length <= MAX_SIG_BASE64_LEN && /^[A-Za-z0-9+/=]+$/.test(b64)) {
				signaturePngBase64 = b64;
			}
		}

		const signedAtFormatted = new Date().toLocaleString('he-IL', {
			timeZone: 'Asia/Jerusalem',
			day: 'numeric',
			month: 'numeric',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		});

		const birthDateFormatted = (() => {
			const [y, m, d] = birthDate.split('-');
			return y && m && d ? `${d}.${m}.${y}` : birthDate;
		})();

		try {
			await sendCharterEmail({
				fullName,
				idNumber,
				birthDate: birthDateFormatted,
				email,
				signedAtFormatted,
				signaturePngBase64
			});
		} catch (err) {
			if (err instanceof CharterEmailConfigError) {
				return fail(503, { error: err.message, ...baseFields });
			}
			return fail(502, {
				error: 'לא הצלחנו לשלוח את המייל כרגע. אנא נסו שוב בעוד רגע.',
				...baseFields
			});
		}

		return {
			signed: {
				fullName,
				idNumber,
				birthDate: birthDateFormatted,
				email,
				signedAtFormatted,
				hasDrawnSignature: Boolean(signaturePngBase64)
			}
		};
	}
};
