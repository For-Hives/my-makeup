'use client'

import { useRef, useState } from 'react'
import {
	CHANGE_MESSAGES,
	type PasswordChangeMode,
	type PasswordChangeResult,
	type PasswordChangeValues,
} from '@/lib/dashboard/change-password'
import { EditingPanel } from './EditingPanel'
import { ROW, SECONDARY } from './overview/card'
import { RowChevron } from './overview/Fold'

export type PasswordChangeSend = (valeurs: PasswordChangeValues) => Promise<PasswordChangeResult>
export type SetPasswordLinkSend = () => Promise<{ ok: boolean; message: string; session?: 'expiree' }>

const BUTTON = 'min-h-11 rounded-md px-4 py-2 font-medium'
const INPUT = 'min-h-11 rounded-md border border-neutral-400 bg-white px-3 py-2 text-base'

/**
 * « Mon mot de passe » in her space (ticket 999). With a password she knows, a button opens a dialog with three
 * fields: the current password, the new one and the new one again. A refusal keeps the dialog open with its
 * message; nothing was changed. Without one (an account that came from Google or Facebook), a button asks for the
 * link by email instead: nothing is typed. While a request is under way nothing can be sent again. The send
 * functions are properties: the page gives the Server Actions, a test gives fakes. Nothing typed is ever kept after
 * the dialog closes, shown in a message or sent anywhere but to the action.
 */
export function PasswordChange({
	mode,
	envoyer,
	demanderLien,
	reconnecter = adresse => window.location.assign(adresse),
}: {
	mode: PasswordChangeMode
	envoyer: PasswordChangeSend
	demanderLien: SetPasswordLinkSend
	reconnecter?: (adresse: string) => void
}) {
	const [open, setOpen] = useState(false)
	const [notice, setNotice] = useState('')
	const trigger = useRef<HTMLButtonElement>(null)
	const [pending, setPending] = useState(false)
	const lock = useRef(false)
	const byLink = mode === 'lien'

	async function askLink() {
		if (lock.current) return
		lock.current = true
		setPending(true)
		setNotice('')
		try {
			const result: Awaited<ReturnType<SetPasswordLinkSend>> = await demanderLien().catch(() => ({
				ok: false,
				message: CHANGE_MESSAGES.echec,
			}))
			if (result.session === 'expiree') reconnecter('/auth/signin')
			setNotice(result.message)
		} finally {
			lock.current = false
			setPending(false)
		}
	}

	return (
		<div data-testid="zone-mot-de-passe">
			{byLink ? (
				<button
					type="button"
					disabled={pending}
					aria-busy={pending}
					onClick={() => void askLink()}
					aria-describedby="mot-de-passe-par-email"
					className={ROW}
				>
					{pending ? 'Envoi…' : 'Créer un mot de passe'}
				</button>
			) : (
				<button
					ref={trigger}
					type="button"
					aria-haspopup="dialog"
					onClick={() => {
						setNotice('')
						setOpen(true)
					}}
					onKeyDown={evenement => {
						if (evenement.repeat) evenement.preventDefault()
					}}
					className={ROW}
				>
					Changer mon mot de passe
					<RowChevron />
				</button>
			)}
			{byLink ? (
				<p id="mot-de-passe-par-email" className={`pb-3 text-sm ${SECONDARY}`}>
					On t’envoie un lien par email.
				</p>
			) : null}
			<p role="status" className={notice ? 'pb-3 text-sm' : 'sr-only'} data-testid="mot-de-passe-statut">
				{notice}
			</p>
			{open ? (
				<PasswordForm
					envoyer={envoyer}
					retour={trigger}
					reconnecter={reconnecter}
					onFermer={() => setOpen(false)}
					onFait={message => {
						setOpen(false)
						setNotice(message)
					}}
				/>
			) : null}
		</div>
	)
}

function PasswordForm({
	envoyer,
	retour,
	reconnecter,
	onFermer,
	onFait,
}: {
	envoyer: PasswordChangeSend
	retour: React.RefObject<HTMLButtonElement | null>
	reconnecter: (adresse: string) => void
	onFermer: () => void
	onFait: (message: string) => void
}) {
	const [current, setCurrent] = useState('')
	const [password, setPassword] = useState('')
	const [confirmation, setConfirmation] = useState('')
	const [pending, setPending] = useState(false)
	const [message, setMessage] = useState('')
	const lock = useRef(false)

	async function change() {
		if (lock.current) return
		lock.current = true
		setPending(true)
		setMessage('')
		try {
			const result: PasswordChangeResult = await envoyer({ current, password, confirmation }).catch(() => ({
				ok: false as const,
				code: 'echec' as const,
				message: CHANGE_MESSAGES.echec,
			}))
			if (result.ok) {
				// What she typed goes with the dialog.
				onFait(result.message)
				return
			}
			if (result.session === 'expiree') reconnecter('/auth/signin')
			setMessage(result.message)
		} finally {
			lock.current = false
			setPending(false)
		}
	}

	const complete = current !== '' && password !== '' && confirmation !== ''
	return (
		<EditingPanel
			titre="Changer mon mot de passe"
			enCours={pending}
			modifie={complete}
			retour={retour}
			onFermer={onFermer}
		>
			<form
				noValidate
				aria-busy={pending}
				onSubmit={evenement => {
					evenement.preventDefault()
					void change()
				}}
				className="flex flex-col gap-4"
			>
				<Field
					id="mdp-actuel"
					label="Mot de passe actuel"
					autoComplete="current-password"
					valeur={current}
					onChange={setCurrent}
					disabled={pending}
				/>
				<Field
					id="mdp-nouveau"
					label="Nouveau mot de passe"
					hint="8 caractères minimum"
					autoComplete="new-password"
					valeur={password}
					onChange={setPassword}
					disabled={pending}
				/>
				<Field
					id="mdp-confirmation"
					label="Retape le nouveau"
					autoComplete="new-password"
					valeur={confirmation}
					onChange={setConfirmation}
					disabled={pending}
				/>
				<p className="text-sm">Tes autres appareils seront déconnectés.</p>
				<div role="alert">
					{message ? <p className="rounded-md bg-red-50 p-3 text-red-800 text-sm">{message}</p> : null}
				</div>
				<div className="flex flex-wrap gap-3">
					<button
						type="submit"
						disabled={pending || !complete}
						aria-busy={pending}
						className={`${BUTTON} bg-indigo-900 text-white disabled:cursor-not-allowed disabled:opacity-60`}
					>
						{pending ? 'Enregistrement…' : 'Enregistrer'}
					</button>
				</div>
			</form>
		</EditingPanel>
	)
}

function Field({
	id,
	label,
	hint,
	autoComplete,
	valeur,
	onChange,
	disabled,
}: {
	id: string
	label: string
	hint?: string
	autoComplete: string
	valeur: string
	onChange: (valeur: string) => void
	disabled: boolean
}) {
	return (
		<div className="flex flex-col gap-1">
			<label htmlFor={id} className="font-medium text-sm">
				{label}
			</label>
			<input
				id={id}
				name={id}
				type="password"
				autoComplete={autoComplete}
				value={valeur}
				disabled={disabled}
				onChange={evenement => onChange(evenement.target.value)}
				aria-describedby={hint ? `${id}-aide` : undefined}
				className={INPUT}
			/>
			{hint ? (
				<p id={`${id}-aide`} className="text-neutral-700 text-sm">
					{hint}
				</p>
			) : null}
		</div>
	)
}
