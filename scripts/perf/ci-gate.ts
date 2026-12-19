/**
 * The speed gate of the CI (issue 984; plan 02 §7.5): the four reference pages are measured by Lighthouse on the bench
 * (`bun run perf:ci`) and judged twice, on the median of the runs.
 *
 * - Against the budgets of the plan (`budgetsAt`): a missed one is always SAID, as an annotation and in the report.
 * - Against what a CI runner can hold (`RUNNER_LIMITS`): only this BLOCKS. The two measures that depend on the machine
 *   and on the weight of the page, the simulated LCP and the performance score, have a ceiling of their own there; every
 *   other budget (CLS, TBT, accessibility, SEO, JavaScript of the search) blocks at the value of the plan.
 *
 * Why two: since the art direction kit (pull requests 1118 to 1128, 25 and 26/10/2026) the simulated LCP of the four
 * pages sits between 2,6 and 3,7 s on a runner, never under the 2,5 s of the plan (docs/tests/vitesse-et-nuit.md,
 * « Ce que le runner mesure »). Judged with the budgets of the plan alone, the gate was red on every run from the day
 * it started to block, whatever the pull request changed: it no longer told a regression from the usual level.
 *
 * The switch from warning to error is a date, not a setting: before `BLOCKING_FROM` nothing blocks (exit code 0);
 * from that day a blocking finding, or a measure that could not be made, is an `::error` and the exit code is 1.
 * Nothing in the workflow softens a failure (the CI guard rails forbid `continue-on-error` and `|| true`): the
 * softness is here.
 *
 * This file is the decision and its text, with no process and no network (tests/unit/perf-ci-gate.test.ts). The
 * command that runs Lighthouse and reads the result is scripts/perf/ci.ts.
 */

import { BUDGETS, type Budgets, judge, type PageResult, type PlanPage } from './lighthouse-measure'

/** The first day of the error mode: two weeks after the gate was set up (23/10/2026). */
export const BLOCKING_FROM = '2026-11-06'

/** The first day the performance score the plan asks is 90 instead of 85: two weeks after the blocking starts. */
export const STRICT_PERFORMANCE_FROM = '2026-11-20'

/**
 * What blocks on a CI runner for the two measures that the plan budgets cannot judge there. Read on the `perf` job of
 * 42 runs of the CI, from 25/10/2026 (commit 2f1efc33, the kit merged) to 19/12/2026 (commit e54464b1), median of
 * 3 runs per page:
 *
 * | Page | LCP, lowest | LCP, middle | LCP, highest | Performance, lowest | Performance, middle |
 * | P01  | 2,7 s       | 3,3 s       | 3,7 s        | 89                  | 91                  |
 * | P02  | 2,8 s       | 3,2 s       | 3,7 s        | 87                  | 90,5                |
 * | P03  | 2,6 s       | 3,2 s       | 3,7 s        | 89                  | 92                  |
 * | P04  | 3,3 s       | 3,5 s       | 3,7 s        | 89                  | 90                  |
 *
 * - LCP: 4,0 s, the line above which a LCP is « poor » for the Core Web Vitals, 0,3 s over the highest of the 168
 *   medians. One more font or script before the first paint (about 60 KB, 0,3 s at the simulated 1,6 Mb/s) on a page
 *   that is already at the top of its range crosses it; twice the JavaScript of a page (about 180 KB more, 0,9 s)
 *   crosses it from the middle of the range.
 * - Performance: 85, the first step of the plan, 2 points under the lowest of the 168 medians. 22 of them are under
 *   the 90 of the plan: it cannot block without failing one run in eight for no change.
 *
 * Lowering a ceiling asks for the same reading on the runs of the day; raising one is never done without it.
 */
export const RUNNER_LIMITS = { lcpMs: 4000, performance: 0.85 } as const

export type Mode = 'warn' | 'error'

export const modeAt = (now: Date): Mode =>
	now.getTime() >= Date.parse(`${BLOCKING_FROM}T00:00:00Z`) ? 'error' : 'warn'

/** The budgets of the plan on a given day: what the report and the warnings are read against. */
export const budgetsAt = (now: Date): Budgets => ({
	...BUDGETS,
	performance: now.getTime() >= Date.parse(`${STRICT_PERFORMANCE_FROM}T00:00:00Z`) ? 0.9 : BUDGETS.performance,
})

/** What blocks on a given day: the budgets of the plan, with the ceilings of the runner for the LCP and the score. */
export const blockingBudgetsAt = (now: Date): Budgets => {
	const plan = budgetsAt(now)
	return {
		...plan,
		lcpMs: Math.max(plan.lcpMs, RUNNER_LIMITS.lcpMs),
		performance: Math.min(plan.performance, RUNNER_LIMITS.performance),
	}
}

