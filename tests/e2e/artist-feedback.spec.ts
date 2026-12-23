import { type Browser, expect, type Page, test } from '@playwright/test'
import { FEEDBACK_MESSAGES } from '../../src/lib/feedback/feedback'
import { createAccount } from '../support/account-factory'
import { violationsSevere } from '../support/axe'
import { mailReceived } from '../support/mailpit'
import { testPayload } from '../support/payload-test'
import { fileForPayload } from '../support/photos'

/**
 * What a makeup artist tells the team, in a real browser, at 390 and 1440 px: the invitation of « Mon espace » and its
 * end, the page, a testimonial with its consent and its withdrawal, and what is shown when she has no signature yet. All
 * made-up people; the mails to the team land in the catcher of the bench.
 */

let counter = 0
test.beforeEach(({ context }) =>
	context.setExtraHTTPHeaders({ 'x-forwarded-for': `192.0.2.${150 + (++counter % 50)}` })
)

const created: number[] = []
test.afterEach(async () => {
	const payload = await testPayload()
	for (const account of created.splice(0)) {
		await payload.delete({ collection: 'artist-feedback', where: { pro: { equals: account } } }).catch(() => undefined)
		const { docs } = await payload.find({ collection: 'profiles', depth: 0, where: { pro: { equals: account } } })
		for (const { id } of docs) await payload.delete({ collection: 'profiles', id }).catch(() => undefined)
		await payload.delete({ collection: 'pros', id: account }).catch(() => undefined)
	}
})

/** An artist signed in, with a page online when `online`: the four conditions of the single rule. */
async function artist(online: boolean) {
	const account = await createAccount('maquilleuse')
	created.push(Number(account.id))
	if (!online) return account
	const payload = await testPayload()
	const { docs } = await payload.find({ collection: 'profiles', depth: 0, where: { pro: { equals: account.id } } })
	const media = await payload.create({
		collection: 'media',
		data: { owner: Number(account.id), alt: 'Photo principale' },
		file: fileForPayload(),
	})
	await payload.update({
		collection: 'profiles',
		id: docs[0]?.id as number,
		data: {
			firstName: 'Léa',
			lastName: 'Fictive',
			specialty: 'Mariée',
			city: { name: 'Annecy', inseeCode: '74010' },
			mainPicture: media.id,
			description: 'Une présentation fictive du banc. '.repeat(5),
			networks: { instagram: 'https://www.instagram.com/fictive' },
			serviceOffers: [{ name: 'Maquillage mariée', priceText: '120 €' }],
		},
	})
	return account
}

/** Changes her profile behind the open page, as another tab would. */
async function changeProfile(account: number | string, data: Record<string, unknown>) {
	const payload = await testPayload()
	const { docs } = await payload.find({ collection: 'profiles', depth: 0, where: { pro: { equals: account } } })
	await payload.update({ collection: 'profiles', id: docs[0]?.id as number, data })
}

const feedbackOf = async (account: number | string) =>
	(await (await testPayload()).find({ collection: 'artist-feedback', depth: 0, where: { pro: { equals: account } } }))
		.docs

const shoot = async (page: Page, name: string) => {
	// The header sticks to the top of the window: from the top of the page, a full capture shows it once, in its place.
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
	// Without motion, a card below the fold is there at once: a full capture does not scroll to make it appear.
	await page.emulateMedia({ reducedMotion: 'reduce' })
	const file = `avis-${name}-${page.viewportSize()?.width}.png`
	const { SCREENSHOT_DIR } = process.env
	await page.screenshot({
		path: SCREENSHOT_DIR ? `${SCREENSHOT_DIR}/${file}` : test.info().outputPath(file),
		fullPage: true,
	})
	await page.emulateMedia({ reducedMotion: null })
}

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

const TESTIMONIAL = 'Grâce à ma page, deux mariées m’ont écrit ce mois-ci.'

/** The subjects of the mails the team received about this row, the oldest first. None may hold her words or her name. */
async function teamMails(id: number): Promise<string[]> {
	const sheet = new RegExp(`/admin/collections/artist-feedback/${id}\\b`)
	const about = (await mailReceived('contact@example.test')).filter(mail => sheet.test(mail.texte))
	for (const mail of about) {
		const whole = `${mail.sujet} ${mail.texte} ${mail.html}`
		expect(whole).not.toContain('deux mariées')
		expect(whole).not.toContain('Léa')
	}
	return about.map(mail => mail.sujet).reverse()
}

