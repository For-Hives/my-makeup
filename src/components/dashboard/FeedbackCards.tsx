import { pillClassName } from '@/components/art/pill-class'
import { FEEDBACK_PATH } from '@/lib/feedback/feedback'
import { CARD, SECONDARY, TITLE } from './overview/card'

// The lipstick of the space is for what leads to the edit mode: these links wear the ink.
const LINK = pillClassName({ size: 'sm' })

/**
 * The invitation to tell the team what she thinks, under « Ta page est en ligne ! ». Shown once in a life: « Non merci »
 * or a first message closes it for good, on every device. A plain form, so that it closes without JavaScript.
 */
export function FeedbackInvite({ close }: { close: () => Promise<void> }) {
	return (
		<section aria-labelledby="invitation-avis" data-testid="invitation-avis" className={CARD}>
			<h2 id="invitation-avis" className={TITLE}>
				Ton avis sur My Makeup
			</h2>
			<p className={`mt-2 ${SECONDARY}`}>
				Une idée, un souci, ou un mot sur ce que le site t’apporte ? Deux minutes suffisent, et l’équipe lit tout.
			</p>
			<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
				<a href={FEEDBACK_PATH} className={LINK}>
					Donner mon avis
				</a>
				<form action={close}>
					<button
						type="submit"
						className="inline-flex min-h-11 items-center px-2 font-medium text-[#554950] text-[15px] underline underline-offset-4 hover:text-[#1A1417] focus-visible:outline-2 focus-visible:outline-[#1A1417] focus-visible:outline-offset-2"
					>
						Non merci
					</button>
				</form>
			</div>
		</section>
	)
}

/** The way that stays, in « Mon compte », whatever became of the invitation: a consent must always be taken back somewhere. */
export function FeedbackAccountCard() {
	return (
		<section aria-labelledby="mes-avis" data-testid="mes-avis" className={CARD}>
			<h2 id="mes-avis" className={TITLE}>
				Mes avis sur My Makeup
			</h2>
			<p className={`mt-2 ${SECONDARY}`}>
				Propose une idée, signale un problème, ou gère l’accord donné pour un témoignage.
			</p>
			<a href={FEEDBACK_PATH} className={`${LINK} mt-4`}>
				Ouvrir mes avis
			</a>
		</section>
	)
}
