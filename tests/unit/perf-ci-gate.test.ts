import { describe, expect, test } from 'bun:test'
import { CI_RUNS } from '../../scripts/perf/ci'
import {
	annotations,
	BLOCKING_FROM,
	blockingBudgetsAt,
	blockingFindings,
	budgetsAt,
	evaluate,
	exitCode,
	gateSummary,
	modeAt,
	RUNNER_LIMITS,
	STRICT_PERFORMANCE_FROM,
} from '../../scripts/perf/ci-gate'
import { type PageResult, PLAN_PAGES, type Run } from '../../scripts/perf/lighthouse-measure'

/**
 * Issue 984: the CI measures the four reference pages and judges them with the budgets of plan 02 §7.5, in warning
 * for two weeks and then in error. The simulated LCP and the performance score, which a CI runner cannot hold at the
 * value of the plan, block at a ceiling of their own; under it, a missed budget of the plan is said and does not block.
 * Nothing here runs Lighthouse: the runs are made up.
 */

const good = (surcharge: Partial<Run> = {}): Run => ({
	performance: 0.95,
	accessibility: 1,
	bestPractices: 1,
	seo: 1,
	seoWithoutCrawlable: 1,
	fcpMs: 900,
	lcpMs: 2000,
	cls: 0.01,
	tbtMs: 100,
	transferBytes: 400_000,
	scriptBytes: 170 * 1024,
	requests: 30,
	benchmarkIndex: 1000,
	load1: 0.2,
	...surcharge,
})

const pages = (surcharge: Partial<Run> = {}, only: readonly string[] = PLAN_PAGES): PageResult[] =>
	PLAN_PAGES.map(page => ({
		page,
		path: `/${page}`,
		runs: [1, 2, 3].map(() => good(only.includes(page) ? surcharge : {})),
	}))

const BEFORE = new Date('2026-10-30T10:00:00Z')
const AFTER = new Date(`${BLOCKING_FROM}T00:00:00Z`)
/** A day when everything is in force: the error mode, and the 90 the plan asks of the performance score. */
const TODAY = new Date('2026-12-19T12:00:00Z')

describe('le mode : avertissement deux semaines, puis blocage', () => {
	test('avant la date, avertissement ; à la date et après, erreur', () => {
		expect(BLOCKING_FROM).toBe('2026-11-06')
		expect(modeAt(new Date('2026-10-23T12:00:00Z'))).toBe('warn')
		expect(modeAt(new Date('2026-11-05T23:59:59Z'))).toBe('warn')
		expect(modeAt(AFTER)).toBe('error')
		expect(modeAt(new Date('2027-01-01T00:00:00Z'))).toBe('error')
	})

	test('la performance que le plan demande passe de 85 à 90 deux semaines après le début du blocage', () => {
		expect(STRICT_PERFORMANCE_FROM).toBe('2026-11-20')
		expect(budgetsAt(AFTER).performance).toBe(0.85)
		expect(budgetsAt(new Date('2026-11-19T23:59:59Z')).performance).toBe(0.85)
		expect(budgetsAt(new Date('2026-11-20T00:00:00Z')).performance).toBe(0.9)
	})
})

