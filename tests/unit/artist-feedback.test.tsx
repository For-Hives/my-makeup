import { describe, expect, test } from 'bun:test'
import { act, type ReactNode, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { FeedbackAccountCard, FeedbackInvite } from '@/components/dashboard/FeedbackCards'
import { type FeedbackAction, FeedbackForm } from '@/components/dashboard/FeedbackForm'
import { TestimonialConsent, type WithdrawAction } from '@/components/dashboard/TestimonialConsent'
import { consentWithdrawnEmail, feedbackReceivedEmail, quotableDeletedEmail } from '@/lib/emails/feedback'
import {
	checkFeedback,
	consentText,
	FEEDBACK_MESSAGES,
	type FeedbackState,
	inviteIsOpen,
	isQuotable,
	readFeedbackValues,
} from '@/lib/feedback/feedback'
import { signatureOf } from '@/lib/feedback/signature'
import { openWindow } from '../support/dom-react'
import { pageText } from '../support/page-text'

/**
 * What a makeup artist tells the team from her space: the pure rules, the two cards, the form and the consent. The
 * server and the database are in tests/integration/artist-feedback.test.ts, the browser in tests/e2e/artist-feedback.spec.ts.
 */

const values = (form: Record<string, unknown>) => readFeedbackValues({ get: name => form[name] })
const NOON = '2026-12-22T11:00:00.000Z'

/** The page of the form: it hands over what draws it again under another signature. */
function Page(props: {
	draw: (quotedAs: string) => ReactNode
	onDraw: (setQuotedAs: (quotedAs: string) => void) => void
}) {
	const [quotedAs, setQuotedAs] = useState('Léa, Annecy')
	props.onDraw(setQuotedAs)
	return props.draw(quotedAs)
}

describe('ce qu’elle envoie', () => {
	test('sans nature et sans texte, chaque champ dit ce qui manque', () => {
		expect(checkFeedback(values({}))).toEqual({
			ok: false,
			errors: { kind: 'Choisis un type d’avis.', message: 'Écris au moins 10 caractères.' },
		})
		expect(checkFeedback(values({ kind: 'autre', message: 'Un texte assez long.' }))).toEqual({
			ok: false,
			errors: { kind: FEEDBACK_MESSAGES.kind },
		})
	})

	test('de 10 à 2000 caractères, espaces autour retirés, un retour à la ligne compte pour un', () => {
		const message = (texte: string) => checkFeedback(values({ kind: 'idea', message: texte }))
		expect(message('  123456789  ').ok).toBe(false)
		expect(message('  1234567890  ')).toEqual({ ok: true, kind: 'idea', message: '1234567890' })
		expect(message('a'.repeat(2000)).ok).toBe(true)
		expect(message('a'.repeat(2001))).toEqual({
			ok: false,
			errors: { message: '2000 caractères maximum.' },
		})
		expect(message(`${'a'.repeat(1998)}\r\nb`).ok).toBe(true)
		expect(message('Une ligne\r\nune \0autre')).toEqual({ ok: true, kind: 'idea', message: 'Une ligne\nune autre' })
	})

	test('la case ne vaut que cochée', () => {
		expect(values({}).consent).toBe(false)
		expect(values({ consent: '' }).consent).toBe(false)
		expect(values({ consent: 'on' }).consent).toBe(true)
	})
})

describe('la signature : le prénom et le lieu, rien d’autre', () => {
	test('prénom et commune ; à l’étranger, la ville saisie', () => {
		expect(signatureOf({ firstName: ' Léa ', city: { name: 'Annecy' } })).toEqual({
			complete: true,
			quotedAs: 'Léa, Annecy',
		})
		expect(signatureOf({ firstName: 'Léa', zoneKind: 'countries', countries: ['CH'], town: 'Genève' })).toEqual({
			complete: true,
			quotedAs: 'Léa, Genève',
		})
	})

	test('plusieurs pays, ou un pays sans ville : les pays, car le profil n’y accepte ou n’y demande pas de ville', () => {
		const abroad = (countries: string[], town?: string) =>
			signatureOf({ firstName: 'Léa', zoneKind: 'countries', countries, town: town ?? null })
		expect(abroad(['FR', 'CH'])).toEqual({ complete: true, quotedAs: 'Léa, France et Suisse' })
		// A town left over from before the second country is not hers alone any more.
		expect(abroad(['BE', 'LU'], 'Arlon')).toEqual({ complete: true, quotedAs: 'Léa, Belgique et Luxembourg' })
		expect(abroad(['BE'])).toEqual({ complete: true, quotedAs: 'Léa, Belgique' })
		expect(abroad([])).toEqual({ complete: false, missing: 'place' })
	})

	test('sans prénom ou sans ville, elle dit le bloc à compléter', () => {
		expect(signatureOf(null)).toEqual({ complete: false, missing: 'identity' })
		expect(signatureOf({ firstName: '', city: { name: 'Annecy' } })).toEqual({ complete: false, missing: 'identity' })
		expect(signatureOf({ firstName: 'null', city: { name: 'Annecy' } })).toEqual({
			complete: false,
			missing: 'identity',
		})
		expect(signatureOf({ firstName: 'Léa', city: null })).toEqual({ complete: false, missing: 'place' })
	})
})

describe('quand un témoignage peut être cité', () => {
	test('un témoignage, un accord donné, pas de retrait : les trois ensemble', () => {
		expect(isQuotable({ pro: 1, kind: 'testimonial', consentAt: NOON })).toBe(true)
		expect(isQuotable({ pro: 1, kind: 'testimonial' })).toBe(false)
		expect(isQuotable({ pro: 1, kind: 'testimonial', consentAt: NOON, withdrawnAt: NOON })).toBe(false)
		expect(isQuotable({ pro: 1, kind: 'idea', consentAt: NOON })).toBe(false)
	})

	test('sans compte, plus personne ne peut retirer l’accord : il n’est plus citable', () => {
		expect(isQuotable({ pro: null, kind: 'testimonial', consentAt: NOON })).toBe(false)
	})

	test('son espace dit où en est l’accord', () => {
		const given = { pro: 1, kind: 'testimonial', consentAt: NOON, quotedAs: 'Léa, Annecy' } as const
		expect(consentText(given)).toBe('On peut le publier, signé « Léa, Annecy ».')
		expect(consentText({ ...given, withdrawnAt: NOON })).toBe('Accord retiré')
		expect(consentText({ pro: 1, kind: 'testimonial' })).toBe('Lu par l’équipe seulement')
		// Never « On peut le publier » when the one rule says no.
		expect(consentText({ ...given, pro: null })).toBe('Lu par l’équipe seulement')
	})

	test('l’invitation est ouverte tant que rien ne l’a fermée', () => {
		expect(inviteIsOpen({ id: 1 })).toBe(true)
		expect(inviteIsOpen({ id: 1, feedbackInviteClosedAt: null })).toBe(true)
		expect(inviteIsOpen({ id: 1, feedbackInviteClosedAt: NOON })).toBe(false)
	})
})

describe('les courriels à l’équipe', () => {
	test('ils disent la nature et l’accord, et mènent à la fiche', () => {
		expect(feedbackReceivedEmail({ id: 12, kind: 'idea', quotable: false })).toMatchObject({
			sujet: 'Nouvel avis d’une maquilleuse : une idée',
			paragraphes: ['Une maquilleuse a envoyé un avis depuis son espace. Son texte se lit dans l’administration.'],
			action: { libelle: 'Lire l’avis', chemin: '/admin/collections/artist-feedback/12' },
		})
		expect(feedbackReceivedEmail({ id: 12, kind: 'testimonial', quotable: true }).paragraphes[1]).toBe(
			'Elle autorise sa citation.'
		)
		expect(feedbackReceivedEmail({ id: 12, kind: 'testimonial', quotable: false }).paragraphes[1]).toBe(
			'Elle n’autorise pas sa citation.'
		)
		expect(consentWithdrawnEmail(12)).toMatchObject({
			sujet: 'Accord retiré pour un témoignage',
			paragraphes: [
				'Une maquilleuse ne veut plus que son témoignage n° 12 soit cité. S’il a été publié quelque part, retire-le.',
			],
			action: { libelle: 'Voir le témoignage' },
		})
	})

	test('un compte supprimé avec des témoignages citables : leurs numéros, sans lien vers une fiche disparue', () => {
		const one = quotableDeletedEmail([12])
		expect(one).toMatchObject({
			sujet: 'Témoignage supprimé avec un compte',
			paragraphes: [
				'Un compte a été supprimé avec son témoignage n° 12, qui pouvait être cité. S’il a été publié quelque part, retire-le.',
			],
		})
		expect(one.action).toBeUndefined()
		expect(quotableDeletedEmail([12, 15]).paragraphes[0]).toContain(
			'ses témoignages n° 12, 15, qui pouvaient être cités'
		)
	})
})

describe('l’invitation et la ligne de « Mon compte »', () => {
	test('l’invitation mène à la page et se ferme ; la ligne du compte mène à la même page', () => {
		const invite = renderToStaticMarkup(<FeedbackInvite close={async () => undefined} />)
		expect(pageText(invite)).toContain('Ton avis sur My Makeup ?')
		expect(invite).toContain('href="/auth/profil/avis"')
		expect(invite).toContain('Non merci')
		const line = renderToStaticMarkup(<FeedbackAccountCard />)
		expect(line).toContain('href="/auth/profil/avis"')
		expect(pageText(line)).toContain('Ton avis, tes témoignages')
	})
})

describe('le formulaire et l’accord, dans une fenêtre', () => {
	const dom = openWindow()
	const COMPLETE = '/auth/apercu-profil?mode=edition#bloc-identite'
	const form = (
		send: FeedbackAction,
		quotedAs: string | null = 'Léa, Annecy',
		lacks: 'identity' | 'place' = 'identity'
	) => (
		<FeedbackForm
			send={send}
			readSignature={async () => null}
			quotedAs={quotedAs}
			missing={quotedAs === null ? lacks : null}
			completeHref={COMPLETE}
			withdrawals={0}
		/>
	)
	const radio = (zone: ParentNode, kind: string) => {
		const found = zone.querySelector<HTMLInputElement>(`input[type="radio"][value="${kind}"]`)
		if (!found) throw new Error(`pas de choix ${kind}`)
		return found
	}
	const box = (zone: ParentNode) => zone.querySelector<HTMLInputElement>('input[name="consent"]')

	test('rien n’est choisi d’avance ; la case n’existe que pour un témoignage, et n’est jamais cochée d’avance', async () => {
		const zone = await dom.monter(form(async () => null))
		expect([...zone.querySelectorAll<HTMLInputElement>('input[type="radio"]')].some(({ checked }) => checked)).toBe(
			false
		)
		expect(box(zone)).toBeNull()
		await dom.cliquer(radio(zone, 'idea'))
		expect(box(zone)).toBeNull()
		await dom.cliquer(radio(zone, 'testimonial'))
		expect(box(zone)?.checked).toBe(false)
		expect(zone.textContent).toContain(
			'My Makeup peut le publier sur son site et ses réseaux, jamais en pub payante, signé « Léa, Annecy » (facultatif).'
		)
		// Said before she ticks it: she can take it back.
		expect(zone.querySelector(`#${box(zone)?.getAttribute('aria-describedby')}`)?.textContent).toBe(
			'Tu peux retirer ton accord ici.'
		)
		// Going away and back never leaves it ticked.
		const ticked = box(zone)
		if (ticked) await dom.cliquer(ticked)
		await dom.cliquer(radio(zone, 'problem'))
		await dom.cliquer(radio(zone, 'testimonial'))
		expect(box(zone)?.checked).toBe(false)
	})

	test('la signature affichée part avec la case, et une case cochée ne passe jamais sous une autre signature', async () => {
		const sent: unknown[] = []
		let show: (quotedAs: string) => void = () => undefined
		const send: FeedbackAction = async (_previous, data) => {
			sent.push([data.get('signature'), data.get('consent')])
			return { values: readFeedbackValues(data), failure: FEEDBACK_MESSAGES.notSaved }
		}
		const zone = await dom.monter(
			<Page
				draw={quotedAs => form(send, quotedAs)}
				onDraw={setQuotedAs => {
					show = setQuotedAs
				}}
			/>
		)
		await dom.cliquer(radio(zone, 'testimonial'))
		await dom.cliquer(box(zone) as HTMLInputElement)
		await dom.cliquer(dom.bouton('Envoyer'))
		await dom.attendre(() => zone.querySelector('[role="alert"] p'))
		expect(sent).toEqual([['Léa, Annecy', 'on']])
		expect(box(zone)?.checked).toBe(true)
		// Her town changed in another tab, and the page was read again.
		await act(async () => show('Léa, Nantes'))
		expect(zone.textContent).toContain('signé « Léa, Nantes »')
		expect(box(zone)?.checked).toBe(false)
	})

	test('un lien du formulaire s’ouvre dans un autre onglet : ce qu’elle a écrit reste', async () => {
		for (const [quotedAs, href] of [
			['Léa, Annecy', '/politique-de-confidentialite#avis-des-maquilleuses'],
			[null, COMPLETE],
		] as const) {
			const zone = await dom.monter(form(async () => null, quotedAs))
			await dom.cliquer(radio(zone, 'testimonial'))
			expect([...zone.querySelectorAll('a')].map(a => [a.getAttribute('href'), a.target, a.rel])).toEqual([
				[href, '_blank', 'noopener'],
			])
		}
	})

	test('sans prénom ou sans ville : pas de case, une phrase et le lien vers le bon bloc', async () => {
		const zone = await dom.monter(form(async () => null, null))
		await dom.cliquer(radio(zone, 'testimonial'))
		expect(box(zone)).toBeNull()
		expect(zone.textContent).toContain('Pour qu’on le publie, ajoute ton prénom et ta ville.')
		expect(zone.querySelector(`a[href="${COMPLETE}"]`)?.textContent).toBe('Compléter mon profil (nouvel onglet)')
		// Only what is missing is asked for.
		const placeOnly = await dom.monter(form(async () => null, null, 'place'))
		await dom.cliquer(radio(placeOnly, 'testimonial'))
		expect(placeOnly.textContent).toContain('Pour qu’on le publie, ajoute ta ville.')
	})

	test('un refus rend le choix, le texte et la case, et le premier champ en erreur prend le focus', async () => {
		const zone = await dom.monter(
			form(async (_previous, data) => ({
				values: readFeedbackValues(data),
				errors: { message: FEEDBACK_MESSAGES.tooShort },
			}))
		)
		await dom.cliquer(radio(zone, 'testimonial'))
		const ticked = box(zone)
		if (ticked) await dom.cliquer(ticked)
		await dom.saisir(dom.champ('Ton message'), 'court')
		await dom.cliquer(dom.bouton('Envoyer'))
		await dom.attendre(() => zone.querySelector('[data-testid="erreur-message"]')?.textContent)
		expect(radio(zone, 'testimonial').checked).toBe(true)
		expect(box(zone)?.checked).toBe(true)
		expect(dom.champ('Ton message').value).toBe('court')
		expect(dom.champ('Ton message').getAttribute('aria-invalid')).toBe('true')
		expect(dom.w.document.activeElement).toBe(dom.champ('Ton message'))
	})

	test('sans choix, c’est le premier choix qui prend le focus', async () => {
		const zone = await dom.monter(
			form(async (_previous, data) => ({ values: readFeedbackValues(data), errors: { kind: FEEDBACK_MESSAGES.kind } }))
		)
		await dom.cliquer(dom.bouton('Envoyer'))
		await dom.attendre(() => zone.querySelector('[data-testid="erreur-kind"]')?.textContent)
		expect(dom.w.document.activeElement).toBe(radio(zone, 'idea'))
	})

	test('une requête qui échoue en route garde le texte et le dit', async () => {
		const zone = await dom.monter(
			form(async () => {
				throw new Error('Failed to fetch')
			})
		)
		await dom.cliquer(radio(zone, 'idea'))
		await dom.saisir(dom.champ('Ton message'), 'Une idée pour le site.')
		await dom.cliquer(dom.bouton('Envoyer'))
		await dom.attendre(() => zone.querySelector('[role="alert"] p'))
		expect(zone.querySelector('[role="alert"]')?.textContent).toBe(FEEDBACK_MESSAGES.notSaved)
		expect(dom.champ('Ton message').value).toBe('Une idée pour le site.')
	})

	test('un double clic n’envoie qu’un message ; la confirmation prend le focus, puis un formulaire vide revient', async () => {
		let sends = 0
		let answer: (state: FeedbackState) => void = () => undefined
		const zone = await dom.monter(
			form(() => {
				sends++
				return new Promise(resolve => {
					answer = resolve
				})
			})
		)
		await dom.cliquer(radio(zone, 'testimonial'))
		await dom.saisir(dom.champ('Ton message'), 'Je reçois plus de demandes.')
		const button = dom.bouton('Envoyer')
		await dom.cliquer(button)
		await dom.cliquer(button)
		expect(sends).toBe(1)
		answer({ sent: { kind: 'testimonial', quotedAs: null } })
		const confirmation = await dom.attendre(() => zone.querySelector('[data-testid="avis-envoye"]'))
		expect(confirmation.textContent).toBe('Merci !')
		expect(dom.w.document.activeElement).toBe(confirmation)

		await dom.cliquer(dom.bouton('Écrire encore'))
		expect(dom.champ('Ton message').value).toBe('')
		expect(radio(zone, 'testimonial').checked).toBe(false)
		// The button is gone: the focus is on the first choice, not lost on the page.
		expect(dom.w.document.activeElement).toBe(radio(zone, 'idea'))
	})

	test('« Retirer mon accord » envoie le numéro du témoignage, et dit un échec sans rien promettre', async () => {
		const sent: unknown[] = []
		const withdraw: WithdrawAction = async (_previous, data) => {
			sent.push(data.get('id'))
			return { failure: FEEDBACK_MESSAGES.notWithdrawn }
		}
		const zone = await dom.monter(
			<TestimonialConsent id={12} text="On peut le publier, signé « Léa, Annecy »." quotable withdraw={withdraw} />
		)
		await dom.cliquer(dom.bouton('Retirer mon accord'))
		await dom.attendre(() => zone.querySelector('[role="alert"] p'))
		expect(sent).toEqual(['12'])
		expect(zone.querySelector('[role="alert"]')?.textContent).toBe(
			'Ton accord n’est pas retiré. Réessaie ou écris à contact@my-makeup.fr.'
		)
	})

	test('déconnectée, le retrait le dit et donne le lien pour revenir, dans un autre onglet', async () => {
		const zone = await dom.monter(
			<TestimonialConsent
				id={12}
				text="Oui"
				quotable
				withdraw={async () => ({ failure: FEEDBACK_MESSAGES.signedOut })}
			/>
		)
		await dom.cliquer(dom.bouton('Retirer mon accord'))
		await dom.attendre(() => zone.querySelector('[role="alert"] p'))
		expect(zone.querySelector('[role="alert"]')?.textContent).toBe('Tu es déconnectée. Me reconnecter (nouvel onglet)')
		const link = zone.querySelector<HTMLAnchorElement>('[role="alert"] a')
		expect([link?.getAttribute('href'), link?.target]).toEqual([
			'/auth/signin?callbackUrl=%2Fauth%2Fprofil%2Favis',
			'_blank',
		])
	})

	test('sans accord à retirer, pas de bouton', async () => {
		const zone = await dom.monter(
			<TestimonialConsent id={12} text="Lu par l’équipe seulement" quotable={false} withdraw={async () => null} />
		)
		expect(zone.querySelector('button')).toBeNull()
	})
})
