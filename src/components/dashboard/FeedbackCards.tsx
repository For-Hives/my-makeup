import { FEEDBACK_PATH } from '@/lib/feedback/feedback'
import { ACTION, CARD, LINK, ROW, TITLE } from './overview/card'
import { RowChevron } from './overview/Fold'

/**
 * The invitation to tell the team what she thinks, once her page is online. Shown once in a life: « Non merci »
 * or a first message closes it for good, on every device. A plain form, so that it closes without JavaScript.
 */
export function FeedbackInvite({ close }: { close: () => Promise<void> }) {
	return (
		<section aria-labelledby="invitation-avis" data-testid="invitation-avis" className={CARD}>
			<h2 id="invitation-avis" className={TITLE}>
				Ton avis sur My Makeup ?
			</h2>
			<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
				<a href={FEEDBACK_PATH} className={ACTION}>
					Donner mon avis
				</a>
				<form action={close}>
					<button type="submit" className={`${LINK} px-2`}>
						Non merci
					</button>
				</form>
			</div>
		</section>
	)
}

/**
 * The line that stays in « Mon compte », once the invitation is closed and while there is none: a consent must always be
 * taken back somewhere. It leads to the same page as the invitation, so the two are never shown together.
 */
export function FeedbackAccountCard() {
	return (
		<div data-testid="mes-avis">
			<a href={FEEDBACK_PATH} className={ROW}>
				Ton avis, tes témoignages
				<RowChevron />
			</a>
		</div>
	)
}
