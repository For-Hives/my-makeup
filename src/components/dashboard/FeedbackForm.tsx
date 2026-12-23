'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { ART_FIELD, ART_SUBMIT } from '@/components/art/form-classes'
import {
	FEEDBACK_KIND_LABELS,
	FEEDBACK_KINDS,
	FEEDBACK_MESSAGES,
	type FeedbackErrors,
	type FeedbackState,
	type FeedbackValues,
	readFeedbackValues,
} from '@/lib/feedback/feedback'
import { FeedbackFailure, LINK } from './FeedbackFailure'
import { SECONDARY } from './overview/card'

export type FeedbackAction = (previous: FeedbackState, form: FormData) => Promise<FeedbackState>

/**
 * The signature of the page, or the one read again when she comes back to this tab after completing her profile in
 * another one. Only the signature is asked for: a refresh of the route that fails (no network, a new version online)
 * loads the whole page again, and what she typed is lost. A failure here changes nothing: the next return asks again.
 */
function useSignature(quotedAs: string | null, read: () => Promise<string | null>, state: FeedbackState) {
	const [found, setFound] = useState<string | null>(null)
	// Each answer of the server brings the signature of the day in `quotedAs`.
	useEffect(() => setFound(null), [state])
	useEffect(() => {
		if (quotedAs !== null) return
		const onReturn = () => {
			if (document.visibilityState === 'visible') read().then(setFound, () => {})
		}
		document.addEventListener('visibilitychange', onReturn)
		return () => document.removeEventListener('visibilitychange', onReturn)
	}, [quotedAs, read])
	return quotedAs ?? found
}

const EMPTY: FeedbackValues = { kind: null, message: '', consent: false, signature: '' }

/** A request that fails on the way (the network, a proxy) throws in the client script of Next: her text stays, and it is said. */
const withNetworkFailure =
	(action: FeedbackAction): FeedbackAction =>
	async (previous, form) => {
		try {
			return await action(previous, form)
		} catch {
			return { values: readFeedbackValues(form), failure: FEEDBACK_MESSAGES.notSaved }
		}
	}

/**
 * The form of « Ton avis »: what she wants to send, her text, and for a testimonial alone the box that
 * allows it to be quoted, never ticked for her, with the exact signature. Without a first name or a place there is no
 * box: a sentence says why, and the testimonial can go all the same, for the team only. The links of the form open in
 * another tab, so that what she typed stays.
 *
 * The page does not block the submit: the server checks, and answers one sentence per field. After a refusal the fields
 * come back with what she typed and the first one in error takes the focus. Two presses send one message. Once stored,
 * the confirmation takes the place of the form and the focus; a button brings an empty form back, on its first choice.
 */
