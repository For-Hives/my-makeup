'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/**
 * Reads the page again when she comes back to this tab: what she completed in another one is then taken into account,
 * and what she typed here stays, because the fields are not mounted again. It draws nothing.
 */
export function RefreshOnReturn() {
	const { refresh } = useRouter()
	useEffect(() => {
		const onReturn = () => {
			if (document.visibilityState === 'visible') refresh()
		}
		document.addEventListener('visibilitychange', onReturn)
		return () => document.removeEventListener('visibilitychange', onReturn)
	}, [refresh])
	return null
}
