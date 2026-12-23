import type { FeedbackKind } from '../feedback/feedback'
import type { EmailContent } from './layout'

/**
 * The mails to the team about what a makeup artist wrote from her space. They say what arrived and lead to its
 * sheet in the admin panel; they never hold her text, her name nor her address, so that no copy is left in a mailbox once she
 * takes her consent back or deletes her account.
 *
 * Pure: no `next` import, no Payload.
 */

const KIND_IN_SUBJECT: Record<FeedbackKind, string> = {
	idea: 'une idée',
	problem: 'un problème',
	testimonial: 'un témoignage',
}

const FOOTER = 'Email envoyé automatiquement à l’équipe My Makeup, depuis l’espace d’une maquilleuse.'

const sheet = (id: number): string => `/admin/collections/artist-feedback/${id}`

export function feedbackReceivedEmail({
	id,
	kind,
	quotable,
}: {
	id: number
	kind: FeedbackKind
	quotable: boolean
}): EmailContent {
	const subject = `Nouvel avis d’une maquilleuse : ${KIND_IN_SUBJECT[kind]}`
	return {
		sujet: subject,
		titre: subject,
		paragraphes: [
			'Une maquilleuse a envoyé un avis depuis son espace. Son texte se lit dans l’administration.',
			...(kind === 'testimonial' ? [quotable ? 'Elle autorise sa citation.' : 'Elle n’autorise pas sa citation.'] : []),
		],
		action: { libelle: 'Lire l’avis', chemin: sheet(id) },
		pied: FOOTER,
	}
}

export function consentWithdrawnEmail(id: number): EmailContent {
	return {
		sujet: 'Accord retiré pour un témoignage',
		titre: 'Accord retiré pour un témoignage',
		paragraphes: [
			`Une maquilleuse ne veut plus que son témoignage n° ${id} soit cité. S’il a été publié quelque part, retire-le.`,
		],
		action: { libelle: 'Voir le témoignage', chemin: sheet(id) },
		pied: FOOTER,
	}
}

/**
 * An account is gone with testimonials that could still be quoted: nobody but the team can take a quotation down now.
 * The sheets are gone too, so the mail has no button.
 */
export function quotableDeletedEmail(ids: readonly number[]): EmailContent {
	const several = ids.length > 1
	const subject = several ? 'Témoignages supprimés avec un compte' : 'Témoignage supprimé avec un compte'
	return {
		sujet: subject,
		titre: subject,
		paragraphes: [
			several
				? `Un compte a été supprimé avec ses témoignages n° ${ids.join(', ')}, qui pouvaient être cités. S’ils ont été publiés quelque part, retire-les.`
				: `Un compte a été supprimé avec son témoignage n° ${ids[0]}, qui pouvait être cité. S’il a été publié quelque part, retire-le.`,
		],
		pied: 'Email envoyé automatiquement à l’équipe My Makeup.',
	}
}