describe('ce qui bloque sur un serveur de CI', () => {
	test('les plafonds : LCP 4,0 s et performance 85 ; les autres budgets bloquent à la valeur du plan', () => {
		expect(RUNNER_LIMITS).toEqual({ lcpMs: 4000, performance: 0.85 })
		const plan = budgetsAt(TODAY)
		expect(blockingBudgetsAt(TODAY)).toEqual({ ...plan, lcpMs: 4000, performance: 0.85 })
	})

	test('un plafond ne durcit jamais un budget du plan : avant le 20/11, la performance bloque à 85 comme le plan', () => {
		expect(blockingBudgetsAt(AFTER).performance).toBe(0.85)
		expect(blockingBudgetsAt(AFTER).lcpMs).toBeGreaterThanOrEqual(budgetsAt(AFTER).lcpMs)
	})

	test('le niveau habituel du runner (LCP 3,2 à 3,7 s, performance 89) : dit en avertissement, code 0', () => {
		for (const lcpMs of [2600, 3200, 3700, 4000]) {
			const result = evaluate(pages({ lcpMs, performance: 0.89 }), TODAY)
			expect(result.mode).toBe('error')
			expect(result.findings).toHaveLength(8)
			expect(blockingFindings(result)).toEqual([])
			expect(exitCode(result)).toBe(0)
			const lines = annotations(result)
			expect(lines).toHaveLength(8)
			expect(lines.every(line => line.startsWith('::warning '))).toBe(true)
			expect(lines.every(line => line.includes('tenu, non bloquant'))).toBe(true)
			expect(lines.filter(line => line.includes('plafond de la CI ≤ 4,0 s tenu'))).toHaveLength(4)
			expect(lines.filter(line => line.includes('plafond de la CI ≥ 85 tenu'))).toHaveLength(4)
		}
	})

	test('un LCP au-dessus du plafond bloque, sur la seule page touchée, et l’annotation dit le plafond et le plan', () => {
		const result = evaluate(pages({ lcpMs: 4300 }, ['P03']), TODAY)
		expect(blockingFindings(result).map(f => `${f.page} ${f.name}`)).toEqual(['P03 LCP'])
		expect(exitCode(result)).toBe(1)
		expect(annotations(result)).toEqual([
			'::error title=Vitesse P03::P03 LCP : 4,3 s (plafond de la CI ≤ 4,0 s, le plan demande ≤ 2,5 s ; médiane des passages)',
		])
	})

	test('une performance sous 85 bloque ; entre 85 et 90 elle est dite sans bloquer', () => {
		const low = evaluate(pages({ performance: 0.84 }, ['P01']), TODAY)
		expect(blockingFindings(low).map(f => `${f.page} ${f.name}`)).toEqual(['P01 Performance'])
		expect(exitCode(low)).toBe(1)
		const middle = evaluate(pages({ performance: 0.87 }, ['P01']), TODAY)
		expect(middle.findings.map(f => `${f.page} ${f.name}`)).toEqual(['P01 Performance'])
		expect(exitCode(middle)).toBe(0)
	})

	test('le jugement se fait sur la médiane : un passage lent sur cinq ne bloque pas, trois sur cinq bloquent', () => {
		const withSlow = (slow: number): PageResult[] =>
			PLAN_PAGES.map(page => ({
				page,
				path: `/${page}`,
				runs: [1, 2, 3, 4, 5].map(pass => good({ lcpMs: pass <= slow ? 5200 : 3300 })),
			}))
		expect(exitCode(evaluate(withSlow(1), TODAY))).toBe(0)
		expect(exitCode(evaluate(withSlow(2), TODAY))).toBe(0)
		expect(exitCode(evaluate(withSlow(3), TODAY))).toBe(1)
	})

	test('la CI prend 5 passages par page', () => {
		expect(CI_RUNS).toBe(5)
	})

	test('le résumé de la poussée dit le verdict, les plafonds et chaque budget du plan manqué', () => {
		const calm = gateSummary(evaluate(pages({ lcpMs: 3400 }, ['P02']), TODAY), TODAY)
		expect(calm).toContain('**Rien de bloquant.** 1 budget(s) du plan manqué(s)')
		expect(calm).toContain('LCP au-dessus de 4,0 s (le plan demande 2,5 s)')
		expect(calm).toContain('performance sous 85 (le plan demande 90)')
		expect(calm).toContain('| P02 | LCP | 3,4 s | ≤ 2,5 s | ≤ 4,0 s | non |')
		const red = gateSummary(evaluate(pages({ lcpMs: 4300, tbtMs: 900 }, ['P04']), TODAY), TODAY)
		expect(red).toContain('**2 constat(s) bloquant(s).**')
		expect(red).toContain('| P04 | LCP | 4,3 s | ≤ 2,5 s | ≤ 4,0 s | oui |')
		expect(red).toContain('| P04 | TBT | 900 ms | ≤ 200 ms | ≤ 200 ms | oui |')
		expect(gateSummary(evaluate(pages(), TODAY), TODAY)).toContain('**Dans les budgets du plan.**')
		expect(gateSummary(evaluate(undefined, TODAY, 'Lighthouse a échoué sur /'), TODAY)).toContain(
			'**La mesure n’a pas pu se faire** : Lighthouse a échoué sur /'
		)
	})
})

