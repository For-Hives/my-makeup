import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { ActivitySummary } from '@/components/dashboard/overview/AccountSummary'
import { OverviewStatus } from '@/components/dashboard/overview/OverviewStatus'
import type { DashboardProfile } from '@/lib/dashboard/dashboard-profile'
import { blockAnchor, CRITERION_BLOCK } from '@/lib/dashboard/edit-blocks'
import { gaugePercent, type Missing, overviewStatus, profileProgress } from '@/lib/dashboard/progress'
import { editPath } from '@/lib/direct-edit/edit-mode'
import { CRITERIA } from '@/lib/profile/completeness'
import { ANNECY } from '../support/completeness-cases'
import { openWindow } from '../support/dom-react'

/**
 * « Mon espace » is a summary (issue 1073): the status of her profile, how far it is filled, what misses with a link
 * to the block of the edit mode that completes it, her views, and no editor of her profile. Made-up values only.
 */

const jsdomWindow = openWindow()

const PUBLISHABLE: DashboardProfile = {
	id: 1,
	firstName: 'Léa',
	lastName: 'Fictive',
	specialty: 'Mariage',
	description: 'Maquilleuse fictive. '.repeat(12),
	city: ANNECY,
	mainPicture: 5,
	serviceOffers: [{ name: 'Mariée', priceFrom: 120 }],
	networks: { instagram: 'studio.fictif' },
}

describe('le statut du profil', () => {
	test('publiable : visible de toutes', () => {
		expect(overviewStatus(profileProgress(PUBLISHABLE))).toMatchObject({ code: 'visible', paused: false })
	})

	test('publiable mais pas indexable : visible, et Google est dit à part', () => {
		const progress = profileProgress({ ...PUBLISHABLE, description: 'Court.', serviceOffers: [] })
		expect(overviewStatus(progress).code).toBe('visible')
		const html = renderToStaticMarkup(<OverviewStatus progress={progress} />)
		expect(html).toContain('Pour être sur Google')
		expect(renderToStaticMarkup(<OverviewStatus progress={profileProgress(PUBLISHABLE)} />)).not.toContain('Google')
	})

	test('vide : en brouillon ; incomplet, donc déjà dans la recherche : jamais « brouillon »', () => {
		expect(overviewStatus(profileProgress({ id: 2 }))).toMatchObject({
			code: 'draft',
			title: 'Ta page est en brouillon',
		})
		expect(overviewStatus(profileProgress({ ...PUBLISHABLE, networks: {} }))).toMatchObject({
			code: 'draft',
			title: 'Ta page est incomplète',
		})
	})

	test('masqué par l’équipe : le motif, jamais « visible »', () => {
		const progress = profileProgress({ ...PUBLISHABLE, status: 'hidden', reason: 'Photos hors sujet.' })
		expect(overviewStatus(progress)).toMatchObject({ code: 'hidden', title: 'L’équipe a masqué ta page' })
		const html = renderToStaticMarkup(<OverviewStatus progress={progress} />)
		expect(html).toContain('Raison : Photos hors sujet.')
		expect(html).not.toMatch(/est en ligne|publiable/)
	})

	test('en pause : la page reste visible, la recherche l’écarte', () => {
		const status = overviewStatus(profileProgress({ ...PUBLISHABLE, available: false }))
		expect(status).toMatchObject({ code: 'visible', title: 'Tu es en pause', paused: true })
	})
})

describe('l’avancement', () => {
	const missing = (requis: boolean, google = false): Missing => ({
		critere: 'description',
		texte: '',
		action: '',
		requis,
		google,
	})

	test('le pourcentage de la règle unique, jamais 100 % tant qu’un point indispensable manque', () => {
		expect(gaugePercent(profileProgress(PUBLISHABLE))).toBe(profileProgress(PUBLISHABLE).pourcentage)
		expect(gaugePercent({ pourcentage: 100, manques: [missing(true)] })).toBe(99)
		expect(gaugePercent({ pourcentage: 100, manques: [missing(false)] })).toBe(100)
		expect(gaugePercent({ pourcentage: 40, manques: [missing(true)] })).toBe(40)
		// a point that only Google asks for keeps the bar under 100 % too
		expect(gaugePercent({ pourcentage: 100, manques: [missing(false, true)] })).toBe(99)
	})
})

describe('la liste de ce qui manque', () => {
	test('chaque point mène au bloc de l’édition qui le complète', () => {
		const html = renderToStaticMarkup(<OverviewStatus progress={profileProgress({ id: 2 })} />)
		expect(html).toContain('Profil rempli à ')
		for (const criterion of CRITERIA) {
			const block = CRITERION_BLOCK[criterion]
			expect(html).toContain(`href="${editPath()}#${blockAnchor(block)}"`)
		}
		// Every link goes to the edit mode, never to an editor of this page.
		const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1] ?? '')
		expect(links.filter(link => link.startsWith('#carte-') || link.startsWith('#bloc-'))).toEqual([])
	})
})

describe('la vérification du SIRET', () => {
	test.each([
		['none', ''],
		['pending', 'Vérification en cours, environ un jour'],
		['active', 'Affiché sur ta page'],
		['ceased', 'Pas affiché : activité fermée. Vérifie ton SIRET.'],
		['not-found', 'Pas affiché : SIRET introuvable.'],
	] as const)('%s', async (state, note) => {
		const siret = state === 'none' ? null : '732 829 320 00074'
		const zone = await jsdomWindow.monter(<ActivitySummary view={{ siret, state, checkedOn: null }} />)
		const link = siret === null ? 'Ajouter mon SIRET' : 'Modifier mon SIRET'
		expect(zone.textContent).toBe(`Badge « Activité vérifiée »${note}${link}`)
	})
})

describe('aucun éditeur du profil sur « Mon espace »', () => {
	const ROOT = path.resolve(import.meta.dir, '../..')
	const page = readFileSync(path.join(ROOT, 'src/app/(front)/(dashboard)/auth/profil/page.tsx'), 'utf8')
	const imports = [...page.matchAll(/from '([^']+)'/g)].map(match => match[1] ?? '')

	test('la page n’importe aucun éditeur de photo, d’identité, de zone, de prestations, de coordonnées ni de réseaux', () => {
		const forbidden = imports.filter(
			source =>
				/dashboard\/(PhotoEditor|IdentityEditor|LocationEditor|PortfolioEditor|NetworksEditor|ContactDetailsEditor|DescriptionEditor|BulletsEditor|SectionCard|CollapsibleCards)$/.test(
					source
				) ||
				(/dashboard\/ListsEditors$/.test(source) && /ServiceOffersEditor|CoursesEditor/.test(page)) ||
				(source.includes('components/direct-edit') && !source.endsWith('/fonts'))
		)
		expect(forbidden).toEqual([])
		expect(page).not.toMatch(
			/saveMy(Identity|MainPicture|Location|ServiceOffers|ContactDetails|Networks|Portfolio|Description|Skills|Languages|Courses)\b/
		)
	})
})
