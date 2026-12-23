'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { after } from 'next/server'
import type { Payload } from 'payload'
import { DEFAULT_DASHBOARD } from '@/lib/auth/return-to'
import { artistProfile } from '@/lib/dashboard/my-profile'
import { requestUser } from '@/lib/dashboard/request'
import { MESSAGE_SESSION } from '@/lib/dashboard/result'
import { payloadSendEmail } from '@/lib/emails/send'
import { serverEnv } from '@/lib/env'
import { FEEDBACK_MESSAGES, FEEDBACK_PATH, type FeedbackState, readFeedbackValues } from '@/lib/feedback/feedback'
import { closeFeedbackInvite, saveFeedback, type TeamMail, withdrawConsent } from '@/lib/feedback/save'
import { signatureOf } from '@/lib/feedback/signature'

/**
 * What a makeup artist sends the team from her space. An action is a public endpoint: the session is read again in each
 * one, the origin is checked against the origins Payload trusts, and the account written is the one of the session,
 * never one named by the request.
 */

const originRefused = async (payload: Payload): Promise<boolean> => {
	const origin = (await headers()).get('origin')
	return origin !== null && !payload.config.csrf.includes(origin)
}

function teamMail(payload: Payload): TeamMail {
	const env = serverEnv()
	return {
		send: payloadSendEmail(payload, env),
		recipient: env.contactTo,
		after: job => after(job),
		log: {
			info: line => payload.logger.info({ msg: line }),
			erreur: line => payload.logger.error({ msg: line }),
		},
	}
}

/** Stores an idea, a problem or a testimonial, then tells the team. What she typed comes back with every refusal. */
export async function sendMyFeedback(_previous: FeedbackState, form: FormData): Promise<FeedbackState> {
	const context = await requestUser()
	if (context === null || context.utilisateur.collection !== 'pros')
		return { values: readFeedbackValues(form), failure: MESSAGE_SESSION }
	const { payload, utilisateur: user } = context
	if (await originRefused(payload)) return { values: readFeedbackValues(form), failure: FEEDBACK_MESSAGES.notSaved }

	const result = await saveFeedback({
		payload,
		artist: user,
		profile: await artistProfile(payload, user),
		form,
		mail: teamMail(payload),
	})
	// After a refusal too: the signature next to the box is then the one of today.
	revalidatePath(FEEDBACK_PATH)
	return result
}

/** The signature of her testimonials as her profile stands now, `null` when it is not whole or without her session. */
export async function readMySignature(): Promise<string | null> {
	const context = await requestUser()
	if (context === null || context.utilisateur.collection !== 'pros') return null
	const { payload, utilisateur: user } = context
	if (await originRefused(payload)) return null
	const signature = signatureOf(await artistProfile(payload, user))
	return signature.complete ? signature.quotedAs : null
}

/** What the form of a consent reads after the gesture: done, or the sentence of the failure. */
export type WithdrawState = null | { done: true } | { failure: string }

/** Takes back the consent given for one of her testimonials. */
export async function withdrawMyConsent(_previous: WithdrawState, form: FormData): Promise<WithdrawState> {
	const context = await requestUser()
	if (context === null || context.utilisateur.collection !== 'pros') return { failure: MESSAGE_SESSION }
	const { payload, utilisateur: user } = context
	if (await originRefused(payload)) return { failure: FEEDBACK_MESSAGES.notWithdrawn }

	if (!(await withdrawConsent(payload, user.id, form.get('id'), teamMail(payload))))
		return { failure: FEEDBACK_MESSAGES.notWithdrawn }
	revalidatePath(FEEDBACK_PATH)
	return { done: true }
}

/** « Non merci »: the invitation of « Mon espace » is closed for good. A plain form, so it works without JavaScript. */
export async function closeMyFeedbackInvite(): Promise<void> {
	const context = await requestUser()
	if (context === null || context.utilisateur.collection !== 'pros') return
	const { payload, utilisateur: user } = context
	if (await originRefused(payload)) return
	await closeFeedbackInvite(payload, user)
	revalidatePath(DEFAULT_DASHBOARD)
}
