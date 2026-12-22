import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { FeedbackForm } from '@/components/dashboard/FeedbackForm'
import { CARD, SECONDARY, TITLE } from '@/components/dashboard/overview/card'
import { RefreshOnReturn } from '@/components/dashboard/RefreshOnReturn'
import { TestimonialConsent } from '@/components/dashboard/TestimonialConsent'
import { body, display } from '@/components/direct-edit/fonts'
import { signInUrl } from '@/lib/auth/return-to'
import { requireArtist } from '@/lib/auth/session'
import { editBlockHref } from '@/lib/dashboard/edit-blocks'
import { artistProfile } from '@/lib/dashboard/my-profile'
import { requestUser } from '@/lib/dashboard/request'
import { FEEDBACK_PATH, quoteHint } from '@/lib/feedback/feedback'
import { readMyTestimonials } from '@/lib/feedback/save'
import { signatureOf } from '@/lib/feedback/signature'
import { sendMyFeedback, withdrawMyConsent } from './actions'

// Read per request: it depends on the session, and the build has no database. Private and never indexed, like every
// page under `/auth/profil`.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Ton avis sur My Makeup' }

/**
 * Where she tells the team what she thinks of My Makeup: an idea, a problem or a testimonial, and the consent she gives
 * and takes back for each testimonial. A page with an address of its own, so that the way to take a consent back does
 * not depend on the invitation of « Mon espace », which closes for good.
 */
export default async function FeedbackPage() {
	await requireArtist(FEEDBACK_PATH)
	const context = await requestUser()
	if (context === null) return redirect(signInUrl(FEEDBACK_PATH))
	const signature = signatureOf(await artistProfile(context.payload, context.utilisateur))
	const testimonials = await readMyTestimonials(context.payload, context.utilisateur.id)
	const withdrawals = testimonials.filter(({ withdrawn }) => withdrawn).length
	const hint = quoteHint(testimonials, signature.complete)

	return (
		<main
			className={`${display.variable} ${body.variable} flex-1 bg-[#FAF7F5] px-4 py-8 font-body text-[#1A1417] sm:py-10`}
		>
			<div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
				<header>
					<h1 className="font-display font-medium text-3xl text-[#1A1417] sm:text-4xl">Ton avis sur My Makeup</h1>
					<p className={`mt-2 ${SECONDARY}`}>
						Dis-nous ce qui te manque, ce qui coince ou ce qui te plaît. Seule l’équipe le lit, sauf si tu nous
						autorises à citer ton témoignage.
					</p>
				</header>
				<section aria-label="Écrire à l’équipe" className={CARD}>
					{signature.complete ? null : <RefreshOnReturn />}
					<FeedbackForm
						send={sendMyFeedback}
						quotedAs={signature.complete ? signature.quotedAs : null}
						completeHref={editBlockHref(signature.complete ? null : signature.missing)}
						withdrawals={withdrawals}
					/>
				</section>
				{testimonials.length > 0 ? (
					<section aria-labelledby="mes-temoignages" data-testid="mes-temoignages" className={CARD}>
						<h2 id="mes-temoignages" className={TITLE}>
							Tes témoignages
						</h2>
						<ul className="mt-3 flex flex-col divide-y divide-[#E6DCD5]">
							{testimonials.map(({ id, message, quotable, consentText }) => (
								<li key={id} data-testid="mon-temoignage" className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
									<p className="whitespace-pre-line break-words">{message}</p>
									<TestimonialConsent id={id} text={consentText} quotable={quotable} withdraw={withdrawMyConsent} />
								</li>
							))}
						</ul>
						{hint === null ? null : <p className={`mt-4 text-sm ${SECONDARY}`}>{hint}</p>}
					</section>
				) : null}
			</div>
		</main>
	)
}
