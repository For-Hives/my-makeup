// Relative import on purpose: the collection reads this file, and the Payload CLI loads it outside of Next.
import { PUBLISHER } from '../legal'

/**
 * What a makeup artist tells the team about My Makeup from her space: an idea, a problem or a testimonial. The one
 * place for the rules: the kinds, the limits, the check of what she typed, and when a testimonial may be quoted. Pure
 * functions, no server code: the collection, the server and the form call them. The signature is in `signature.ts`,
 * apart, so that the form does not carry the list of the countries.
 *
 * A testimonial is quoted only with a consent of its own: a box she ticks (never ticked for her), for this text, under
 * the signature she reads next to the box. She takes the consent back whenever she wants.
 */

export const FEEDBACK_KINDS = ['idea', 'problem', 'testimonial'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

/** The kinds as the admin panel names them. */
export const FEEDBACK_KIND_LABELS: Record<FeedbackKind, string> = {
	idea: 'Idée',
	problem: 'Problème',
	testimonial: 'Témoignage',
}

/** The kinds as she chooses them. */
export const FEEDBACK_CHOICES: Record<FeedbackKind, { title: string; hint: string }> = {
	idea: { title: 'Une idée', hint: 'Quelque chose à ajouter ou à améliorer.' },
	problem: { title: 'Un problème', hint: 'Quelque chose qui ne marche pas ou qui te gêne.' },
	testimonial: { title: 'Un témoignage', hint: 'Ce que My Makeup t’apporte, avec tes mots.' },
}

export const FEEDBACK_LIMITS = { min: 10, max: 2000 } as const

/** Where she writes to the team and finds her testimonials again. */
export const FEEDBACK_PATH = '/auth/profil/avis'

export const FEEDBACK_MESSAGES = {
	kind: 'Choisis ce que tu veux nous envoyer.',
	tooShort: `Écris ton message : ${FEEDBACK_LIMITS.min} caractères au moins.`,
	tooLong: `Ton message ne doit pas dépasser ${FEEDBACK_LIMITS.max} caractères.`,
	signatureChanged:
		'Ta signature a changé depuis que tu as ouvert cette page. Relis-la, puis coche de nouveau la case si tu es d’accord. Ton texte est gardé.',
	throttled: 'Tu as envoyé beaucoup de messages aujourd’hui. Ton texte est gardé dans le formulaire : réessaie demain.',
	notSaved: 'Ton message n’a pas été envoyé. Ton texte est gardé dans le formulaire : réessaie dans un instant.',
	notWithdrawn: `Ton accord n’a pas pu être retiré. Réessaie dans un instant, ou écris à ${PUBLISHER.email}.`,
} as const

/** What the form holds, given back to it after a refusal so that nothing typed is lost. */
export interface FeedbackValues {
	readonly kind: FeedbackKind | null
	readonly message: string
	readonly consent: boolean
	/** The signature she had next to the box, '' when there was none: compared with hers, never stored. */
	readonly signature: string
}

export type FeedbackErrors = Partial<Record<'kind' | 'message', string>>

/** The answer of one send. `quotedAs`: the signature she allowed, `null` when nothing may be quoted. */
export type FeedbackState =
	| null
	| { readonly sent: { readonly kind: FeedbackKind; readonly quotedAs: string | null } }
	| { readonly values: FeedbackValues; readonly errors: FeedbackErrors }
	| { readonly values: FeedbackValues; readonly failure: string }

const isKind = (value: unknown): value is FeedbackKind => (FEEDBACK_KINDS as readonly unknown[]).includes(value)

/** What the form sent. A browser sends the line breaks of a text as CRLF: they count for one character, as she sees them. */
export function readFeedbackValues(form: { get: (name: string) => unknown }): FeedbackValues {
	const kind = form.get('kind')
	const message = form.get('message')
	const signature = form.get('signature')
	return {
		kind: isKind(kind) ? kind : null,
		message: typeof message === 'string' ? message.replaceAll('\0', '').replace(/\r\n?/g, '\n') : '',
		consent: form.get('consent') === 'on',
		signature: typeof signature === 'string' ? signature : '',
	}
}

export type FeedbackCheck =
	| { readonly ok: true; readonly kind: FeedbackKind; readonly message: string }
	| { readonly ok: false; readonly errors: FeedbackErrors }

export function checkFeedback({ kind, message }: FeedbackValues): FeedbackCheck {
	const trimmed = message.trim()
	const errors: FeedbackErrors = {
		...(kind === null && { kind: FEEDBACK_MESSAGES.kind }),
		...(trimmed.length < FEEDBACK_LIMITS.min && { message: FEEDBACK_MESSAGES.tooShort }),
		...(trimmed.length > FEEDBACK_LIMITS.max && { message: FEEDBACK_MESSAGES.tooLong }),
	}
	if (kind === null || errors.message !== undefined) return { ok: false, errors }
	return { ok: true, kind, message: trimmed }
}

/**
 * Whether a testimonial may be quoted, on the site or on the social networks: the one rule. Her space, the server and
 * any future public reading ask it here. A testimonial whose account is gone (the database empties the link) is never
 * quoted: nobody is left to take the consent back.
 */
export const isQuotable = (feedback: {
	readonly pro?: unknown
	readonly kind: FeedbackKind
	readonly consentAt?: string | null
	readonly withdrawnAt?: string | null
}): boolean =>
	Boolean(feedback.pro) && feedback.kind === 'testimonial' && Boolean(feedback.consentAt) && !feedback.withdrawnAt

/** Whether « Mon espace » still invites her: she has neither said « Non merci » nor sent anything yet. */
export const inviteIsOpen = (account: {
	readonly id: number | string
	readonly feedbackInviteClosedAt?: string | null
}): boolean => !account.feedbackInviteClosedAt

/** What she reads once her message is stored. */
export function sentText({ kind, quotedAs }: { kind: FeedbackKind; quotedAs: string | null }): string {
	if (kind !== 'testimonial')
		return 'Merci, ton message est bien arrivé. L’équipe va le lire. Si My Makeup t’aide, tu peux aussi nous laisser un témoignage.'
	return quotedAs === null
		? 'Merci pour ton témoignage ! Seule l’équipe le lira.'
		: `Merci pour ton témoignage ! Nous pourrons le citer, signé « ${quotedAs} ».`
}

const DAY = new Intl.DateTimeFormat('fr-FR', {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'Europe/Paris',
})

/** One of her testimonials, as her space shows it. */
export interface MyTestimonial {
	readonly id: number
	readonly message: string
	readonly quotable: boolean
	readonly withdrawn: boolean
	/** Where her consent stands, in a sentence. */
	readonly consentText: string
}

/** Where the consent of a testimonial stands, in the words of her space. */
export function consentText(testimonial: {
	readonly pro?: unknown
	readonly kind: FeedbackKind
	readonly quotedAs?: string | null
	readonly consentAt?: string | null
	readonly withdrawnAt?: string | null
}): string {
	if (testimonial.withdrawnAt)
		return `Accord retiré le ${DAY.format(new Date(testimonial.withdrawnAt))}. Nous ne citerons plus ce témoignage. S’il était déjà publié, l’équipe le retire dès que possible.`
	if (isQuotable(testimonial) && testimonial.consentAt)
		return `Tu nous autorises à le citer, signé « ${testimonial.quotedAs ?? ''} », depuis le ${DAY.format(new Date(testimonial.consentAt))}.`
	return 'Seule l’équipe le lit.'
}

/** The way to give a consent after the fact, under her testimonials: said for the last one, while it may not be quoted. */
export function quoteHint(testimonials: readonly MyTestimonial[], hasSignature: boolean): string | null {
	const [latest] = testimonials
	if (latest === undefined || latest.quotable) return null
	if (latest.withdrawn) return 'Tu as changé d’avis ? Envoie un nouveau témoignage.'
	return hasSignature ? 'Pour nous autoriser à citer ton témoignage, envoie-le à nouveau en cochant la case.' : null
}
