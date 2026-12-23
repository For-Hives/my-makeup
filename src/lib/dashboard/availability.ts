/**
 * The availability of a makeup artist, as she sets it in her space (ticket 124; plan 02 E19-E29):
 * one boolean. A profile with no value stored (an imported one) counts as available, as on the old
 * site and as the public list does (`src/lib/profile/visibility.ts`).
 *
 * The server reads the strict schema: a key that is not `disponible`, or a value that is not a
 * boolean (a string « false » included), refuses the whole request.
 */

import { z } from 'zod'

export interface AvailabilityValues extends Record<string, unknown> {
	disponible: boolean
}

export const availabilitySchema = z.strictObject({ disponible: z.boolean() })

/** What is stored, read as the site reads it: only an explicit `false` is unavailable. */
export const isAvailable = (stocke: boolean | null | undefined): boolean => stocke !== false

/**
 * Said under the switch while she is unavailable: what it costs her. True of every page that has the switch, an empty one
 * included: the search leaves her out (`isList`) and her page takes no quote request (`quoteFormShown`).
 */
export const PAUSED_TEXT = 'Tu n’es ni dans la recherche ni ouverte aux devis.'
