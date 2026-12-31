import { describe, expect, test } from 'bun:test'
import { render } from 'react-email'
import Announcement from '../../src/emails/announcement'
import { MailButton, MailParagraph, MakeupMail } from '../../src/emails/components/MakeupMail'

describe('le gabarit des courriels aux maquilleuses', () => {
	test('dit partout qu’il est en français', async () => {
		const html = await render(<Announcement />)
		const languages = [...html.matchAll(/\slang="([^"]*)"/g)].map(([, language]) => language)
		expect(languages.length).toBeGreaterThan(1)
		expect(new Set(languages)).toEqual(new Set(['fr']))
	})

	test('garde ses textes, ses liens et la désinscription, en HTML et en texte', async () => {
		const unsubscribeUrl = 'https://my-makeup.fr/desinscription?jeton=fictif&source=essai'
		const mail = (
			<MakeupMail
				preview="Aperçu fictif"
				eyebrow="Un message"
				title={{ before: 'Un', emphasis: 'nouveau', after: 'site' }}
				signature={{ name: 'Zoé', role: 'Rôle fictif' }}
				unsubscribeUrl={unsubscribeUrl}
			>
				<MailParagraph>{'Bonjour <toi> & « vous ».'}</MailParagraph>
				<MailButton href="https://my-makeup.fr/auth/profil">Ouvrir mon espace</MailButton>
			</MakeupMail>
		)
		const html = await render(mail)
		expect(html).toContain('Bonjour &lt;toi&gt; &amp; « vous ».')
		expect(html).toContain(unsubscribeUrl.replaceAll('&', '&amp;'))

		const text = await render(mail, { plainText: true })
		expect(text).toContain('Un nouveau site')
		expect(text).toContain('Bonjour <toi> & « vous ».')
		expect(text).toContain('Ouvrir mon espace https://my-makeup.fr/auth/profil')
		expect(text).toContain(unsubscribeUrl)
		expect(text).not.toContain('Aperçu fictif')
	})
})
