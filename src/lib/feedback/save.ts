import type { Payload } from 'payload'
import { ARTIST_FEEDBACK_COLLECTION } from '../../collections/ArtistFeedback'
import { possibleId } from '../access'
import { createRateLimit, type RateLimit } from '../auth/rate-limit'
import { consentWithdrawnEmail, feedbackReceivedEmail } from '../emails/feedback'
import { composerEmail, type EmailContent } from '../emails/layout'
import { type Log, NO_RELAY, type SendEmail } from '../emails/send'
import { SITE_ORIGIN } from '../env'
import {
	checkFeedback,
	consentText,
	FEEDBACK_MESSAGES,
	type FeedbackState,
	isQuotable,
	type MyTestimonial,
	readFeedbackValues,
} from './feedback'
import { type SignatureSource, signatureOf } from './signature'

/**
 * What a makeup artist sends the team, server side. No `next` import: the Server Actions call it, and so do the tests.
 *
 * `artist` is always the account of the session, given by the caller: no identifier of an account is ever read in a
 * request. The collection is closed to every API; these reads and writes are the server's, after that check.
 *
 * The row is what counts: once it is stored, she is told so. The mail to the team leaves after the answer (`after` of
 * Next), and one that fails loses nothing: the row is in the admin panel and in its numbers. What she wrote is never
 * logged: a failure writes one line without its error, which could quote the values.
 */

/** Five messages a day and per account. In memory, as the other brakes of the site. */
export const feedbackRateLimit: RateLimit = createRateLimit({
	nom: 'avis-des-maquilleuses',
	limite: 5,
	fenetreMs: 24 * 60 * 60 * 1000,
})

/** What the mail to the team needs. */
export interface TeamMail {
	send: SendEmail
	/** The address of the team. */
	recipient: string
	/** Runs the work after the answer: `after` of Next in a Server Action. A test hands one that waits. */
	after: (job: () => Promise<void>) => void
	log: Log
}

function mailTeam({ send, recipient, after, log }: TeamMail, content: EmailContent): void {
	after(async () => {
		try {
			const outcome = await send({ a: recipient, ...composerEmail(content, SITE_ORIGIN) })
			if (outcome === NO_RELAY) log.erreur('L’email d’un avis n’est pas parti : aucun relais d’envoi n’est réglé.')
		} catch {
			// The door has already written the kind of failure (src/lib/emails/send.ts); this line says which mail it was.
			log.erreur('L’email d’un avis n’est pas parti. L’avis est enregistré dans l’administration.')
		}
	})
}

/**
 * Closes the invitation of « Mon espace » for good, on every device. Written by the adapter, not by `payload.update`:
 * that one reads the whole account, sessions included, and writes them back (ticket 235). The first date stays.
 */
export async function closeFeedbackInvite(
	payload: Payload,
	artist: { id: number; feedbackInviteClosedAt?: string | null }
): Promise<void> {
	if (artist.feedbackInviteClosedAt) return
	await payload.db.updateOne({
		collection: 'pros',
		data: { feedbackInviteClosedAt: new Date().toISOString() },
		id: artist.id,
		returning: false,
	})
}

export async function saveFeedback({
	payload,
	artist,
	profile,
	form,
	mail,
	rateLimit = feedbackRateLimit,
}: {
	payload: Payload
	artist: { id: number; feedbackInviteClosedAt?: string | null }
	/** Her own profile, for the signature; `null` when she has none. */
	profile: SignatureSource | null
	form: { get: (name: string) => unknown }
	mail: TeamMail
	rateLimit?: RateLimit
}): Promise<NonNullable<FeedbackState>> {
	const values = readFeedbackValues(form)
	const checked = checkFeedback(values)
	if (!checked.ok) return { values, errors: checked.errors }

	// The box counts for a testimonial only, and only under a whole signature, computed here: the one the page sends is
	// compared and never stored. Her profile may have changed since she read it: the consent is then asked again.
	const signature = signatureOf(profile)
	const current = signature.complete ? signature.quotedAs : ''
	const consents = checked.kind === 'testimonial' && values.consent
	if (consents && values.signature !== current)
		return { values: { ...values, consent: false }, failure: FEEDBACK_MESSAGES.signatureChanged }
	const quotedAs = consents && current !== '' ? current : null

	const key = String(artist.id)
	if (!rateLimit.prendre(key).autorise) return { values, failure: FEEDBACK_MESSAGES.throttled }

	let id: number
	try {
		;({ id } = await payload.create({
			collection: ARTIST_FEEDBACK_COLLECTION,
			data: {
				pro: artist.id,
				kind: checked.kind,
				message: checked.message,
				...(quotedAs !== null && { quotedAs, consentAt: new Date().toISOString() }),
			},
			depth: 0,
			overrideAccess: true,
		}))
	} catch {
		rateLimit.rendre(key)
		mail.log.erreur('Un avis n’a pas pu être enregistré.')
		return { values, failure: FEEDBACK_MESSAGES.notSaved }
	}

	try {
		await closeFeedbackInvite(payload, artist)
	} catch {
		mail.log.erreur('L’invitation à donner un avis n’a pas pu être fermée.')
	}
	mailTeam(mail, feedbackReceivedEmail({ id, kind: checked.kind, quotable: quotedAs !== null }))
	return { sent: { kind: checked.kind, quotedAs } }
}

/** Her own testimonials, the newest first: all of them, because each one carries the way to take a consent back. */
export async function readMyTestimonials(payload: Payload, artistId: number): Promise<MyTestimonial[]> {
	const { docs } = await payload.find({
		collection: ARTIST_FEEDBACK_COLLECTION,
		depth: 0,
		overrideAccess: true,
		pagination: false,
		sort: '-createdAt',
		where: { and: [{ pro: { equals: artistId } }, { kind: { equals: 'testimonial' } }] },
	})
	return docs.map(doc => ({
		id: doc.id,
		message: doc.message,
		quotable: isQuotable(doc),
		withdrawn: Boolean(doc.withdrawnAt),
		consentText: consentText(doc),
	}))
}

/**
 * Takes back the consent given for one of her testimonials: at once, in one gesture. The row is looked for by its
 * number AND by the account of the session. Done again, it changes nothing, keeps the first date and sends nothing.
 * `false` when there is no such testimonial of hers with a consent, or when it could not be written.
 */
export async function withdrawConsent(
	payload: Payload,
	artistId: number,
	input: unknown,
	mail: TeamMail
): Promise<boolean> {
	if (typeof input !== 'string' || !possibleId(input)) return false
	try {
		const { docs } = await payload.find({
			collection: ARTIST_FEEDBACK_COLLECTION,
			depth: 0,
			limit: 1,
			overrideAccess: true,
			pagination: false,
			where: { and: [{ id: { equals: Number(input) } }, { pro: { equals: artistId } }] },
		})
		const testimonial = docs[0]
		if (!testimonial?.consentAt) return false
		if (!isQuotable(testimonial)) return true
		await payload.update({
			collection: ARTIST_FEEDBACK_COLLECTION,
			data: { withdrawnAt: new Date().toISOString(), quotedAs: null },
			depth: 0,
			id: testimonial.id,
			overrideAccess: true,
		})
		mailTeam(mail, consentWithdrawnEmail(testimonial.id))
		return true
	} catch {
		mail.log.erreur('Le retrait de l’accord d’un témoignage n’a pas pu être enregistré.')
		return false
	}
}