describe('le jugement des quatre pages', () => {
	test('des pages dans les budgets : aucun constat, code 0 dans les deux modes', () => {
		for (const now of [BEFORE, AFTER]) {
			const result = evaluate(pages(), now)
			expect(result.findings).toEqual([])
			expect(exitCode(result)).toBe(0)
		}
	})

	test('une régression semée (TBT et LCP en hausse sur l’accueil) : constat nommé, avertissement avant la date', () => {
		const result = evaluate(pages({ tbtMs: 900, lcpMs: 4200, performance: 0.6 }, ['P01']), BEFORE)
		expect(result.mode).toBe('warn')
		expect(result.findings.map(f => f.page)).toEqual(['P01', 'P01', 'P01'])
		expect(result.findings.map(f => f.name).sort()).toEqual(['LCP', 'Performance', 'TBT'])
		expect(exitCode(result)).toBe(0)
		const lines = annotations(result)
		expect(lines).toHaveLength(3)
		expect(lines.every(line => line.startsWith('::warning '))).toBe(true)
		expect(lines.join('\n')).toContain('P01')
	})

	test('la même régression après la date : erreur, code 1', () => {
		const result = evaluate(pages({ tbtMs: 900, lcpMs: 4200, performance: 0.6 }, ['P01']), AFTER)
		expect(result.mode).toBe('error')
		expect(exitCode(result)).toBe(1)
		expect(annotations(result).every(line => line.startsWith('::error '))).toBe(true)
	})

	test('une régression sur chacun des autres budgets bloque à la valeur du plan : CLS, TBT, accessibilité, SEO, et le JavaScript de la recherche', () => {
		const names = (surcharge: Partial<Run>, only: string[]) => {
			const result = evaluate(pages(surcharge, only), AFTER)
			expect(blockingFindings(result)).toEqual(result.findings)
			expect(exitCode(result)).toBe(1)
			return result.findings.map(f => `${f.page} ${f.name}`)
		}
		expect(names({ cls: 0.4 }, ['P03'])).toEqual(['P03 CLS'])
		expect(names({ tbtMs: 201 }, ['P01'])).toEqual(['P01 TBT'])
		expect(names({ accessibility: 0.8 }, ['P04'])).toEqual(['P04 Accessibilité'])
		expect(names({ seo: 0.9, seoWithoutCrawlable: 0.9 }, ['P03'])).toEqual(['P03 SEO'])
		expect(names({ scriptBytes: 400 * 1024 }, ['P02'])).toEqual(['P02 JavaScript'])
	})

	test('la note de SEO brute de la recherche (noindex voulu) n’est pas une régression', () => {
		expect(evaluate(pages({ seo: 0.66 }, ['P02']), AFTER).findings).toEqual([])
	})

	test('le budget de performance du plan suit la date : 88 passe avant le 20/11, et se dit sans bloquer après', () => {
		const middle = pages({ performance: 0.88 }, ['P03'])
		expect(evaluate(middle, new Date('2026-11-10T00:00:00Z')).findings).toEqual([])
		const after = evaluate(middle, new Date('2026-11-20T00:00:00Z'))
		expect(after.findings.map(f => f.name)).toEqual(['Performance'])
		expect(exitCode(after)).toBe(0)
	})
})

describe('une mesure qui n’a pas pu se faire', () => {
	test('avant la date : un avertissement, code 0 ; après : une erreur, code 1', () => {
		const warn = evaluate(undefined, BEFORE, 'Lighthouse a échoué sur /')
		expect(exitCode(warn)).toBe(0)
		expect(annotations(warn)[0]).toStartWith('::warning ')
		expect(annotations(warn)[0]).toContain('Lighthouse a échoué')
		const error = evaluate(undefined, AFTER, 'Lighthouse a échoué sur /')
		expect(exitCode(error)).toBe(1)
		expect(annotations(error)[0]).toStartWith('::error ')
	})
})
