// See https://svelte.dev/docs/kit/types#app.d.ts
import type { DefaultSession } from '@auth/sveltekit';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** סשן Auth.js. בצפייה "התחבר כ…" (viewAs.ts) — של האדם שבו צופים, או null לאורח */
			auth: () => Promise<import('@auth/sveltekit').Session | null>;
			/**
			 * "התחבר כ…": בצפייה — אורח, או האדם שהסשן הוחלף אליו (לקריאה בלבד). realEmail/realJwt —
			 * של המנהל/ת האמיתי/ת, בשרת בלבד: לחתימת טוקנים לאתרים אחרים ולקריאות צוות (viewAs.ts)
			 */
			viewAs?: { guest: boolean; id: string; name: string; realEmail: string; realJwt: string };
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
