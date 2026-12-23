import { ART_LINK, ART_NOTICE } from '@/components/art/form-classes'
import { signInUrl } from '@/lib/auth/return-to'
import { FEEDBACK_MESSAGES, FEEDBACK_PATH } from '@/lib/feedback/feedback'

/** A link of the page « Ton avis ». */
export const LINK = `${ART_LINK} focus-visible:outline-2 focus-visible:outline-indigo-700 focus-visible:outline-offset-2`

/** Why a gesture of « Ton avis » failed. Signed out, the way back opens in another tab: what she typed stays here. */
export function FeedbackFailure({ text }: { text: string }) {
	return (
		<p className={ART_NOTICE.error}>
			{text}
			{text === FEEDBACK_MESSAGES.signedOut ? (
				<>
					{' '}
					<a href={signInUrl(FEEDBACK_PATH)} target="_blank" rel="noopener" className={LINK}>
						Me reconnecter
						<span className="sr-only"> (nouvel onglet)</span>
					</a>
				</>
			) : null}
		</p>
	)
}
