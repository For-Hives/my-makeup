import { ViewLink } from '@/components/dashboard/ViewLink'
import { PREVIEW_PATH } from '@/lib/dashboard/preview'
import { editPath } from '@/lib/direct-edit/edit-mode'
import { PRIMARY, SECOND, SECONDARY } from './card'

/**
 * The top of « Mon espace » (issue 1073): who she is greeted as, and the way to her profile, which is changed in the edit
 * mode and nowhere else. The page has one lipstick button: « Modifier mon profil », or the next step of a draft
 * (`nextStep`). Each link counts one `profile_visibility` (ticket 147).
 */
export function OverviewHeader({ greeting, nextStep = false }: { greeting: string; nextStep?: boolean }) {
	return (
		<header className="flex flex-col gap-4">
			<div>
				<h1 className="font-display font-medium text-3xl text-[#1A1417] sm:text-4xl">Mon espace</h1>
				<p className={`mt-1 ${SECONDARY}`}>{greeting}</p>
			</div>
			<div className="flex flex-wrap gap-2 sm:gap-3">
				<ViewLink
					vue="edition"
					href={editPath()}
					data-testid="modifier-mon-profil"
					className={`${nextStep ? SECOND : PRIMARY} grow whitespace-nowrap sm:grow-0`}
				>
					Modifier mon profil
				</ViewLink>
				<ViewLink
					vue="publique"
					href={PREVIEW_PATH}
					data-testid="voir-mon-profil-public"
					className={`${SECOND} grow whitespace-nowrap sm:grow-0`}
				>
					Voir ma page
				</ViewLink>
			</div>
		</header>
	)
}
