import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import type { Payload } from 'payload'
import { deleteAccountAndDependents } from '@/lib/account/deletion'
import { createRateLimit, type RateLimit } from '@/lib/auth/rate-limit'
import type { EmailToSend } from '@/lib/emails/send'
import { FEEDBACK_MESSAGES } from '@/lib/feedback/feedback'
import {
	closeFeedbackInvite,
	feedbackRateLimit,
	readMyTestimonials,
	saveFeedback,
	withdrawConsent,
} from '@/lib/feedback/save'
import { createAccount } from '../support/account-factory'
import { emptyBase, testPayload } from '../support/payload-test'
import { callRest } from '../support/rest'

/**
 * What a makeup artist tells the team, against the real database: what is stored and for whom, the consent and its
 * withdrawal, the invitation, the brake, the mails to the team, and what goes with the account. The rights of each role on
 * the collection are in payload-access.test.ts; the form is in tests/unit/artist-feedback.test.tsx. No mail leaves.
 */

beforeEach(() => feedbackRateLimit.vider())
afterEach(emptyBase)

const PROFILE = { firstName: 'Léa', city: { name: 'Annecy' } }
const TESTIMONIAL = { kind: 'testimonial', message: 'Je reçois plus de demandes depuis que j’ai ma page.' }

/** Mails and log lines of one call, kept in memory. */
function teamMail(send?: () => Promise<undefined>) {
	const mails: EmailToSend[] = []
	const lines: string[] = []
	const jobs: Promise<void>[] = []
	return {
		mails,
		lines,
		done: () => Promise.all(jobs),
		mail: {
			send:
				send ??
				(async (email: EmailToSend) => {
					mails.push(email)
					return undefined
				}),
			recipient: 'equipe@example.test',
			after: (job: () => Promise<void>) => void jobs.push(job()),
			log: { info: (line: string) => void lines.push(line), erreur: (line: string) => void lines.push(line) },
		},
	}
}

async function artist() {
	const { id } = await createAccount('maquilleuse-sans-profil')
	return { id: Number(id) }
}

async function send(
	payload: Payload,
	account: { id: number },
	form: Record<string, unknown>,
	options: { profile?: typeof PROFILE | null; rateLimit?: RateLimit } = {}
) {
	const team = teamMail()
	const result = await saveFeedback({
		payload,
		artist: account,
		profile: options.profile === undefined ? PROFILE : options.profile,
		form: { get: name => form[name] },
		mail: team.mail,
		...(options.rateLimit && { rateLimit: options.rateLimit }),
	})
	await team.done()
	return { result, ...team }
}

const rows = async (payload: Payload) =>
	(await payload.find({ collection: 'artist-feedback', depth: 0, pagination: false, sort: 'id' })).docs
const inviteClosedAt = async (payload: Payload, id: number) =>
	(await payload.findByID({ collection: 'pros', id, depth: 0 })).feedbackInviteClosedAt

