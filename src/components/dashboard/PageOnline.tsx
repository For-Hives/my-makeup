'use client'

import { useEffect, useState } from 'react'
import { ACTION, SECONDARY } from './overview/card'
import { Fold } from './overview/Fold'

/** What she reads once the address is on the clipboard. */
export const COPIED_TEXT = 'Lien copié'

/** What she reads when the browser refuses the copy: she can still select the address by hand. */
export const COPY_FAILURE_TEXT = 'Copie impossible. Sélectionne le lien.'

/** The steps of « Mettre le lien sur Instagram », in the order she does them on her phone. */
export const INSTAGRAM_STEPS = [
	'Copie ton lien.',
	'Sur Instagram, « Modifier le profil ».',
	'« Liens », puis « Ajouter un lien externe ».',
	'Colle, puis enregistre.',
] as const

/**
 * The address of her page (ticket 306), in the card that says it is online: the address in clear (without « https:// », which
 * the copy keeps), a button that copies it, a button that shares it through the share sheet of the
 * phone (only where the browser has one), and how to put it in her Instagram bio.
 *
 * The clipboard is a place a browser may refuse: the call is wrapped, and a failure is said. The
 * share sheet is looked for after the first render, so the server and the browser draw the same page.
 */
export function PageOnline({ adresse }: { adresse: string }) {
	const [status, setStatus] = useState('')
	const [canShare, setCanShare] = useState(false)

	useEffect(() => {
		try {
			setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function')
		} catch {
			setCanShare(false)
		}
	}, [])

	async function copy() {
		try {
			await navigator.clipboard.writeText(adresse)
			setStatus(COPIED_TEXT)
		} catch {
			setStatus(COPY_FAILURE_TEXT)
		}
	}

	async function share() {
		try {
			await navigator.share({ url: adresse, title: 'Ma page My Makeup' })
		} catch {
			// She closed the share sheet, or it is not available now: nothing to say.
		}
	}

	return (
		<div data-testid="page-en-ligne" className="mt-4">
			<p data-testid="page-en-ligne-adresse" className={`break-all text-sm ${SECONDARY}`}>
				{adresse.replace('https://', '')}
			</p>
			<div className="mt-2 flex flex-wrap items-center gap-2">
				<button type="button" onClick={() => void copy()} className={ACTION}>
					Copier le lien
				</button>
				{canShare ? (
					<button type="button" onClick={() => void share()} className={ACTION}>
						Partager
					</button>
				) : null}
				<p role="status" data-testid="page-en-ligne-statut" className="text-sm">
					{status}
				</p>
			</div>
			<Fold label="Mettre le lien sur Instagram">
				<ol className="list-decimal space-y-1 pt-1 pb-3 pl-6">
					{INSTAGRAM_STEPS.map(step => (
						<li key={step}>{step}</li>
					))}
				</ol>
			</Fold>
		</div>
	)
}
