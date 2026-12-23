'use client'

import { useRef, useState } from 'react'
import { trackSave } from '@/lib/dashboard/analytics'
import { type AvailabilityValues, PAUSED_TEXT } from '@/lib/dashboard/availability'
import { FAILURE_MESSAGE, type SaveResult } from '@/lib/dashboard/result'
import { ROW, SECONDARY } from './overview/card'

export type AvailabilityUpload = (valeurs: AvailabilityValues) => Promise<SaveResult<AvailabilityValues>>

const PAUSED_ID = 'disponibilite-en-pause'

/**
 * The switch of the card « Disponibilité » (ticket 124). It shows the stored state and changes it
 * only once the server has answered with what it stored (never before): a failure leaves the
 * switch where it was and says so. While a save is under way the switch is locked, so a double
 * click or a held key sends one request; a held Space or Enter does not toggle it again.
 *
 * The place of the knob says the state, never the colour alone; while she is unavailable, a line says what it costs her,
 * tied to the switch.
 */
export function AvailabilitySwitch({ disponible, envoyer }: { disponible: boolean; envoyer: AvailabilityUpload }) {
	const [state, setState] = useState(disponible)
	const [seen, setSeen] = useState(disponible)
	const [pending, setPending] = useState(false)
	const [message, setMessage] = useState('')
	const [announcement, setAnnouncement] = useState('')
	const lock = useRef(false)

	// The page was read again (another tab, a reload of the data): follow the stored value.
	if (seen !== disponible) {
		setSeen(disponible)
		setState(disponible)
	}

	async function toggle() {
		if (lock.current) return
		lock.current = true
		setPending(true)
		setMessage('')
		setAnnouncement('')
		try {
			const result: SaveResult<AvailabilityValues> = await envoyer({ disponible: !state }).catch(() => ({
				ok: false,
				message: FAILURE_MESSAGE,
			}))
			trackSave('disponibilite', result)
			if (result.ok) {
				setState(result.valeurs.disponible)
				setAnnouncement(result.valeurs.disponible ? 'Tu es disponible.' : 'Tu es en pause.')
			} else {
				setMessage(result.message)
			}
		} finally {
			lock.current = false
			setPending(false)
		}
	}

	return (
		<div>
			<button
				type="button"
				role="switch"
				aria-checked={state}
				aria-describedby={state ? undefined : PAUSED_ID}
				aria-busy={pending}
				disabled={pending}
				onClick={() => void toggle()}
				// Held down, Enter repeats: one press toggles once.
				onKeyDown={evenement => {
					if (evenement.repeat) evenement.preventDefault()
				}}
				className={`${ROW} justify-between gap-3 disabled:cursor-wait`}
			>
				<span>Je suis disponible</span>
				<span
					aria-hidden="true"
					className={`flex h-6 w-11 items-center rounded-full p-0.5 ${state ? 'justify-end bg-indigo-700' : 'justify-start bg-neutral-500'}`}
				>
					<span className="h-5 w-5 rounded-full bg-white" />
				</span>
			</button>
			{state ? null : (
				<p id={PAUSED_ID} className={`text-sm ${SECONDARY}`}>
					{PAUSED_TEXT}
				</p>
			)}
			<p role="status" className="sr-only">
				{announcement}
			</p>
			<div role="alert">
				{message ? <p className="rounded-md bg-red-50 p-3 text-red-800 text-sm">{message}</p> : null}
			</div>
		</div>
	)
}
