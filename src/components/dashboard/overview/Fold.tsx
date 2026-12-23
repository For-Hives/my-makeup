import type { ReactNode } from 'react'
import { IconPath } from '@/components/art/IconPath'
import { ICON_CHEVRON_DOWN, ICON_CHEVRON_RIGHT } from '@/components/art/icons'
import { SUMMARY } from './card'

/** The arrow of a line that opens a window: decoration, the line carries the name. */
export function RowChevron() {
	return <IconPath d={ICON_CHEVRON_RIGHT} className="ml-auto h-5 w-5 shrink-0" />
}

/** A fold of « Mon espace »: a native `<details>`, with an arrow that turns, so that it does not read as a link. */
export function Fold({
	label,
	open,
	testId,
	children,
}: {
	label: string
	open?: boolean
	testId?: string
	children: ReactNode
}) {
	return (
		<details open={open} data-testid={testId} className="group">
			<summary className={SUMMARY}>
				{label}
				<IconPath
					d={ICON_CHEVRON_DOWN}
					className="h-5 w-5 shrink-0 transition-transform duration-200 group-open:rotate-180"
				/>
			</summary>
			{children}
		</details>
	)
}
