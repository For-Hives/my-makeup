import { displayedCity, formatZone, zoneCountries } from '../format-zone'
import { text } from '../profile/display-name'

/**
 * The signature of a testimonial: « Léa, Annecy », her first name and where she works, read from her own profile and
 * nothing else. Computed on the server, for the box she ticks and for the consent it stores. Pure.
 */

/** What the signature is read from: her own profile. */
export interface SignatureSource {
	readonly firstName?: string | null
	readonly city?: { readonly name?: string | null } | null
	readonly zoneKind?: string | null
	readonly countries?: readonly string[] | null
	readonly town?: string | null
}

/**
 * The place of her signature: her commune, or her town when she works in one country abroad, or else the names of her
 * countries (« France et Suisse »: a zone of several countries holds no town). '' when there is none.
 */
function signaturePlace(profile: SignatureSource): string {
	const city = profile.city?.name
	const abroad = zoneCountries({ zoneKind: profile.zoneKind, countries: profile.countries, city })
	if (abroad.length === 0) return displayedCity(city)
	const town = abroad.length === 1 ? displayedCity(profile.town) : ''
	return town || formatZone({ zoneKind: 'countries', countries: profile.countries })
}

export type Signature =
	| { readonly complete: true; readonly quotedAs: string }
	/** The block of her page to fill in first. */
	| { readonly complete: false; readonly missing: 'identity' | 'place' }

/** « Léa, Annecy »: her first name and her place, nothing else. Without one of the two, a testimonial cannot be quoted. */
export function signatureOf(profile: SignatureSource | null): Signature {
	const firstName = text(profile?.firstName).replace(/\s+/g, ' ')
	if (profile === null || firstName === '') return { complete: false, missing: 'identity' }
	const place = signaturePlace(profile)
	return place === '' ? { complete: false, missing: 'place' } : { complete: true, quotedAs: `${firstName}, ${place}` }
}