describe('envoyer un avis', () => {
	test('une idée est enregistrée pour le compte de la session, sans accord même si la case est forcée ; l’équipe est prévenue sans son texte', async () => {
		const payload = await testPayload()
		const account = await artist()
		const { result, mails } = await send(payload, account, {
			kind: 'idea',
			message: 'Une page pour mes tarifs de groupe.',
			consent: 'on',
			// Nothing of this is read: the account is the one of the session.
			pro: 999_999,
			quotedAs: 'Une autre',
		})
		expect(result).toEqual({ sent: { kind: 'idea', quotedAs: null } })
		const [row] = await rows(payload)
		expect(row).toMatchObject({ pro: account.id, kind: 'idea', message: 'Une page pour mes tarifs de groupe.' })
		expect(row?.consentAt).toBeFalsy()
		expect(row?.quotedAs).toBeFalsy()
		expect(mails).toHaveLength(1)
		expect(mails[0]).toMatchObject({ a: 'equipe@example.test', sujet: 'Nouvel avis d’une maquilleuse : une idée' })
		expect(JSON.stringify(mails)).not.toContain('tarifs de groupe')
		expect(mails[0]?.texte).toContain(`/admin/collections/artist-feedback/${row?.id}`)
	})

	test('un témoignage sans la case n’est pas citable ; avec la case, la signature est celle de son profil', async () => {
		const payload = await testPayload()
		const account = await artist()
		expect((await send(payload, account, TESTIMONIAL)).result).toEqual({
			sent: { kind: 'testimonial', quotedAs: null },
		})
		const consented = await send(payload, account, { ...TESTIMONIAL, consent: 'on' })
		expect(consented.result).toEqual({ sent: { kind: 'testimonial', quotedAs: 'Léa, Annecy' } })
		const [without, given] = await rows(payload)
		expect(without?.consentAt).toBeFalsy()
		expect(given?.quotedAs).toBe('Léa, Annecy')
		expect(given?.consentAt).toBeTruthy()
		expect(consented.mails[0]?.texte).toContain('Elle autorise sa citation.')
		expect(consented.mails[0]?.texte).not.toContain('Léa')
		expect((await readMyTestimonials(payload, account.id)).map(({ quotable }) => quotable)).toEqual([true, false])
	})

	test('sans signature complète, la case ne vaut rien : le témoignage part pour l’équipe seulement', async () => {
		const payload = await testPayload()
		const { result } = await send(payload, await artist(), { ...TESTIMONIAL, consent: 'on' }, { profile: null })
		expect(result).toEqual({ sent: { kind: 'testimonial', quotedAs: null } })
		expect((await rows(payload))[0]?.consentAt).toBeFalsy()
	})

	test('un refus n’écrit rien, ne prévient personne et laisse l’invitation ouverte', async () => {
		const payload = await testPayload()
		const account = await artist()
		const { result, mails } = await send(payload, account, { kind: 'idea', message: 'court' })
		expect(result).toMatchObject({ errors: { message: FEEDBACK_MESSAGES.tooShort }, values: { message: 'court' } })
		expect(await rows(payload)).toEqual([])
		expect(mails).toEqual([])
		expect(await inviteClosedAt(payload, account.id)).toBeFalsy()
	})

	test('un courriel qui échoue ne perd rien, et le journal ne porte pas son texte', async () => {
		const payload = await testPayload()
		const team = teamMail(() => Promise.reject(new Error('relais en panne')))
		const result = await saveFeedback({
			payload,
			artist: await artist(),
			profile: PROFILE,
			form: { get: name => TESTIMONIAL[name as keyof typeof TESTIMONIAL] },
			mail: team.mail,
		})
		await team.done()
		expect(result).toMatchObject({ sent: { kind: 'testimonial' } })
		expect(await rows(payload)).toHaveLength(1)
		expect(team.lines).toHaveLength(1)
		expect(team.lines.join()).not.toContain('demandes')
	})
})

describe('cinq envois par jour et par compte', () => {
	test('le sixième est refusé et rend son texte ; une saisie refusée ne compte pas ; un autre compte est libre', async () => {
		const payload = await testPayload()
		const account = await artist()
		const idea = { kind: 'idea', message: 'Une idée assez longue.' }
		await send(payload, account, { kind: 'idea', message: 'court' })
		for (let i = 0; i < 5; i++) expect((await send(payload, account, idea)).result).toHaveProperty('sent')
		const sixth = await send(payload, account, idea)
		expect(sixth.result).toMatchObject({ failure: FEEDBACK_MESSAGES.throttled, values: { message: idea.message } })
		expect(sixth.mails).toEqual([])
		expect(await rows(payload)).toHaveLength(5)
		expect((await send(payload, await artist(), idea)).result).toHaveProperty('sent')
	})

	test('un enregistrement qui échoue rend la place et garde le texte', async () => {
		const payload = await testPayload()
		const rateLimit = createRateLimit({ nom: `avis-${crypto.randomUUID()}`, limite: 1, fenetreMs: 60_000 })
		const idea = { kind: 'idea', message: 'Une idée assez longue.' }
		// No such account: the database refuses the row.
		const failed = await send(payload, { id: 2_000_000_000 }, idea, { rateLimit })
		expect(failed.result).toMatchObject({ failure: FEEDBACK_MESSAGES.notSaved, values: { message: idea.message } })
		expect(failed.lines.join()).not.toContain(idea.message)
		expect(rateLimit.prendre('2000000000').autorise).toBe(true)
	})
})

