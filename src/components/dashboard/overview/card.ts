/**
 * The look of a card of « Mon espace » (issue 1073): white on the very light page background, 22 px corners, the near-black
 * text of the art direction (`#1A1417`, 18:1 on white) and a secondary text at 7:1 at least (`#554950`: 8.6:1 on white, 7.7:1
 * on the page background). Whole class names, so that Tailwind finds them. The lipstick red is for the links that lead to
 * the edit mode: nothing on these cards is changed in place.
 */
export const CARD = 'reveal w-full min-w-0 rounded-[22px] border border-[#E6DCD5] bg-white p-5 text-[#1A1417] sm:p-6'
export const SECONDARY = 'text-[#554950]'
export const TITLE = 'font-display font-medium text-[#1A1417] text-xl'
export const EDIT_LINK =
	'inline-flex min-h-11 items-center rounded-full font-semibold text-[#B0294A] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#B0294A] focus-visible:outline-offset-2'

const PILL =
	'inline-flex min-h-12 items-center justify-center rounded-full border px-5 text-center font-semibold text-base focus-visible:outline-2 focus-visible:outline-offset-2'
/** The one filled button of the page: it leads to the edit mode. */
export const PRIMARY = `${PILL} border-[#B0294A] bg-[#B0294A] text-white focus-visible:outline-[#B0294A]`
export const SECOND = `${PILL} border-[#1A1417] bg-white text-[#1A1417] focus-visible:outline-[#1A1417]`
const SMALL =
	'inline-flex min-h-11 items-center justify-center rounded-full border px-4 font-medium text-sm focus-visible:outline-2 focus-visible:outline-[#1A1417] focus-visible:outline-offset-2'
/** A small action inside a card. */
export const ACTION = `${SMALL} border-[#C9B8AD] bg-white text-[#1A1417] hover:bg-[#FAF7F5]`
/** The small action that matters most of its line. */
export const MAIN_ACTION = `${SMALL} border-[#1A1417] bg-[#1A1417] text-white`
/** A quiet link or action: the black text, underlined. */
export const LINK =
	'inline-flex min-h-11 items-center font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#1A1417] focus-visible:outline-offset-2'
/** What opens a fold (`Fold`): a line with an arrow. */
export const SUMMARY =
	'inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-[#1A1417] focus-visible:outline-offset-2'
/** A line of « Mon compte » : the whole width answers. */
export const ROW =
	'flex min-h-12 w-full items-center gap-3 text-left font-medium focus-visible:outline-2 focus-visible:outline-[#1A1417] focus-visible:outline-offset-2 disabled:opacity-60'