export function FeedbackForm({
	send,
	readSignature,
	quotedAs,
	missing,
	completeHref,
	withdrawals,
}: {
	send: FeedbackAction
	/** Reads her signature again, when she comes back from another tab. */
	readSignature: () => Promise<string | null>
	/** The signature of her testimonials, `null` when her first name or her place is missing. */
	quotedAs: string | null
	/** What her signature lacks first, `null` when it is whole. */
	missing: 'identity' | 'place' | null
	/** The block of her page to fill in when the signature is not whole. */
	completeHref: string
	/** How many consents she has taken back: one more, and the thanks leave, no longer the answer to what she just did. */
	withdrawals: number
}) {
	const [state, submit, pending] = useActionState(withNetworkFailure(send), null)
	const signature = useSignature(quotedAs, readSignature, state)
	const [read, setRead] = useState<FeedbackState>(null)
	const lock = useRef(false)
	const form = useRef<HTMLFormElement>(null)
	const confirmation = useRef<HTMLParagraphElement>(null)
	const again = useRef(false)
	const generations = useRef(0)
	// A new number for each answer: React empties a form once its action has answered, so the fields are mounted again and
	// take what she typed back.
	const generation = useMemo(() => ++generations.current, [state])
	const errors = state !== null && 'errors' in state ? state.errors : undefined
	const sent = state !== null && 'sent' in state && state !== read ? state.sent : null

	useEffect(() => {
		if (!pending) lock.current = false
	}, [pending, state])

	useEffect(() => {
		if (errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input')?.focus()
	}, [errors])

	useEffect(() => {
		if (sent) confirmation.current?.focus()
		// Only after her press: a consent taken back brings the form back too, and the focus is then on its sentence.
		else if (again.current) form.current?.querySelector<HTMLElement>('input[type="radio"]')?.focus()
		again.current = false
	}, [sent])

	useEffect(() => {
		setRead(state)
	}, [withdrawals])

	if (sent)
		return (
			<div className="flex flex-col items-start gap-2">
				<p
					ref={confirmation}
					role="status"
					tabIndex={-1}
					data-testid="avis-envoye"
					className="scroll-mt-32 font-display text-2xl focus:outline-none"
				>
					Merci !
				</p>
				<button
					type="button"
					onClick={() => {
						again.current = true
						setRead(state)
					}}
					className={LINK}
				>
					Écrire encore
				</button>
			</div>
		)

	return (
		<form
			ref={form}
			action={submit}
			noValidate
			onSubmit={event => {
				if (lock.current) event.preventDefault()
				else lock.current = true
			}}
			className="flex flex-col gap-6"
		>
			<Fields
				key={generation}
				initial={state !== null && 'values' in state ? state.values : EMPTY}
				errors={errors}
				quotedAs={signature}
				missing={missing}
				completeHref={completeHref}
			/>
			<div role="alert" data-testid="erreur-avis" className="empty:hidden">
				{state !== null && 'failure' in state ? <FeedbackFailure text={state.failure} /> : null}
			</div>
			<button type="submit" disabled={pending} aria-busy={pending} className={`${ART_SUBMIT} sm:w-fit`}>
				{pending ? 'Envoi…' : 'Envoyer'}
			</button>
		</form>
	)
}

// The purpose of the consent, the excerpts and the withdrawal are written there in full.
const POLICY = '/politique-de-confidentialite#avis-des-maquilleuses'
const ERROR = 'mt-2 text-red-700 text-sm empty:hidden'

function Fields({
	initial,
	errors,
	quotedAs,
	missing,
	completeHref,
}: {
	initial: FeedbackValues
	errors: FeedbackErrors | undefined
	quotedAs: string | null
	missing: 'identity' | 'place' | null
	completeHref: string
}) {
	const [kind, setKind] = useState(initial.kind)
	// Said until she chooses.
	const kindError = kind === null ? errors?.kind : undefined
	return (
		<>
			<fieldset aria-describedby="erreur-kind" data-invalid={kindError ? true : undefined}>
				<legend className="sr-only">Type d’avis</legend>
				<div className="flex flex-wrap gap-2">
					{FEEDBACK_KINDS.map(value => (
						<label
							key={value}
							className="relative inline-flex min-h-11 grow items-center justify-center rounded-full border border-ink px-3 font-medium text-[15px] hover:bg-indigo-50 has-[:checked]:border-indigo-700 has-[:checked]:bg-indigo-700 has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-700 has-[:focus-visible]:outline-offset-2 sm:grow-0 sm:px-5 forced-colors:has-[:checked]:bg-[Highlight]"
						>
							<input
								type="radio"
								name="kind"
								value={value}
								checked={kind === value}
								onChange={() => setKind(value)}
								className="absolute inset-0 h-full w-full cursor-pointer scroll-mt-40 opacity-0"
							/>
							{FEEDBACK_KIND_LABELS[value]}
						</label>
					))}
				</div>
				<p id="erreur-kind" data-testid="erreur-kind" className={ERROR}>
					{kindError}
				</p>
			</fieldset>
			<div>
				<label htmlFor="avis-message" className="block font-semibold text-ink text-sm">
					Ton message
				</label>
				<textarea
					id="avis-message"
					name="message"
					rows={6}
					defaultValue={initial.message}
					aria-invalid={errors?.message ? true : undefined}
					aria-describedby={errors?.message ? 'erreur-message' : undefined}
					className={`mt-2 scroll-mt-44 ${ART_FIELD}`}
				/>
				<p id="erreur-message" data-testid="erreur-message" className={ERROR}>
					{errors?.message}
				</p>
			</div>
			{kind === 'testimonial' ? (
				<div data-testid="accord-citation">
					{quotedAs === null ? (
						<>
							<p>Pour qu’on le publie, ajoute {missing === 'place' ? 'ta ville' : 'ton prénom et ta ville'}.</p>
							<a href={completeHref} target="_blank" rel="noopener" className={LINK}>
								Compléter mon profil
								<span className="sr-only"> (nouvel onglet)</span>
							</a>
						</>
					) : (
						<>
							<input type="hidden" name="signature" value={quotedAs} />
							<label htmlFor="avis-accord" className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg">
								<input
									// A box ticked under one signature is never ticked under another.
									key={quotedAs}
									id="avis-accord"
									name="consent"
									type="checkbox"
									defaultChecked={initial.consent && initial.signature === quotedAs}
									aria-describedby="aide-accord"
									className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-700"
								/>
								<span>
									My Makeup peut le publier sur son site et ses réseaux, signé{' '}
									<span className="inline-block">« {quotedAs} »</span> (facultatif).
								</span>
							</label>
							<p className={`flex flex-wrap items-center gap-x-2 pl-8 text-sm ${SECONDARY}`}>
								<span id="aide-accord">Jamais en pub payante. Tu peux retirer ton accord ici.</span>
								<a href={POLICY} target="_blank" rel="noopener" className={LINK}>
									En savoir plus
									<span className="sr-only"> (nouvel onglet)</span>
								</a>
							</p>
						</>
					)}
				</div>
			) : null}
		</>
	)
}
