import type { ReactNode } from 'react'
import { CONTACT_BLOCK, CRITERION_BLOCK, editBlockHref } from '@/lib/dashboard/edit-blocks'
import {
	gaugePercent,
	HIDDEN_CONTACT_EMAIL,
	type Missing,
	overviewStatus,
	type Progress,
	RANKED_LAST_TEXT,
} from '@/lib/dashboard/progress'
import { CARD, EDIT_LINK, LINK, PRIMARY, SECONDARY, TITLE } from './card'
import { Fold } from './Fold'

const DOT: Record<ReturnType<typeof overviewStatus>['code'], string> = {
	visible: 'bg-[#2F6B4F]',
	draft: 'bg-[#C9B8AD]',
	hidden: 'bg-[#8A1F3A]',
	internal: 'bg-[#C9B8AD]',
}

/** The other way to be reached: her phone, in the block of her contact details. */
function PhoneLink() {
	return (
		<a className={LINK} href={editBlockHref(CONTACT_BLOCK)}>
			Ou affiche ton téléphone
		</a>
	)
}

function Points({
	points,
	id,
	title,
	shown,
}: {
	points: readonly Missing[]
	id: string
	title: string
	/** The point already shown above the fold: its phone link is there too. */
	shown?: Missing
}) {
	if (points.length === 0) return null
	return (
		<div>
			<h3 id={id} className={`text-sm ${SECONDARY}`}>
				{title}
			</h3>
			<ul aria-labelledby={id} className="flex flex-col">
				{points.map(point => (
					<li key={point.critere} data-critere={point.critere}>
						<a className={EDIT_LINK} href={editBlockHref(CRITERION_BLOCK[point.critere])}>
							{point.action}
						</a>
						{point.critere === 'reseaux' && point !== shown ? (
							<div>
								<PhoneLink />
							</div>
						) : null}
					</li>
				))}
			</ul>
		</div>
	)
}

/**
 * One thing to do next, never a list: the first point of `manques` that her page or Google needs, and the rest folded. When
 * only optional points are left, nothing is asked of her: the fold alone.
 */
function NextStep({ progress }: { progress: Progress }) {
	if (progress.manques.length === 0) return null
	const next = progress.manques.find(point => point.requis || point.google)
	const percent = gaugePercent(progress)
	const required = progress.manques.filter(point => point.requis)
	const google = progress.manques.filter(point => !point.requis && point.google)
	const others = progress.manques.filter(point => !(point.requis || point.google))
	return (
		<div className="mt-4">
			<p data-testid="avancement-score" className={`text-sm ${SECONDARY}`}>
				Profil rempli à {percent} %
			</p>
			<div
				role="progressbar"
				aria-label="Profil rempli"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={percent}
				aria-valuetext={`${percent} %`}
				className="mt-2 h-2 w-full max-w-xl overflow-hidden rounded-full bg-[#EBDDD4]"
			>
				<div className="h-full bg-[#1A1417]" style={{ width: `${percent}%` }} />
			</div>
			{next === undefined ? null : (
				<>
					{next.google ? <p className="mt-4">Pour être sur Google :</p> : null}
					<a
						data-testid="prochaine-etape"
						data-critere={next.critere}
						className={next.requis ? `${PRIMARY} mt-4 w-full sm:w-auto` : EDIT_LINK}
						href={editBlockHref(CRITERION_BLOCK[next.critere])}
					>
						{next.action}
					</a>
					{progress.rankedLast || next.critere === 'reseaux' ? (
						<div data-testid="avancement-sans-contact" className="mt-3">
							{progress.rankedLast ? <p>{RANKED_LAST_TEXT}</p> : null}
							{/* Beside another step, no second link: the contact is in the fold. */}
							{next.critere === 'reseaux' ? <PhoneLink /> : null}
						</div>
					) : null}
				</>
			)}
			{next === undefined || progress.manques.length > 1 ? (
				<Fold
					testId="avancement-autres-details"
					label={`${next === undefined ? 'Compléter' : 'Reste à faire'} (${progress.manques.length})`}
				>
					<div className="flex flex-col gap-3 pt-2">
						<Points id="avancement-requis" title="Indispensable" points={required} shown={next} />
						<Points id="avancement-google" title="Pour Google" points={google} />
						<Points id="avancement-autres" title="En plus" points={others} />
					</div>
				</Fold>
			) : null}
		</div>
	)
}

/**
 * Where her page stands (issue 1073), in one title: online, a draft, incomplete, paused, or hidden by the team (with its reason and an
 * address to write to). Then the one thing to do next, a link to the block of the edit mode that completes it; the other
 * points are folded. The account of the team has its title alone: nothing it fills would publish its page. Nothing is
 * computed here: the reading is `profileProgress`, by the single rule of a profile, and the block of each point is `CRITERION_BLOCK`. `children` are the rest of the card: her address, her availability. A
 * server component: the page renders again after each save.
 */
export function OverviewStatus({ progress, children }: { progress: Progress; children?: ReactNode }) {
	const state = overviewStatus(progress)
	return (
		<section
			aria-labelledby="avancement-titre"
			data-testid="avancement"
			data-etat={progress.etat}
			data-statut={state.code}
			className={CARD}
		>
			<div className="flex items-center gap-3">
				<span
					aria-hidden="true"
					className={`h-2.5 w-2.5 shrink-0 rounded-full ${state.paused ? 'bg-[#C9B8AD]' : DOT[state.code]}`}
				/>
				<h2 id="avancement-titre" className={TITLE}>
					{state.title}
				</h2>
			</div>
			{state.code === 'hidden' ? (
				<div className="mt-2">
					{progress.reason === null ? null : <p>Raison : {progress.reason}</p>}
					<a className={EDIT_LINK} href={`mailto:${HIDDEN_CONTACT_EMAIL}`}>
						Écrire à {HIDDEN_CONTACT_EMAIL}
					</a>
				</div>
			) : state.code === 'internal' ? null : (
				<NextStep progress={progress} />
			)}
			{children}
		</section>
	)
}
