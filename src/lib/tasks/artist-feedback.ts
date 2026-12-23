import { ARTIST_FEEDBACK_COLLECTION } from '../../collections/ArtistFeedback'
import { importInProgress } from '../import-context'
import type { DailyTask } from './daily'

/**
 * The purge of what is left of the makeup artists whose account is gone. The deletion of an account takes its feedback
 * along (src/lib/account/deletion.ts); a row can outlive an account that went another way (the purge of the accounts
 * never confirmed, an older version of the site still running), and the database then empties its link. The privacy
 * policy says « tant que votre compte existe ». It reports a number, never a row.
 */
export const purgeOrphanFeedback: DailyTask = {
	nom: 'purge-avis-sans-compte',
	executer: async payload => {
		if (importInProgress()) return 0
		const { docs } = await payload.delete({
			collection: ARTIST_FEEDBACK_COLLECTION,
			depth: 0,
			overrideAccess: true,
			select: { kind: true },
			where: { pro: { exists: false } },
		})
		return docs.length
	},
}
