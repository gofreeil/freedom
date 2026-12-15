// See https://svelte.dev/docs/kit/types#app.d.ts
import type { DefaultSession } from '@auth/sveltekit';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** סשן Auth.js. בצפייה "צפה כ…" (viewAs.ts) — של החשבון המשותף "גולש לדוגמה", או null לאורח */
			auth: () => Promise<import('@auth/sveltekit').Session | null>;
			/**
			 * "צפה כ…": המצב, אחרי אימות ההרשאה בבקשה הזאת (לקריאה בלבד). realEmail — של המנהל/ת
			 * האמיתי/ת (לחתימת טוקנים לאתרים אחרים, viewAs.ts). בשרת בלבד.
			 */
			viewAs?: { mode: 'member' | 'guest'; realEmail: string };
			/** בצפייה: הסשן האמיתי של המנהל/ת (להחלפה ולחזרה, /api/view-as) */
			realAuth?: () => Promise<import('@auth/sveltekit').Session | null>;
		}
		interface PageData {
			session?: import('@auth/sveltekit').Session | null;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

declare module '@auth/core/types' {
	interface Session {
		user: {
			id: string;
			provider?: string;
			strapiJwt?: string;
		} & DefaultSession['user'];
	}
}

declare module '@auth/core/jwt' {
	interface JWT {
		dbUserId?: string;
		provider?: string;
		strapiJwt?: string;
		/** מתי נמשכה תמונת הפרופיל מ-Strapi לאחרונה (userAvatar.ts) */
		avatarAt?: number;
	}
}

export {};
