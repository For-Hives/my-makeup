import { profilePath } from '../slug'
import { googleItems, type MissingItem, missingItems } from './draft-notice'
import { HIDDEN_CONTACT_EMAIL, type Progress } from './progress'

/**
 * What the banner at the top of her page in edit mode says (issue 1072): whether her page is visible to everyone and,
 * when it is not, everything that is missing, each point a link to its block. Nothing is computed here: the state and
 * the points come from `profileProgress`, which reads the single rule of a profile (src/lib/profile/completeness.ts),
 * and the block of each point from `CRITERION_BLOCK` (src/lib/dashboard/edit-blocks.ts). Pure, no server code.
 */

export type EditBanner =
	/** Not visible yet: nothing, or not enough, is filled (`draft` when entirely empty). */
	| { state: 'draft' | 'incomplete'; items: readonly MissingItem[] }
	/** Visible to everyone: the way to the public page. `paused` when she set herself unavailable. `google`: what Google still lacks. */
	| { state: 'publishable'; href: string; paused: boolean; google: readonly MissingItem[] }
	/** Hidden by the team: no list, there is nothing she can fill to change it. */
	| { state: 'hidden' | 'suspended' | 'internal'; note: string }

function hiddenNote(reason: string | null): string {
	const said = reason === null ? '' : `Motif : ${reason} `
	return `${said}Écris-nous à ${HIDDEN_CONTACT_EMAIL} pour en parler.`
}

const INTERNAL_NOTE = 'Ce compte est celui de l’équipe : son profil n’est jamais publiable, et Google ne le trouve pas.'

export function editBanner(
	progress: Pick<Progress, 'etat' | 'manques' | 'enPause' | 'reason'>,
	profile: { slug: string; moderationAction?: string | null }
): EditBanner {
	switch (progress.etat) {
		case 'masque':
			return {
				state: profile.moderationAction === 'suspend' ? 'suspended' : 'hidden',
				note: hiddenNote(progress.reason),
			}
		case 'interne':
			return { state: 'internal', note: INTERNAL_NOTE }
		case 'publiable':
			return {
				state: 'publishable',
				href: profilePath(profile.slug),
				paused: progress.enPause,
				google: googleItems(progress),
			}
		case 'vide':
			return { state: 'draft', items: missingItems(progress) }
		default:
			return { state: 'incomplete', items: missingItems(progress) }
	}
}
