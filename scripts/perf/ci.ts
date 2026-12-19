/**
 * The speed gate of the CI (issue 984): `bun run perf:ci`, run by the `perf` job of .github/workflows/ci.yml after
 * `bun run bench:full` has the application up on the bench.
 *
 * It measures the four reference pages with scripts/perf/lighthouse.ts (one warm-up pass that does not count, then
 * 5 runs each, median), judges them (scripts/perf/ci-gate.ts) and writes the result as annotations of the run and as
 * a report in its summary. A missed budget of the plan is always said; the job is red when a finding blocks (the
 * budget of the plan, or for the LCP and the performance score the ceiling a runner can hold) or when the measure
 * could not be made. Before BLOCKING_FROM everything was a warning (exit code 0).
 *
 * A CI runner is never « at rest » in the sense of docs/mesure/lighthouse.md: the measure is taken with
 * `--indicative`, and the report says so. The gate watches for a regression, it does not freeze a number.
 */

import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
	annotations,
	BLOCKING_FROM,
	blockingFindings,
	type Evaluation,
	evaluate,
	exitCode,
	gateSummary,
} from './ci-gate'
import { run } from './lighthouse'
import type { Measure } from './lighthouse-measure'

/**
 * Runs per page in the CI. The plan asks for the median of 3; with 3, one slow run out of three leaves the median to
 * the two others. 5 is what the measure on a machine at rest takes (docs/mesure/lighthouse.md), and the pass before
 * them (`--warm-up`) takes the slow first load of each page out of the count.
 */
export const CI_RUNS = 5

/** Runs the measure and judges it; a measure that cannot be made is an evaluation with a failure, never a throw. */
async function measureAndJudge(
	args: readonly string[],
	env: Record<string, string | undefined>,
	now: Date,
	report: string
): Promise<Evaluation> {
	let code: number
	try {
		code = await run(['--runs', String(CI_RUNS), '--warm-up', '--indicative', ...args, '--out', report], env)
	} catch (error) {
		return evaluate(undefined, now, error instanceof Error ? error.message.slice(0, 300) : 'erreur')
	}
	if (code !== 0) return evaluate(undefined, now, `la mesure s’est arrêtée avec le code ${code}`)
	const measure = JSON.parse(readFileSync(report.replace(/\.md$/, '.json'), 'utf8')) as Measure
	const evaluation = evaluate(measure.pages, now)
	const summary = env.GITHUB_STEP_SUMMARY
	if (summary) appendFileSync(summary, `${gateSummary(evaluation, now)}\n${readFileSync(report, 'utf8')}\n`)
	return evaluation
}

export async function main(
	args: readonly string[],
	env: Record<string, string | undefined>,
	now: Date = new Date()
): Promise<number> {
	const folder = mkdtempSync(path.join(tmpdir(), 'my-makeup-perf-ci-'))
	let evaluation: Evaluation
	try {
		evaluation = await measureAndJudge(args, env, now, path.join(folder, 'lighthouse.md'))
	} finally {
		rmSync(folder, { recursive: true, force: true })
	}
	for (const line of annotations(evaluation)) console.log(line)
	const blocking = blockingFindings(evaluation).length
	const verdict =
		evaluation.failure !== undefined
			? 'mesure impossible'
			: blocking > 0
				? `${blocking} constat(s) bloquant(s)`
				: evaluation.findings.length > 0
					? `rien de bloquant, ${evaluation.findings.length} budget(s) du plan manqué(s) sous le plafond de la CI`
					: 'dans les budgets du plan'
	console.log(
		`Vitesse des quatre pages : ${verdict} (mode ${evaluation.mode === 'error' ? 'blocage' : `avertissement, blocage à partir du ${BLOCKING_FROM}`}).`
	)
	return exitCode(evaluation)
}

if (import.meta.main) process.exit(await main(process.argv.slice(2), process.env))
