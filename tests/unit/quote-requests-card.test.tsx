import { describe, expect, test } from 'bun:test'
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
			['Pas encore répondu', 'Pas encore répondu à Cliente 1'],
		])
	})

	test('une lecture ratée n’est pas dite « aucune »', async () => {
		expect((await card(null)).textContent).toContain('Demandes indisponibles')
		expect((await card([])).textContent).toContain('Aucune pour l’instant')
	})
})
