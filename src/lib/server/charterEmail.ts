import {
	CHARTER_AMENDMENT_NOTE,
	CHARTER_SUBTITLE,
	CHARTER_TITLE,
	CLUB_COMPLEMENT_GROUPS,
	ORIGINAL_CHARTER_CLAUSES,
	ORIGINAL_CHARTER_INTRO
} from '$lib/charterContent';

export interface CharterEmailInput {
	fullName: string;
	idNumber: string;
	birthDate: string;
	email: string;
	signedAtFormatted: string;
	signaturePngBase64?: string;
}

export class CharterEmailConfigError extends Error {
	constructor(message: string) {
		super(message);
	}
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function buildCharterEmailHtml(input: CharterEmailInput, hasCidSignature: boolean): string {
	const originalClausesHtml = ORIGINAL_CHARTER_CLAUSES.map(
		(clause, i) =>
			`<p style="margin:0 0 10px;font-size:14px;line-height:1.6;color:#1f2937;"><strong>${i + 1}.</strong> ${escapeHtml(clause)}</p>`
	).join('');

	const complementsHtml = CLUB_COMPLEMENT_GROUPS.map(
		(g) => `
			<div style="margin-bottom:14px;">
				<h3 style="margin:0 0 6px;font-size:14px;font-weight:800;color:#0f172a;">${escapeHtml(g.title)}</h3>
				<ul style="margin:0;padding-right:18px;font-size:13px;line-height:1.55;color:#374151;">
					${g.points.map((p) => `<li style="margin-bottom:4px;">${escapeHtml(p)}</li>`).join('')}
				</ul>
			</div>`
	).join('');

	const signatureVisual = hasCidSignature
		? `<div style="margin-top:10px;padding:10px;background:#ffffff;border:1px solid #d1d5db;border-radius:8px;display:inline-block;">
				<img src="cid:charter-signature" alt="חתימה דיגיטלית" style="max-width:280px;max-height:100px;display:block;" />
			</div>`
		: `<div style="margin-top:8px;font-family:Georgia,serif;font-style:italic;font-size:20px;color:#0f172a;">
				${escapeHtml(input.fullName)}
			</div>`;

	return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:20px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#1f2937;direction:rtl;">
	<div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
		<div style="background:#0f172a;color:#ffffff;padding:22px 24px;">
			<h1 style="margin:0 0 6px;font-size:22px;font-weight:800;">📜 ${escapeHtml(CHARTER_TITLE)}</h1>
			<p style="margin:0;font-size:14px;color:#cbd5e1;line-height:1.5;">${escapeHtml(CHARTER_SUBTITLE)}</p>
		</div>

		<div style="padding:20px 24px;">
			<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:14px 16px;margin-bottom:20px;">
				<div style="font-weight:700;color:#065f46;margin-bottom:6px;">✅ אישור חתימה דיגיטלית</div>
				<div style="font-size:14px;color:#047857;line-height:1.6;">
					<strong>שם:</strong> ${escapeHtml(input.fullName)} &nbsp;|&nbsp;
					<strong>ת"ז:</strong> ${escapeHtml(input.idNumber)} &nbsp;|&nbsp;
					<strong>תאריך לידה:</strong> ${escapeHtml(input.birthDate)}<br />
					<strong>אימייל:</strong> ${escapeHtml(input.email)} &nbsp;|&nbsp;
					<strong>נחתם בתאריך:</strong> ${escapeHtml(input.signedAtFormatted)}
				</div>
				<div style="margin-top:6px;font-size:13px;color:#065f46;font-weight:700;">על החתום:</div>
				${signatureVisual}
			</div>

			<div style="border:1px solid #e5e7eb;border-radius:10px;padding:16px 18px;margin-bottom:18px;background:#fafafa;">
				<p style="margin:0 0 12px;font-size:14px;font-weight:700;line-height:1.6;color:#111827;">
					${escapeHtml(ORIGINAL_CHARTER_INTRO)}
				</p>
				${originalClausesHtml}
			</div>

			<div style="border-top:1px solid #e5e7eb;padding-top:14px;">
				<h2 style="font-size:15px;font-weight:800;color:#0f172a;margin:0 0 10px;">השלמות למועדון — כללים והתחייבויות הדדיות</h2>
				${complementsHtml}
				<p style="margin:0;font-size:12px;color:#6b7280;">${escapeHtml(CHARTER_AMENDMENT_NOTE)}</p>
			</div>
		</div>

		<div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:14px 24px;font-size:12px;color:#6b7280;text-align:center;">
			מועדון יוצאים לחירות · עותק זה נשלח אליך בעקבות חתימתך הדיגיטלית על האמנה.
		</div>
	</div>
</body>
</html>`;
}

function buildCharterEmailText(input: CharterEmailInput): string {
	const sections = [
		CHARTER_TITLE,
		CHARTER_SUBTITLE,
		'',
		`שם: ${input.fullName} | ת"ז: ${input.idNumber} | תאריך לידה: ${input.birthDate}`,
		`אימייל: ${input.email} | נחתם בתאריך: ${input.signedAtFormatted}`,
		'',
		ORIGINAL_CHARTER_INTRO,
		'',
		...ORIGINAL_CHARTER_CLAUSES.map((c, i) => `${i + 1}. ${c}`),
		'',
		'--- השלמות למועדון — כללים והתחייבויות הדדיות ---',
		...CLUB_COMPLEMENT_GROUPS.flatMap((g) => [`${g.title}:`, ...g.points.map((p) => `- ${p}`), '']),
		CHARTER_AMENDMENT_NOTE,
		'',
		`על החתום: ${input.fullName}`
	];
	return sections.join('\n');
}

export async function sendCharterEmail(input: CharterEmailInput): Promise<void> {
	const apiKey = (process.env.RESEND_API_KEY ?? '').trim();
	if (!apiKey) {
		throw new CharterEmailConfigError('שירות שליחת המיילים טרם הוגדר בשרת (חסר RESEND_API_KEY).');
	}

	const from = (process.env.CHARTER_EMAIL_FROM || process.env.EMAIL_FROM || 'מועדון יוצאים לחירות <noreply@gofreeil.com>').trim();
	const hasSig = Boolean(input.signaturePngBase64);

	const payload: Record<string, unknown> = {
		from,
		to: [input.email],
		subject: `עותק חתום: ${CHARTER_TITLE}`,
		html: buildCharterEmailHtml(input, hasSig),
		text: buildCharterEmailText(input)
	};

	if (hasSig && input.signaturePngBase64) {
		payload.attachments = [
			{
				filename: 'signature.png',
				content: input.signaturePngBase64,
				content_id: 'charter-signature'
			}
		];
	}

	const res = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${apiKey}`,
			'Content-Type': 'application/json'
		},
		body: JSON.stringify(payload),
		signal: AbortSignal.timeout(12_000)
	});

	if (!res.ok) {
		const errText = await res.text().catch(() => '');
		console.error('[charter-email] Resend failed:', res.status, errText.slice(0, 300));
		throw new Error(`שליחת המייל נכשלה (${res.status})`);
	}
}
