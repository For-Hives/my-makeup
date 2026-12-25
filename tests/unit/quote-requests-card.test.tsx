import { describe, expect, test } from 'bun:test'
import { act, useState } from 'react'
import { QuoteRequests } from '@/components/dashboard/QuoteRequests'
import type { MyQuote } from '@/lib/quote/dashboard'
import type { QuoteStatus } from '@/lib/quote/request'
import { openWindow } from '../support/dom-react'

/** The card « Demandes de devis » of her space (issue 1003): the latest in view, the older ones folded. Made-up people. */

const jsdomWindow = openWindow()

const quote = (id: number, status: QuoteStatus = 'answered'): MyQuote => ({
	id,
	status,
	eventDate: '2028-06-12',
	place: 'Annecy',
	serviceType: 'wedding',
	message: 'Mariage civil.',
	clientFirstName: `Cliente ${id}`,
	clientEmail: `cliente-${id}@example.test`,
	clientPhone: null,
	receivedAt: '2027-12-01T10:00:00.000Z',
})
const card = (quotes: MyQuote[] | null) => jsdomWindow.monter(<QuoteRequests quotes={quotes} mark={async () => {}} />)
const fold = (zone: Element) => zone.querySelector('details')

/** The page of the card: it hands over what draws it again with other quotes. */
function Page({ first, onDraw }: { first: MyQuote[]; onDraw: (setQuotes: (quotes: MyQuote[]) => void) => void }) {
	const [quotes, setQuotes] = useState(first)
	onDraw(setQuotes)
	return <QuoteRequests quotes={quotes} mark={async () => {}} />
}

describe('la carte des demandes', () => {
	test('trois demandes en vue, les plus anciennes repliées, aucune perdue', async () => {
		const zone = await card([1, 2, 3, 4, 5].map(id => quote(id)))
		expect(zone.querySelectorAll('[data-testid="mon-devis"]')).toHaveLength(5)
		expect(fold(zone)?.querySelectorAll('[data-testid="mon-devis"]')).toHaveLength(2)
		expect(fold(zone)?.open).toBe(false)
		expect(zone.querySelector('summary')?.textContent).toBe('Voir les autres (2)')
	})

	test('une nouvelle demande n’est jamais cachée', async () => {
		const zone = await card([quote(1), quote(2), quote(3), quote(4, 'new')])
		expect(fold(zone)?.open).toBe(true)
	})

	/** The card, and what the page does after « J’ai répondu »: it is drawn again with what is stored. */
	async function livingCard(first: MyQuote[]) {
		let show: (quotes: MyQuote[]) => void = () => undefined
		const zone = await jsdomWindow.monter(
			<Page
				first={first}
				onDraw={setQuotes => {
					show = setQuotes
				}}
			/>
		)
		return { zone, redraw: (quotes: MyQuote[]) => act(async () => show(quotes)) }
	}

	test('« J’ai répondu » sur une demande dépliée : le repli reste ouvert, le bouton garde le focus', async () => {
		const { zone, redraw } = await livingCard([quote(1), quote(2), quote(3), quote(4, 'new')])
		const button = jsdomWindow.bouton('J’ai répondu à Cliente 4', zone)
		button.focus()

		await redraw([quote(1), quote(2), quote(3), quote(4)])

		expect(fold(zone)?.open).toBe(true)
		const focused = jsdomWindow.w.document.activeElement
		expect(focused?.textContent).toBe('Annuler')
		expect(focused?.closest('details')?.open).toBe(true)
	})

	test('refermé par elle, il le reste ; une nouvelle demande qui y descend le rouvre', async () => {
		const { zone, redraw } = await livingCard([quote(1), quote(2), quote(3), quote(4, 'new')])
		const details = fold(zone)
		if (details) details.open = false
		await redraw([quote(1), quote(2, 'new'), quote(3), quote(4, 'new')])
		expect(fold(zone)?.open).toBe(false)

		const other = await livingCard([quote(1, 'new'), quote(2, 'new'), quote(3, 'new'), quote(4)])
		expect(fold(other.zone)?.open).toBe(false)
		await other.redraw([quote(5, 'new'), quote(1, 'new'), quote(2, 'new'), quote(3, 'new'), quote(4)])
		expect(fold(other.zone)?.open).toBe(true)
	})

	test('trois ou moins : rien à déplier ; la durée de garde est dite', async () => {
		const zone = await card([quote(1, 'new')])
		expect(fold(zone)).toBeNull()
		expect(zone.textContent).toContain('Demandes effacées après 6 mois.')
	})

	test('chaque bouton nomme la cliente, et contient son texte visible', async () => {
		const names = async (status: QuoteStatus) =>
			[...(await card([quote(1, status)])).querySelectorAll('li a, li button')].map(node => [
				node.textContent,
				node.getAttribute('aria-label'),
			])
		expect(await names('new')).toEqual([
			['Répondre', 'Répondre à Cliente 1'],
			['J’ai répondu', 'J’ai répondu à Cliente 1'],
		])
		expect(await names('answered')).toEqual([
			['Répondre', 'Répondre à Cliente 1'],
			['Annuler', 'Annuler : pas encore répondu à Cliente 1'],
		])
	})

	test('une lecture ratée n’est pas dite « aucune »', async () => {
		expect((await card(null)).textContent).toContain('Demandes indisponibles')
		expect((await card([])).textContent).toContain('Aucune pour l’instant')
	})
})
