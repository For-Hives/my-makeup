import { type Browser, expect, type Page, test } from '@playwright/test'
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

const shoot = async (page: Page, name: string) => {
	// The header sticks to the top of the window: from the top of the page, a full capture shows it once, in its place.
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
	const file = `avis-${name}-${page.viewportSize()?.width}.png`
	await page.screenshot({ path: test.info().outputPath(file), fullPage: true })
	if (process.env.SCREENSHOT_DIR)
		await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/${file}`, fullPage: true })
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

const choose = (page: Page, title: string) => page.getByRole('radio', { name: new RegExp(`^${title}`) }).check()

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
		expect(await violationsSevere(page)).toEqual([])
		await shoot(page, 'espace')

		await invite.getByRole('link', { name: 'Donner mon avis' }).click()
		await expect(page).toHaveURL(/\/auth\/profil\/avis$/)
		await expect(page.getByRole('heading', { level: 1, name: 'Ton avis sur My Makeup' })).toBeVisible()
		await expect(page.getByRole('navigation', { name: 'Retour' }).getByRole('link')).toHaveAttribute(
			'href',
			'/auth/profil'
		)
		await expect(page.getByRole('radio', { checked: true })).toHaveCount(0)
		await expect(page.getByRole('checkbox')).toHaveCount(0)
		await shoot(page, 'page')

		await choose(page, 'Un témoignage')
		const consent = page.getByRole('checkbox', { name: /signé « Léa, Annecy »/ })
		await expect(consent).not.toBeChecked()
		await page.getByLabel('Ton message').fill(TESTIMONIAL)
		await consent.check()
		expect(await violationsSevere(page)).toEqual([])
		expect(await noSideScroll(page)).toBe(true)
		await shoot(page, 'temoignage')
		await page.getByRole('button', { name: 'Envoyer' }).click()

		await expect(page.getByTestId('avis-envoye')).toHaveText(
			'Merci pour ton témoignage ! Nous pourrons le citer, signé « Léa, Annecy ».'
		)
		// The page got shorter: the confirmation is under the sticky header of the site, never behind it.
		expect(await behindHeader(page, 'avis-envoye')).toBe(false)
		const testimonial = page.getByTestId('mon-temoignage')
		await expect(testimonial).toHaveCount(1)
		await expect(testimonial.getByTestId('accord')).toContainText('Tu nous autorises à le citer, signé « Léa, Annecy »')
		await shoot(page, 'envoye')
		const { docs } = await (await testPayload()).find({
			collection: 'artist-feedback',
			depth: 0,
			where: { pro: { equals: account.id } },
		})
		const id = docs[0]?.id as number
		await expect.poll(() => teamMails(id)).toEqual(['Nouvel avis d’une maquilleuse : un témoignage'])

		await testimonial.getByRole('button', { name: 'Retirer mon accord' }).click()
		await expect(testimonial.getByTestId('accord')).toContainText('Nous ne citerons plus ce témoignage.')
		await expect(testimonial.getByTestId('accord')).toBeFocused()
		// Nothing on the page still says that it may be quoted.
		await expect(page.getByTestId('avis-envoye')).toHaveCount(0)
		await expect(testimonial.getByRole('button')).toHaveCount(0)
		await shoot(page, 'retire')
		await expect
			.poll(() => teamMails(id))
			.toEqual(['Nouvel avis d’une maquilleuse : un témoignage', 'Accord retiré pour un témoignage'])
		await page.reload()
		await expect(testimonial.getByTestId('accord')).toContainText('Accord retiré le')
		// Read on the page loaded again: right after an action, Next takes the title of the document away and puts it back.
		await expect(page).toHaveTitle(/Ton avis sur My Makeup/)
		expect(await violationsSevere(page)).toEqual([])

		// The first message closed the invitation; the card of her account stays, and leads here.
		await page.goto('/auth/profil')
		await expect(page.getByTestId('avancement')).toBeVisible()
		await expect(invite).toHaveCount(0)
		await page.getByTestId('mes-avis').getByRole('link', { name: 'Ouvrir mes avis' }).click()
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
		await page.getByTestId('mes-avis').getByRole('link').click()
		// An empty send says what is missing, under each field.
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('erreur-kind')).toHaveText('Choisis ce que tu veux nous envoyer.')
		await expect(page.getByTestId('erreur-message')).toHaveText('Écris ton message : 10 caractères au moins.')
		await shoot(page, 'erreurs')

		await choose(page, 'Un témoignage')
		await expect(page.getByRole('checkbox')).toHaveCount(0)
		await expect(page.getByRole('link', { name: 'Compléter mon profil' })).toHaveAttribute(
			'href',
			/^\/auth\/apercu-profil\?mode=edition#bloc-/
		)
		await shoot(page, 'sans-signature')
		await page.getByLabel('Ton message').fill('Un témoignage pour l’équipe seulement.')
		await page.getByRole('button', { name: 'Envoyer' }).click()
		await expect(page.getByTestId('avis-envoye')).toHaveText('Merci pour ton témoignage ! Seule l’équipe le lira.')
		await expect(page.getByTestId('accord')).toHaveText('Seule l’équipe le lit.')
	})

	test('sans session, la page mène à la connexion et y revient', async ({ page }) => {
		await page.goto('/auth/profil/avis')
		await expect(page).toHaveURL(/\/auth\/signin\?callbackUrl=%2Fauth%2Fprofil%2Favis$/)
	})
})