export interface Finding {
	page: PlanPage
	name: string
	value: string
	/** What the plan asks. */
	limit: string
	/** What the gate asks: the same, or for the LCP and the performance score the ceiling of the runner. */
	blockingLimit: string
	/** True when the median is past what the gate asks. */
	blocking: boolean
}

export interface Evaluation {
	mode: Mode
	/** The budgets of the plan that were missed, on the median of the runs; some of them block. */
	findings: Finding[]
	/** Set when the measure could not be made at all. */
	failure?: string
}

/** Judges the medians of the pages, or records that the measure could not be made. */
export function evaluate(pages: readonly PageResult[] | undefined, now: Date, failure?: string): Evaluation {
	const mode = modeAt(now)
	if (!pages || failure) return { mode, findings: [], failure: failure ?? 'aucune mesure' }
	const plan = budgetsAt(now)
	const blocking = blockingBudgetsAt(now)
	const findings = pages.flatMap(({ page, runs }) => {
		const gate = new Map(judge(page, runs, blocking).map(verdict => [verdict.name, verdict] as const))
		return judge(page, runs, plan)
			.filter(verdict => !verdict.held)
			.map(({ name, value, limit }): Finding => {
				const asked = gate.get(name)
				return { page, name, value, limit, blockingLimit: asked?.limit ?? limit, blocking: asked?.held !== true }
			})
	})
	return { mode, findings }
}

/** The findings that make the gate red in error mode. */
export const blockingFindings = ({ findings }: Evaluation): Finding[] => findings.filter(finding => finding.blocking)

/**
 * The annotation lines GitHub shows on the run, one per missed budget of the plan: `::error` for a finding that
 * blocks (in error mode), `::warning` for the others, which say the ceiling they stayed under.
 */
export function annotations({ mode, findings, failure }: Evaluation): string[] {
	const level = mode === 'error' ? 'error' : 'warning'
	if (failure) return [`::${level} title=Vitesse::La mesure n’a pas pu se faire : ${failure}`]
	return findings.map(f => {
		const head = `title=Vitesse ${f.page}::${f.page} ${f.name} : ${f.value}`
		if (!f.blocking)
			return `::warning ${head} (le plan demande ${f.limit} ; plafond de la CI ${f.blockingLimit} tenu, non bloquant ; médiane des passages)`
		return f.blockingLimit === f.limit
			? `::${level} ${head} (demandé ${f.limit}, médiane des passages)`
			: `::${level} ${head} (plafond de la CI ${f.blockingLimit}, le plan demande ${f.limit} ; médiane des passages)`
	})
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

/**
 * The verdict of the gate, in French, for the summary of the run: it comes before the report of the measure, which
 * only knows the budgets of the plan.
 */
export function gateSummary(evaluation: Evaluation, now: Date): string {
	const plan = budgetsAt(now)
	const blocking = blockingBudgetsAt(now)
	const lines = ['# Vitesse : le verdict de la CI', '']
	if (evaluation.failure !== undefined) {
		lines.push(`**La mesure n’a pas pu se faire** : ${evaluation.failure}`)
		return `${lines.join('\n')}\n`
	}
	const blocked = blockingFindings(evaluation)
	lines.push(
		blocked.length > 0
			? `**${blocked.length} constat(s) bloquant(s).**`
			: evaluation.findings.length > 0
				? `**Rien de bloquant.** ${evaluation.findings.length} budget(s) du plan manqué(s), sous le plafond de la CI.`
				: '**Dans les budgets du plan.**'
	)
	lines.push('')
	lines.push(
		`Bloque en CI : LCP au-dessus de ${seconds(blocking.lcpMs)} (le plan demande ${seconds(plan.lcpMs)}), performance sous ${Math.round(blocking.performance * 100)} (le plan demande ${Math.round(plan.performance * 100)}), et tout autre budget du plan manqué. Médiane des passages ; pourquoi ces plafonds : docs/tests/vitesse-et-nuit.md.`
	)
	if (evaluation.findings.length > 0) {
		lines.push('')
		lines.push('| Page | Mesure | Médiane | Le plan demande | Plafond de la CI | Bloquant |')
		lines.push('|---|---|---|---|---|---|')
		for (const f of evaluation.findings)
			lines.push(
				`| ${f.page} | ${f.name} | ${f.value} | ${f.limit} | ${f.blockingLimit} | ${f.blocking ? 'oui' : 'non'} |`
			)
	}
	return `${lines.join('\n')}\n`
}

/** 1 in error mode when a finding blocks or the measure failed; always 0 in warning mode. */
export const exitCode = (evaluation: Evaluation): 0 | 1 =>
	evaluation.mode === 'error' && (blockingFindings(evaluation).length > 0 || evaluation.failure !== undefined) ? 1 : 0