describe('l’invitation', () => {
	test('« Non merci » ou un premier envoi la ferme pour de bon ; la première date reste', async () => {
		const payload = await testPayload()
		const [declined, sender] = [await artist(), await artist()]
		await closeFeedbackInvite(payload, declined)
		const first = await inviteClosedAt(payload, declined.id)
		expect(first).toBeTruthy()
		await closeFeedbackInvite(payload, { ...declined, feedbackInviteClosedAt: first })
		expect(await inviteClosedAt(payload, declined.id)).toBe(first)

		expect(await inviteClosedAt(payload, sender.id)).toBeFalsy()
		await send(payload, sender, { kind: 'problem', message: 'La photo ne se charge pas.' })
		expect(await inviteClosedAt(payload, sender.id)).toBeTruthy()
	})
})

describe('retirer son accord', () => {
	async function consented() {
		const payload = await testPayload()
		const account = await artist()
		await send(payload, account, { ...TESTIMONIAL, consent: 'on' })
		const [row] = await rows(payload)
		if (!row) throw new Error('pas de témoignage')
		return { payload, account, id: row.id }
	}

	test('un geste : la date est écrite, la signature effacée, l’équipe prévenue ; le refaire ne change rien', async () => {
		const { payload, account, id } = await consented()
		const team = teamMail()
		expect(await withdrawConsent(payload, account.id, String(id), team.mail)).toBe(true)
		await team.done()
		const [row] = await rows(payload)
		expect(row?.withdrawnAt).toBeTruthy()
		expect(row?.quotedAs).toBeNull()
		expect(row?.consentAt).toBeTruthy()
		expect(row?.message).toBe(TESTIMONIAL.message)
		expect(team.mails.map(({ sujet }) => sujet)).toEqual(['Accord retiré pour un témoignage'])
		expect(team.mails[0]?.texte).toContain(`n° ${id}`)

		expect(await withdrawConsent(payload, account.id, String(id), team.mail)).toBe(true)
		await team.done()
		expect((await rows(payload))[0]?.withdrawnAt).toBe(row?.withdrawnAt as string)
		expect(team.mails).toHaveLength(1)
	})

	test('une autre maquilleuse ne lit ni ne retire rien, et un numéro forgé ne mène nulle part', async () => {
		const { payload, id } = await consented()
		const other = await artist()
		const team = teamMail()
		expect(await readMyTestimonials(payload, other.id)).toEqual([])
		for (const input of [String(id), '0', '-1', '1 or 1=1', '', null, { equals: id }])
			expect(await withdrawConsent(payload, other.id, input, team.mail)).toBe(false)
		await team.done()
		expect((await rows(payload))[0]?.withdrawnAt).toBeFalsy()
		expect(team.mails).toEqual([])
	})

	test('un témoignage envoyé sans accord n’a rien à retirer', async () => {
		const payload = await testPayload()
		const account = await artist()
		await send(payload, account, TESTIMONIAL)
		const [row] = await rows(payload)
		expect(await withdrawConsent(payload, account.id, String(row?.id), teamMail().mail)).toBe(false)
		expect((await rows(payload))[0]?.withdrawnAt).toBeFalsy()
	})
})

describe('ce qui sort, et ce qui part avec le compte', () => {
	test('ni un visiteur ni une maquilleuse ne lit un avis par l’API, le sien compris', async () => {
		const payload = await testPayload()
		const account = await createAccount('maquilleuse-sans-profil')
		await send(payload, { id: Number(account.id) }, { ...TESTIMONIAL, consent: 'on' })
		const [row] = await rows(payload)
		for (const headers of [{}, account.session.enTetes])
			for (const path of ['/api/artist-feedback', `/api/artist-feedback/${row?.id}`]) {
				const { statut: status, texte: text } = await callRest('GET', path, { enTetes: headers })
				expect(status).toBe(403)
				expect(text).not.toContain('demandes')
			}
	})

	test('supprimer le compte, même sans profil, supprime ses avis et laisse ceux des autres', async () => {
		const payload = await testPayload()
		const [leaving, staying] = [await artist(), await artist()]
		await send(payload, leaving, { ...TESTIMONIAL, consent: 'on' })
		await send(payload, leaving, { kind: 'idea', message: 'Une idée assez longue.' })
		await send(payload, staying, TESTIMONIAL)
		expect(await deleteAccountAndDependents(payload, leaving.id)).toMatchObject({ supprime: true })
		expect((await rows(payload)).map(({ pro }) => pro)).toEqual([staying.id])
	})
})
