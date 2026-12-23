import { ACTIVITY_NOTES, type ActivityView } from '@/lib/dashboard/activity'
import { editBlockHref } from '@/lib/dashboard/edit-blocks'
import { EDIT_LINK, SECONDARY } from './card'

/**
 * Her SIRET and the badge « Activité vérifiée » (issue 1073): where the check stands, for her eyes only. It is changed in
 * the block of the edit mode, which the link opens; nothing is typed here.
 */
export function ActivitySummary({ view }: { view: ActivityView }) {
	const note = ACTIVITY_NOTES[view.state]
	return (
		<div
			data-testid="activite"
			data-activity-state={view.state}
			className="flex flex-wrap items-center justify-between gap-x-4 py-1"
		>
			<div>
				<p className="font-medium">Badge « Activité vérifiée »</p>
				{note === null ? null : <p className={`text-sm ${SECONDARY}`}>{note}</p>}
			</div>
			<a className={EDIT_LINK} href={editBlockHref('siret')}>
				{view.siret === null ? 'Ajouter mon SIRET' : 'Modifier mon SIRET'}
			</a>
		</div>
	)
}
