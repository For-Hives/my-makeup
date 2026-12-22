'use client'

import { useActionState, useEffect, useRef } from 'react'
import { ART_NOTICE } from '@/components/art/form-classes'
import { pillClassName } from '@/components/art/pill-class'
import { FEEDBACK_MESSAGES } from '@/lib/feedback/feedback'

type WithdrawState = null | { done: true } | { failure: string }
export type WithdrawAction = (previous: WithdrawState, form: FormData) => Promise<WithdrawState>

/** A request that fails on the way throws in the client script of Next: it is said here, never by an error page. */
const withNetworkFailure =
	(action: WithdrawAction): WithdrawAction =>
	async (previous, form) => {
		try {
			return await action(previous, form)
		} catch {
			return { failure: FEEDBACK_MESSAGES.notWithdrawn }
		}
	}

/**
 * Where the consent of one of her testimonials stands, and the one gesture that takes it back. The sentence comes from
 * the server, which writes it again once the consent is gone: the button then leaves, and the sentence takes the focus,
 * so that a screen reader says it.
 */
export function TestimonialConsent({
	id,
	text,
	quotable,
	withdraw,
}: {
	id: number
	text: string
	quotable: boolean
	withdraw: WithdrawAction
}) {
	const [state, submit, pending] = useActionState(withNetworkFailure(withdraw), null)
	const sentence = useRef<HTMLParagraphElement>(null)
	const done = state !== null && 'done' in state && !quotable

	useEffect(() => {
		if (done) sentence.current?.focus()
	}, [done])

	return (
		<>
			<p
				ref={sentence}
				id={`accord-${id}`}
				tabIndex={-1}
				data-testid="accord"
				className="scroll-mt-32 text-[#554950] text-sm focus:outline-none"
			>
				{text}
			</p>
			{quotable ? (
				<form action={submit}>
					<input type="hidden" name="id" value={id} />
					<button
						type="submit"
						disabled={pending}
						aria-busy={pending}
						aria-describedby={`accord-${id}`}
						className={`${pillClassName({ size: 'sm' })} disabled:cursor-wait disabled:opacity-60`}
					>
						Retirer mon accord
					</button>
				</form>
			) : null}
			<div role="alert" className="empty:hidden">
				{state !== null && 'failure' in state ? <p className={ART_NOTICE.error}>{state.failure}</p> : null}
			</div>
		</>
	)
}
