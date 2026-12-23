import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AccountArrivalEvent } from '@/components/analytics/AccountFunnel'
import { SignOutButtons } from '@/components/auth/SignOutButtons'
import { AccountDeletion } from '@/components/dashboard/AccountDeletion'
import { AvailabilitySwitch } from '@/components/dashboard/AvailabilitySwitch'
import { FeedbackAccountCard, FeedbackInvite } from '@/components/dashboard/FeedbackCards'
import { ActivitySummary } from '@/components/dashboard/overview/AccountSummary'
import { CARD, TITLE } from '@/components/dashboard/overview/card'
import { OverviewHeader } from '@/components/dashboard/overview/OverviewHeader'
import { OverviewStatus } from '@/components/dashboard/overview/OverviewStatus'
import { PageOnline } from '@/components/dashboard/PageOnline'
import { PasswordChange } from '@/components/dashboard/PasswordChange'
import { QuoteRequests } from '@/components/dashboard/QuoteRequests'
import { RefreshSession } from '@/components/dashboard/RefreshSession'
import { body, display } from '@/components/direct-edit/fonts'
import { readCheck } from '@/lib/activity/store'
import { signInUrl } from '@/lib/auth/return-to'
import { requireArtist } from '@/lib/auth/session'
import { activityView } from '@/lib/dashboard/activity'
import { isAvailable } from '@/lib/dashboard/availability'
import { readPasswordChangeMode } from '@/lib/dashboard/change-password'
import { confirmationMode } from '@/lib/dashboard/deletion-confirmation'
import { ensureProfile } from '@/lib/dashboard/empty-profile'
import { greetingName } from '@/lib/dashboard/greeting'
import { artistProfile, profileId } from '@/lib/dashboard/my-profile'
import { hasRequiredStep, pageIsOnline, profileProgress } from '@/lib/dashboard/progress'
import { publicAddress } from '@/lib/dashboard/public-address'
import { requestUser } from '@/lib/dashboard/request'
import { serverEnv } from '@/lib/env'
import { inviteIsOpen } from '@/lib/feedback/feedback'
import { readMyQuotes } from '@/lib/quote/dashboard'
import { saveMyAvailability } from './actions'
import { closeMyFeedbackInvite } from './avis/actions'
import { deleteMyAccountAction } from './deletion-actions'
import { changeMyPasswordAction, requestSetPasswordLinkAction } from './password-actions'
import { markMyQuoteRequest } from './quote-actions'

// Read per request: it depends on the session, and the build has no database. A page that reads
// the session is never shared nor stored (`private, no-store`, ticket 075).
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Mon espace' }

/**
 * « Mon espace » is a summary (issue 1073; decision of 24/10/2026), read in two seconds between two clients: her quote
 * requests, where her page stands and the one thing to do next (a link to its block of the edit mode), her account. Her profile is
 * changed in the edit mode (`/auth/apercu-profil?mode=edition`) and nowhere else: no editor of her photo, name, zone,
 * services, contacts or networks lives here. The page hands the browser plain text, nothing of the account nor of the
 * session.
 */
export default async function ProfilePage() {
	const artist = await requireArtist('/auth/profil')
	const context = await requestUser()
	if (context === null) return redirect(signInUrl('/auth/profil'))
	// An account that came without a profile (some accounts of the old site) gets an empty one here, made by the server.
	await ensureProfile(context.payload, context.utilisateur)
	const profile = await artistProfile(context.payload, context.utilisateur)
	if (profile === null) throw new Error('Le profil de la maquilleuse n’a pas pu être créé.')
	const progress = profileProgress(profile)
	// Her quote requests (issue 1003): shown when the site offers the form, and as long as she holds one.
	// No view counter here (05/11/2026): the views are still counted, for the team only.
	const allProfileId = await profileId(context.payload, context.utilisateur)
	const myQuotes = allProfileId === null ? [] : await readMyQuotes(context.payload, allProfileId)
	const showQuotes =
		(serverEnv().quoteRequests && profile.status === 'published') || myQuotes === null || myQuotes.length > 0
	const hasQuotes = myQuotes !== null && myQuotes.length > 0
	const quotes = <QuoteRequests quotes={myQuotes} mark={markMyQuoteRequest} />
	// Her SIRET and where its check stands: for her eyes only (issue 1004).
	const activity = activityView(profile.siret, await readCheck(context.payload, profile.id))
	const invited = pageIsOnline(progress) && inviteIsOpen(context.utilisateur)

	return (
		<main
			className={`${display.variable} ${body.variable} flex-1 bg-[#FAF7F5] px-4 py-8 font-body text-[#1A1417] sm:py-10`}
		>
			<div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
				<RefreshSession expire={artist.expire} />
				{progress.etat === 'vide' ? <AccountArrivalEvent /> : null}
				<OverviewHeader
					greeting={`Bonjour ${greetingName({ firstName: profile.firstName, accountName: artist.name })}`}
					nextStep={hasRequiredStep(progress)}
				/>
				{hasQuotes ? quotes : null}
				<OverviewStatus progress={progress}>
					{pageIsOnline(progress) && profile.slug ? <PageOnline adresse={publicAddress(profile.slug)} /> : null}
					{/* On a page the team hid, the switch would change nothing. */}
					{progress.etat === 'masque' ? null : (
						<div data-testid="carte-disponibilite" className="mt-3 border-[#E6DCD5] border-t pt-2">
							<AvailabilitySwitch disponible={isAvailable(profile.available)} envoyer={saveMyAvailability} />
						</div>
					)}
				</OverviewStatus>
				{showQuotes && !hasQuotes ? quotes : null}
				{invited ? <FeedbackInvite close={closeMyFeedbackInvite} /> : null}
				<section aria-labelledby="mon-compte" data-testid="mon-compte" className={CARD}>
					<h2 id="mon-compte" className={TITLE}>
						Mon compte
					</h2>
					<div className="mt-2 divide-y divide-[#E6DCD5]">
						<ActivitySummary view={activity} />
						<PasswordChange
							mode={await readPasswordChangeMode(context.payload, artist.id)}
							envoyer={changeMyPasswordAction}
							demanderLien={requestSetPasswordLinkAction}
						/>
						{invited ? null : <FeedbackAccountCard />}
						<SignOutButtons />
						<AccountDeletion mode={confirmationMode(context.utilisateur)} envoyer={deleteMyAccountAction} />
					</div>
				</section>
			</div>
		</main>
	)
}
