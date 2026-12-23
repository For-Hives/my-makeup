'use client'

import { useActionState, useEffect, useMemo, useRef, useState } from 'react'
import { ART_FIELD, ART_NOTICE, ART_SUBMIT } from '@/components/art/form-classes'
import { pillClassName } from '@/components/art/pill-class'
import {
	FEEDBACK_CHOICES,
	FEEDBACK_KINDS,
	FEEDBACK_LIMITS,
	FEEDBACK_MESSAGES,
	type FeedbackErrors,
	type FeedbackState,
	type FeedbackValues,
	readFeedbackValues,
	sentText,
} from '@/lib/feedback/feedback'
import { EDIT_LINK, SECONDARY } from './overview/card'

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
 * The form of « Ton avis sur My Makeup »: what she wants to send, her text, and for a testimonial alone the box that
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
	completeHref,
	withdrawals,
}: {
	send: FeedbackAction
	/** Reads her signature again, when she comes back from another tab. */
	readSignature: () => Promise<string | null>
	/** The signature of her testimonials, `null` when her first name or her place is missing. */
	quotedAs: string | null
	/** The block of her page to fill in when the signature is not whole. */
	completeHref: string
	/** How many consents she has taken back: one more, and a confirmation that says « we may quote it » leaves. */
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
			<div className="flex flex-col items-start gap-4">
				<p
					ref={confirmation}
					role="status"
					tabIndex={-1}
					data-testid="avis-envoye"
					className={`${ART_NOTICE.success} w-full scroll-mt-32 focus:outline-none`}
				>
					{sentText(sent)}
				</p>
				<button
					type="button"
					onClick={() => {
						again.current = true
						setRead(state)
					}}
					className={pillClassName({ size: 'sm' })}
				>
					Envoyer un autre message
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
				completeHref={completeHref}
			/>
			<div role="alert" data-testid="erreur-avis" className="empty:hidden">
				{state !== null && 'failure' in state ? <p className={ART_NOTICE.error}>{state.failure}</p> : null}
			</div>
			<button type="submit" disabled={pending} aria-busy={pending} className={`${ART_SUBMIT} sm:w-fit`}>
				{pending ? 'Envoi…' : 'Envoyer'}
			</button>
		</form>
	)
}

const ERROR = 'mt-2 text-red-700 text-sm empty:hidden'

function Fields({
	initial,
	errors,
	quotedAs,
	completeHref,
}: {
	initial: FeedbackValues
	errors: FeedbackErrors | undefined
	quotedAs: string | null
	completeHref: string
}) {
	const [kind, setKind] = useState(initial.kind)
	// Said until she chooses.
	const kindError = kind === null ? errors?.kind : undefined
	return (
		<>
			<fieldset aria-describedby="erreur-kind" data-invalid={kindError ? true : undefined}>
				<legend className="font-semibold text-ink text-sm">Tu veux nous envoyer</legend>
				<div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
					{FEEDBACK_KINDS.map(value => (
						<label
							key={value}
							className="flex min-h-11 cursor-pointer items-start gap-3 rounded-card border border-[#E6DCD5] p-4 has-[:checked]:border-indigo-700 has-[:checked]:bg-indigo-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-indigo-700 has-[:focus-visible]:outline-offset-2"
						>
							<input
								type="radio"
								name="kind"
								value={value}
								checked={kind === value}
								onChange={() => setKind(value)}
								aria-describedby={`aide-${value}`}
								className="mt-0.5 h-5 w-5 shrink-0 scroll-mt-40 accent-indigo-700"
							/>
							<span className="flex min-w-0 flex-col gap-1">
								<span className="font-semibold">{FEEDBACK_CHOICES[value].title}</span>
								<span id={`aide-${value}`} className={`text-sm ${SECONDARY}`}>
									{FEEDBACK_CHOICES[value].hint}
								</span>
							</span>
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
				<p id="aide-message" className={`mt-1 text-sm ${SECONDARY}`}>
					{FEEDBACK_LIMITS.max} caractères au plus. N’écris pas les coordonnées d’une cliente.
				</p>
				<textarea
					id="avis-message"
					name="message"
					rows={6}
					defaultValue={initial.message}
					aria-invalid={errors?.message ? true : undefined}
					aria-describedby={errors?.message ? 'erreur-message aide-message' : 'aide-message'}
					className={`mt-2 scroll-mt-44 ${ART_FIELD}`}
				/>
				<p id="erreur-message" data-testid="erreur-message" className={ERROR}>
					{errors?.message}
				</p>
			</div>
			{kind === 'testimonial' ? (
				<div data-testid="accord-citation" className="rounded-card bg-[#FAF7F5] p-4 text-sm">
					{quotedAs === null ? (
						<>
							<p>
								Pour autoriser la citation, il nous faut ton prénom et ta ville. Tu peux aussi envoyer ton témoignage
								sans : seule l’équipe le lira.
							</p>
							<p className={`mt-2 ${SECONDARY}`}>
								Ton profil s’ouvre dans un autre onglet : ton texte reste ici, et la case apparaît à ton retour.
							</p>
							<a href={completeHref} target="_blank" rel="noopener" className={EDIT_LINK}>
								Compléter mon profil
							</a>
						</>
					) : (
						<>
							<input type="hidden" name="signature" value={quotedAs} />
							<label
								htmlFor="avis-accord"
								className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg leading-6"
							>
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
									J’autorise My Makeup à citer ce témoignage, signé « {quotedAs} », sur son site et sur ses réseaux
									sociaux, pour faire connaître My Makeup.
								</span>
							</label>
							<p id="aide-accord" className={`mt-2 ${SECONDARY}`}>
								C’est facultatif. Ton texte n’est pas réécrit ; un extrait peut être cité sans en changer le sens. Tu
								peux retirer ton accord ici quand tu veux.
							</p>
							<a
								href="/politique-de-confidentialite"
								target="_blank"
								rel="noopener"
								className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
							>
								Politique de confidentialité
							</a>
						</>
					)}
				</div>
			) : null}
		</>
	)
}