/** Whether the sticky header covers this element: what a click in its middle would meet. */
const behindHeader = (page: Page, testId: string) =>
	page.getByTestId(testId).evaluate(node => {
		const { left, top, width } = node.getBoundingClientRect()
		return !node.contains(document.elementFromPoint(left + width / 2, top + 4))
	})

const choose = (page: Page, title: string) => page.getByRole('radio', { name: title, exact: true }).check()

test.describe('les avis des maquilleuses', { tag: '@mobile' }, () => {
	test('de l’invitation au témoignage cité, puis l’accord retiré ; l’invitation ne revient pas', async ({
		context,
		page,
	}) => {
		const account = await artist(true)
		await context.addCookies(account.session.cookies)
		await page.goto('/auth/profil')
		const invite = page.getByTestId('invitation-avis')
		await expect(invite).toBeVisible()
		for (const target of [invite.getByRole('link'), invite.getByRole('button')])
			expect((await target.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
		// One way to the page at a time: the line of the account waits until the invitation is closed.
		await expect(page.getByTestId('mes-avis')).toHaveCount(0)
		expect(await violationsSevere(page)).toEqual([])
		await shoot(page, 'espace')

		await invite.getByRole('link', { name: 'Donner mon avis' }).click()
		await expect(page).toHaveURL(/\/auth\/profil\/avis$/)
		await expect(page.getByRole('heading', { level: 1, name: 'Ton avis' })).toBeVisible()
		await expect(page.getByRole('navigation', { name: 'Retour' }).getByRole('link')).toHaveAttribute(
			'href',
			'/auth/profil'
		)
		await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
		await expect(page.getByRole('checkbox')).toHaveCount(0)
		// The three choices: one line, 44 px high.
		const choices = await Promise.all((await page.locator('fieldset label').all()).map(label => label.boundingBox()))
		expect(choices).toHaveLength(3)
		expect(new Set(choices.map(box => box?.y)).size).toBe(1)
		for (const box of choices) expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
		await shoot(page, 'page')

		await choose(page, 'Témoignage')
		const consent = page.getByRole('checkbox', { name: /signé « Léa, Annecy »/ })
		await expect(consent).not.toBeChecked()
		await page.getByLabel('Ton message').fill(TESTIMONIAL)
		await consent.check()
		expect(await violationsSevere(page)).toEqual([])
		expect(await noSideScroll(page)).toBe(true)
		await shoot(page, 'temoignage')
		await page.getByRole('button', { name: 'Envoyer' }).click()

		await expect(page.getByTestId('avis-envoye')).toHaveText('Merci !')
		// The page got shorter: the confirmation is under the sticky header of the site, never behind it.
		expect(await behindHeader(page, 'avis-envoye')).toBe(false)
		const testimonial = page.getByTestId('mon-temoignage')
		await expect(testimonial).toHaveCount(1)
		await expect(testimonial.getByTestId('accord')).toHaveText('On peut le publier, signé « Léa, Annecy ».')
		await shoot(page, 'envoye')
		// What she allowed is stored under the very signature she read next to the box.
		const docs = await feedbackOf(account.id)
		expect(docs).toMatchObject([{ message: TESTIMONIAL, quotedAs: 'Léa, Annecy', consentAt: expect.any(String) }])
		const id = docs[0]?.id as number
		await expect.poll(() => teamMails(id)).toEqual(['Nouvel avis d’une maquilleuse : un témoignage'])

		await testimonial.getByRole('button', { name: 'Retirer mon accord' }).click()
		await expect(testimonial.getByTestId('accord')).toHaveText('Accord retiré')
		await expect(testimonial.getByTestId('accord')).toBeFocused()
		expect(await feedbackOf(account.id)).toMatchObject([{ quotedAs: null, withdrawnAt: expect.any(String) }])
		// Nothing on the page still says that it may be published.
		await expect(page.getByText('On peut le publier')).toHaveCount(0)
		await expect(page.getByTestId('avis-envoye')).toHaveCount(0)
		await expect(testimonial.getByRole('button')).toHaveCount(0)
		await shoot(page, 'retire')
		await expect
			.poll(() => teamMails(id))
			.toEqual(['Nouvel avis d’une maquilleuse : un témoignage', 'Accord retiré pour un témoignage'])
		await page.reload()
		await expect(testimonial.getByTestId('accord')).toHaveText('Accord retiré')
		// Read on the page loaded again: right after an action, Next takes the title of the document away and puts it back.
		await expect(page).toHaveTitle(/Ton avis/)
		expect(await violationsSevere(page)).toEqual([])

		// The first message closed the invitation; the line of her account stays, and leads here.
		await page.goto('/auth/profil')
		await expect(page.getByTestId('avancement')).toBeVisible()
		await expect(invite).toHaveCount(0)
		await page.getByTestId('mes-avis').getByRole('link', { name: 'Ton avis, tes témoignages' }).click()
		await expect(page).toHaveURL(/\/auth\/profil\/avis$/)
	})

	test('« Non merci » ferme l’invitation pour de bon, même sans JavaScript', async ({
		browser,
		baseURL,
	}: {
		browser: Browser
		baseURL: string | undefined
	}) => {
		const account = await artist(true)
		const plain = await browser.newContext({ baseURL, javaScriptEnabled: false })
		try {
			await plain.addCookies(account.session.cookies)
			const page = await plain.newPage()
			await page.goto('/auth/profil')
			await page.getByTestId('invitation-avis').getByRole('button', { name: 'Non merci' }).click()
			await expect(page.getByTestId('invitation-avis')).toHaveCount(0)
			await expect(page.getByTestId('mes-avis')).toBeVisible()
			await page.goto('/auth/profil')
			await expect(page.getByTestId('invitation-avis')).toHaveCount(0)
		} finally {
			await plain.close()
		}
	})

	test('en brouillon : pas d’invitation, la page reste ouverte, et sans signature la case laisse place au lien vers son profil', async ({
		context,
		page,
	}) => {
		const account = await artist(false)
		await context.addCookies(account.session.cookies)
		await page.goto('/auth/profil')
		await expect(page.getByTestId('avancement')).toHaveAttribute('data-statut', 'draft')
		await expect(page.getByTestId('invitation-avis')).toHaveCount(0)
		await shoot(page, 'espace-brouillon')
		await page.getByTestId('mes-avis').getByRole('link').click()
		// An empty send says what is missing, under each field.
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('erreur-kind')).toHaveText('Choisis un type d’avis.')
		await expect(page.getByTestId('erreur-message')).toHaveText('Écris au moins 10 caractères.')
		await shoot(page, 'erreurs')

		await choose(page, 'Témoignage')
		await expect(page.getByRole('checkbox')).toHaveCount(0)
		await expect(page.getByRole('link', { name: 'Compléter mon profil' })).toHaveAttribute(
			'href',
			/^\/auth\/apercu-profil\?mode=edition#bloc-/
		)
		await shoot(page, 'sans-signature')
		await page.getByLabel('Ton message').fill('Un témoignage pour l’équipe seulement.')
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('avis-envoye')).toHaveText('Merci !')
		await expect(page.getByTestId('accord')).toHaveText('Lu par l’équipe seulement')
		expect(await feedbackOf(account.id)).toMatchObject([{ quotedAs: null, consentAt: null }])
	})

	test('elle écrit, complète son profil dans un autre onglet et revient : son texte est là, et la case est apparue', async ({
		context,
		page,
	}) => {
		const account = await artist(false)
		await context.addCookies(account.session.cookies)
		await page.goto('/auth/profil/avis')
		await choose(page, 'Témoignage')
		await page.getByLabel('Ton message').fill(TESTIMONIAL)
		const opened = context.waitForEvent('page')
		await page.getByRole('link', { name: 'Compléter mon profil' }).click()
		const other = await opened
		await expect(other).toHaveURL(/\/auth\/apercu-profil\?mode=edition#bloc-/)
		await changeProfile(account.id, { firstName: 'Léa', city: { name: 'Annecy', inseeCode: '74010' } })
		await other.close()
		// A tab driven by a test never counts as hidden, so the event of a real return is sent by hand.
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
		await expect(page.getByRole('checkbox', { name: /signé « Léa, Annecy »/ })).not.toBeChecked()
		await expect(page.getByLabel('Ton message')).toHaveValue(TESTIMONIAL)

		const policy = context.waitForEvent('page')
		await page.getByTestId('accord-citation').getByRole('link', { name: 'En savoir plus' }).click()
		await expect(await policy).toHaveURL(/\/politique-de-confidentialite#avis-des-maquilleuses$/)
		await expect(page.getByLabel('Ton message')).toHaveValue(TESTIMONIAL)

		// Sent without the box: for the team only, and stored so.
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('accord')).toHaveText('Lu par l’équipe seulement')
		expect(await feedbackOf(account.id)).toMatchObject([{ quotedAs: null, consentAt: null }])
		await shoot(page, 'sans-accord')
	})

	test('elle revient sur l’onglet sans réseau : son texte est là ; avec le réseau, la case apparaît', async ({
		context,
		page,
	}) => {
		const account = await artist(false)
		await context.addCookies(account.session.cookies)
		await page.goto('/auth/profil/avis')
		await choose(page, 'Témoignage')
		await page.getByLabel('Ton message').fill(TESTIMONIAL)
		await changeProfile(account.id, { firstName: 'Léa', city: { name: 'Annecy', inseeCode: '74010' } })

		// A mark on this document: a page loaded again, even later, would not carry it.
		await page.evaluate(() => document.documentElement.setAttribute('data-same-document', ''))
		await context.setOffline(true)
		const failed = page.waitForEvent('requestfailed')
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
		await failed
		await expect(page.getByLabel('Ton message')).toHaveValue(TESTIMONIAL)

		await context.setOffline(false)
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
		await expect(page.getByRole('checkbox', { name: /signé « Léa, Annecy »/ })).not.toBeChecked()
		await expect(page.getByLabel('Ton message')).toHaveValue(TESTIMONIAL)
		await expect(page.locator('html')).toHaveAttribute('data-same-document', '')
	})

	test('sa ville change entre l’affichage et l’envoi : l’accord est redemandé sous la nouvelle signature', async ({
		context,
		page,
	}) => {
		const account = await artist(true)
		await context.addCookies(account.session.cookies)
		await page.goto('/auth/profil/avis')
		await choose(page, 'Témoignage')
		await page.getByLabel('Ton message').fill(TESTIMONIAL)
		await page.getByRole('checkbox', { name: /signé « Léa, Annecy »/ }).check()
		await changeProfile(account.id, { city: { name: 'Nantes', inseeCode: '44109' } })
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('erreur-avis')).toHaveText(FEEDBACK_MESSAGES.signatureChanged)
		const consent = page.getByRole('checkbox', { name: /signé « Léa, Nantes »/ })
		await expect(consent).not.toBeChecked()
		await expect(page.getByLabel('Ton message')).toHaveValue(TESTIMONIAL)
		expect(await feedbackOf(account.id)).toEqual([])
		await shoot(page, 'signature-changee')
		await consent.check()
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('avis-envoye')).toHaveText('Merci !')
		expect(await feedbackOf(account.id)).toMatchObject([{ quotedAs: 'Léa, Nantes', consentAt: expect.any(String) }])
	})

	test('session perdue pendant qu’elle écrit : c’est dit, son texte reste, rien n’est enregistré', async ({
		context,
		page,
	}) => {
		const account = await artist(false)
		await context.addCookies(account.session.cookies)
		await page.goto('/auth/profil/avis')
		await choose(page, 'Idée')
		await page.getByLabel('Ton message').fill('Une idée écrite trop longtemps.')
		await context.clearCookies()
		await page.getByRole('button', { name: 'Envoyer' }).click()
		const refusal = page.getByTestId('erreur-avis')
		await expect(refusal).toContainText(FEEDBACK_MESSAGES.signedOut)
		await expect(page.getByLabel('Ton message')).toHaveValue('Une idée écrite trop longtemps.')
		expect(await feedbackOf(account.id)).toEqual([])
		await shoot(page, 'deconnectee')

		// The way back opens in another tab; signed in again there, her text goes from this one.
		const opened = context.waitForEvent('page')
		await refusal.getByRole('link', { name: 'Me reconnecter' }).click()
		const other = await opened
		await expect(other).toHaveURL(/\/auth\/signin\?callbackUrl=%2Fauth%2Fprofil%2Favis$/)
		await other.close()
		await context.addCookies(account.session.cookies)
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('avis-envoye')).toHaveText('Merci !')
		expect(await feedbackOf(account.id)).toMatchObject([{ message: 'Une idée écrite trop longtemps.' }])
	})

	test('les trois gestes refusent une requête sans session, d’un admin ou d’une autre origine', async ({
		baseURL,
		context,
		page,
		playwright,
	}) => {
		const account = await artist(true)
		const admin = await createAccount('admin')
		await context.addCookies(account.session.cookies)
		const payload = await testPayload()
		const { id } = await payload.create({
			collection: 'artist-feedback',
			data: {
				pro: Number(account.id),
				kind: 'testimonial',
				message: TESTIMONIAL,
				quotedAs: 'Léa, Annecy',
				consentAt: new Date().toISOString(),
			},
		})
		/** What each gesture leaves in the base: the invitation closed, the number of rows, the consent taken back. */
		const state = async () => ({
			closed: Boolean(
				(await payload.findByID({ collection: 'pros', id: account.id, depth: 0 })).feedbackInviteClosedAt
			),
			rows: (await feedbackOf(account.id)).length,
			withdrawn: Boolean((await payload.findByID({ collection: 'artist-feedback', id, depth: 0 })).withdrawnAt),
		})

		/** What the browser sends for a gesture, stopped on its way so that nothing is done yet. */
		const intercept = async (path: string, act: () => Promise<void>) => {
			await page.goto(path)
			await page.route(`**${path}`, route => (route.request().method() === 'POST' ? route.abort() : route.continue()))
			const upload = page.waitForRequest(r => r.method() === 'POST' && new URL(r.url()).pathname === path)
			await act()
			const sent = await upload
			const { origin: _origin, cookie: _cookie, ...headers } = await sent.allHeaders()
			await page.unroute(`**${path}`)
			return { path, headers, data: sent.postDataBuffer() ?? Buffer.alloc(0) }
		}
		const gestures = [
			await intercept('/auth/profil', () => page.getByRole('button', { name: 'Non merci' }).click()),
			await intercept('/auth/profil/avis', async () => {
				await choose(page, 'Idée')
				await page.getByLabel('Ton message').fill('Une idée rejouée par une autre.')
				await page.getByRole('button', { name: 'Envoyer' }).click()
			}),
			await intercept('/auth/profil/avis', () => page.getByRole('button', { name: 'Retirer mon accord' }).click()),
		]
		const replay = async (extra: Record<string, string>) => {
			const client = await playwright.request.newContext({ baseURL: baseURL ?? '' })
			try {
				for (const { path, headers, data } of gestures)
					await client.post(path, { headers: { ...headers, ...extra }, data, maxRedirects: 0 })
			} finally {
				await client.dispose()
			}
		}
		const [own, theirs] = [account.session.enTetes.Cookie as string, admin.session.enTetes.Cookie as string]
		const site = baseURL ?? ''
		const before = { closed: false, rows: 1, withdrawn: false }
		await replay({ origin: site })
		expect(await state(), 'sans session').toEqual(before)
		await replay({ origin: site, cookie: theirs })
		expect(await state(), 'session d’un admin').toEqual(before)
		await replay({ origin: 'https://evil.example', cookie: own })
		expect(await state(), 'autre origine').toEqual(before)
		// The proxy header makes Next itself take the origin for the site's: what refuses is then the application.
		await replay({ origin: 'https://evil.example', 'x-forwarded-host': 'evil.example', cookie: own })
		expect(await state(), 'autre origine, hôte annoncé').toEqual(before)
		// The control: the very same requests, from the site and with her session, do the three things.
		await replay({ origin: site, cookie: own })
		expect(await state()).toEqual({ closed: true, rows: 2, withdrawn: true })
	})

	test('sans session, la page mène à la connexion et y revient', async ({ page }) => {
		await page.goto('/auth/profil/avis')
		await expect(page).toHaveURL(/\/auth\/signin\?callbackUrl=%2Fauth%2Fprofil%2Favis$/)
	})
})
