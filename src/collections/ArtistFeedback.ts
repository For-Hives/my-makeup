import type { CollectionConfig } from 'payload'
// Relative imports on purpose: this file is also loaded by the Payload CLI, outside of Next.
import { adminOnly, hiddenExceptAdmin } from '../lib/access'
import { FEEDBACK_KIND_LABELS, FEEDBACK_KINDS, FEEDBACK_LIMITS } from '../lib/feedback/feedback'

export const ARTIST_FEEDBACK_COLLECTION = 'artist-feedback'

const DAY_AND_TIME = { date: { pickerAppearance: 'dayAndTime' } } as const

/**
 * What the makeup artists tell the team from their space: ideas, problems and testimonials (docs/migration/SCHEMA.md).
 *
 * - Only an admin reads it. Nobody creates or changes a row through an API, an admin included: the team can neither
 *   rewrite a testimonial nor give a consent in her place. The server writes it through the Local API, in
 *   `src/lib/feedback/save.ts`, for the account of the session. She reads her own testimonials through the server.
 * - An admin may delete a row: it is how a request of erasure by email is answered.
 * - A testimonial is quoted only while `isQuotable` says so (src/lib/feedback/feedback.ts). Nothing here is public.
 * - What she wrote is never in a log, a mail or a measure event.
 * - Kept as long as the account: the deletion of the account deletes its rows (src/lib/account/deletion.ts). The link
 *   is not required because the database empties it when an account goes (`ON DELETE SET NULL`).
 */
export const ArtistFeedback: CollectionConfig<'artist-feedback'> = {
	slug: ARTIST_FEEDBACK_COLLECTION,
	labels: { singular: 'Avis d’une maquilleuse', plural: 'Avis des maquilleuses' },
	admin: {
		defaultColumns: ['createdAt', 'kind', 'pro', 'quotedAs', 'consentAt', 'withdrawnAt'],
		description:
			'Les idées, les problèmes et les témoignages envoyés depuis l’espace des maquilleuses. Un témoignage ne se cite que si l’accord est donné et n’est pas retiré, sur le site et les réseaux, jamais en publicité payante, sous la signature indiquée, sans changer le sens du texte.',
		hidden: hiddenExceptAdmin,
	},
	defaultSort: '-createdAt',
	access: {
		read: adminOnly,
		create: () => false,
		update: () => false,
		delete: adminOnly,
	},
	fields: [
		{ name: 'pro', label: 'Compte', type: 'relationship', relationTo: 'pros', index: true },
		{
			name: 'kind',
			label: 'Nature',
			type: 'select',
			required: true,
			options: FEEDBACK_KINDS.map(kind => ({ label: FEEDBACK_KIND_LABELS[kind], value: kind })),
		},
		{
			name: 'message',
			label: 'Message',
			type: 'textarea',
			required: true,
			minLength: FEEDBACK_LIMITS.min,
			maxLength: FEEDBACK_LIMITS.max,
		},
		{
			// Computed by the server from her profile when she ticks the box, emptied when she takes her consent back.
			name: 'quotedAs',
			label: 'Signature',
			type: 'text',
		},
		{ name: 'consentAt', label: 'Accord donné le', type: 'date', admin: DAY_AND_TIME },
		{ name: 'withdrawnAt', label: 'Accord retiré le', type: 'date', admin: DAY_AND_TIME },
	],
}
