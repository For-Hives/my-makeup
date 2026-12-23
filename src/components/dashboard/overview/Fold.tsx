'use client'

import { type ReactNode, useState } from 'react'
import { IconPath } from '@/components/art/IconPath'
import { ICON_CHEVRON_DOWN, ICON_CHEVRON_RIGHT } from '@/components/art/icons'
import { SUMMARY } from './card'

/** The arrow of a line that opens a window: decoration, the line carries the name. */
export function RowChevron() {
	return <IconPath d={ICON_CHEVRON_RIGHT} className="ml-auto h-5 w-5 shrink-0" />
}

/**
 * A fold of « Mon espace »: a native `<details>`, with an arrow that turns, so that it does not read as a link.
 * `open` opens it and never closes it: the page is drawn again after each action, and the fold must not shut on the button
 * she has just pressed. Only she closes it.
 */
export function Fold({
	label,
	open = false,
	testId,
	children,
}: {
	label: string
	open?: boolean
	testId?: string
	children: ReactNode
}) {
	const [opened, setOpened] = useState(open)
	if (open && !opened) setOpened(true)
	return (
		<details open={opened} data-testid={testId} className="group">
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
