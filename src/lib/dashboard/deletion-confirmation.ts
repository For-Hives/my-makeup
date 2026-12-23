import { z } from 'zod'

/**
 * What the form and the server share about deleting an account (ticket 141): what she retypes, the
 * strict schema of the request, the messages and the answer. Pure: the browser loads this file.
 */

/** The longest confirmation read (the limit of the sign-in password): a longer one is refused as wrong. */
export const CONFIRMATION_MAX = 1024

export type ConfirmationMode = 'mot-de-passe' | 'email'

/** The account of a provider that gave no password to the user: Google and Facebook. */
const PASSWORDLESS_PROVIDERS: readonly string[] = ['google', 'facebook']

/** What she retypes: her password, or her address when her account came from Google or Facebook. */
export const confirmationMode = (compte: object): ConfirmationMode =>
	'legacyProvider' in compte &&
	typeof compte.legacyProvider === 'string' &&
	PASSWORDLESS_PROVIDERS.includes(compte.legacyProvider)
		? 'email'
		: 'mot-de-passe'

/** One field, nothing else: a key of more refuses the whole request. */
export const deletionSchema = z.strictObject({ confirmation: z.string().max(CONFIRMATION_MAX) })

export interface DeletionValues extends Record<string, unknown> {
	confirmation: string
}

export const DELETION_MESSAGES = {
	echec: 'Ton compte n’est pas supprimé. Réessaie.',
	motDePasse: 'Ce n’est pas le bon mot de passe.',
	email: 'Ce n’est pas l’adresse email de ton compte.',
	freine: 'Trop d’essais. Réessaie dans quelques minutes.',
	session: 'Tu es déconnectée. Reconnecte-toi, puis recommence.',
	stockage: 'Ton compte n’est pas supprimé. Réessaie dans quelques minutes.',
} as const

export type DeletionResult = { ok: true } | { ok: false; message: string; session?: 'expiree'; freine?: true }
