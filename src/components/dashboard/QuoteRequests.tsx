import { dayText } from '@/lib/emails/quote'
import type { MyQuote } from '@/lib/quote/dashboard'
import { QUOTE_RETENTION_MONTHS, QUOTE_STATUS_LABELS, SERVICE_TYPE_LABELS } from '@/lib/quote/request'
import { ACTION, CARD, LINK, MAIN_ACTION, SECONDARY, TITLE } from './overview/card'
import { Fold } from './overview/Fold'

const RECEIVED = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })

/** What she sees without opening anything: the latest ones, and every new one further down. */
const SHOWN = 3

/**
 * « Demandes de devis » (issue 1003): the quote requests clients sent from her profile, the newest first, with
 * their status. Her own and nobody else's: the list is read by the profile of her session. `quotes` is `null`
 * when the reading failed. A request comes by email too; this card keeps them in one place. The latest are
 * shown, the older ones folded; the fold opens when it holds a new one, and stays open once that one is answered.
 *
 * The contact of the client is shown here, to her alone: a page of the space is never shared nor listed by a search engine.
 */
export function QuoteRequests({
	quotes,
	mark,
}: {
	quotes: readonly MyQuote[] | null
	/** The Server Action that marks a request answered or new again (`quote-actions.ts`). */
	mark: (form: FormData) => Promise<void>
}) {
	const older = quotes?.slice(SHOWN) ?? []
	return (
		<section aria-labelledby="mes-devis-titre" data-testid="mes-devis" className={CARD}>
			<h2 id="mes-devis-titre" className={TITLE}>
				Demandes de devis
			</h2>
			{quotes === null ? (
				<p className="mt-2">Demandes indisponibles. Reviens dans un instant.</p>
			) : quotes.length === 0 ? (
				<p className={`mt-1 ${SECONDARY}`} data-testid="mes-devis-vide">
					Aucune pour l’instant.
				</p>
			) : (
				<>
					<QuoteList quotes={quotes.slice(0, SHOWN)} mark={mark} />
					{older.length > 0 ? (
						<Fold
							label={`Voir les autres (${older.length})`}
							open={older.some(quote => quote.status === 'new')}
							testId="mes-devis-avant"
						>
							<QuoteList quotes={older} mark={mark} />
						</Fold>
					) : null}
					<p className={`mt-3 text-sm ${SECONDARY}`}>Demandes effacées après {QUOTE_RETENTION_MONTHS} mois.</p>
				</>
			)}
		</section>
	)
}

function QuoteList({ quotes, mark }: { quotes: readonly MyQuote[]; mark: (form: FormData) => Promise<void> }) {
	return (
		<ul className="divide-y divide-[#E6DCD5]">
			{quotes.map(quote => (
				<li key={quote.id} data-testid="mon-devis" className="py-4">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="font-semibold">
							{quote.clientFirstName} · {SERVICE_TYPE_LABELS[quote.serviceType]}
						</h3>
						<span
							data-testid="mon-devis-statut"
							className={
								quote.status === 'new'
									? 'rounded-full bg-indigo-100 px-3 py-1 font-medium text-indigo-900 text-sm'
									: `text-sm ${SECONDARY}`
							}
						>
							{QUOTE_STATUS_LABELS[quote.status]}
						</span>
					</div>
					<p className="break-words">
						{dayText(quote.eventDate)}, {quote.place}
					</p>
					<p className="mt-2 whitespace-pre-line break-words">{quote.message}</p>
					{quote.status === 'new' ? (
						<p className={`mt-1 text-sm ${SECONDARY}`}>Reçue le {RECEIVED.format(new Date(quote.receivedAt))}</p>
					) : null}
					<div className="mt-3 flex flex-wrap gap-2">
						<a
							href={`mailto:${quote.clientEmail}`}
							aria-label={`Répondre à ${quote.clientFirstName}`}
							className={quote.status === 'new' ? MAIN_ACTION : ACTION}
						>
							Répondre
						</a>
						{quote.clientPhone ? (
							<a
								href={`tel:${quote.clientPhone.replace(/[^\d+]/g, '')}`}
								aria-label={`Appeler ${quote.clientFirstName}`}
								className={ACTION}
							>
								Appeler
							</a>
						) : null}
						<form action={mark}>
							<input type="hidden" name="id" value={quote.id} />
							<input type="hidden" name="status" value={quote.status === 'new' ? 'answered' : 'new'} />
							{quote.status === 'new' ? (
								<button type="submit" aria-label={`J’ai répondu à ${quote.clientFirstName}`} className={ACTION}>
									J’ai répondu
								</button>
							) : (
								<button
									type="submit"
									aria-label={`Annuler : pas encore répondu à ${quote.clientFirstName}`}
									className={`${LINK} px-2 text-sm`}
								>
									Annuler
								</button>
							)}
						</form>
					</div>
				</li>
			))}
		</ul>
	)
}
