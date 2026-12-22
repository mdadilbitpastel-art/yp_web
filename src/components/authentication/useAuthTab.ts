'use client'
import { useCallback, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

export type AuthTab = 'login' | 'signup'

/**
 * Tab named by the /auth URL: `tab=login` opens Login, anything else (or
 * missing) keeps the Sign up default. The legacy `mode` param is still read.
 */
export function authTabFromParams(params: {
  get(name: string): string | null
}): AuthTab {
  return (params.get('tab') ?? params.get('mode')) === 'login'
    ? 'login'
    : 'signup'
}

/**
 * Active Login / Sign up tab, kept in step with the URL.
 *
 * Why: the header "Log in" link (ProfileDropDown + mobile drawer) does a
 * client-side `router.push('/auth?...&tab=login')`. When /auth is already
 * open the page is NOT remounted, so a tab read once into `useState` stayed
 * on Sign up while the address bar said `tab=login`. Here the tab follows
 * every change of the URL param, and the tab buttons write the param back
 * (`replace`, no extra history entry) so URL and screen never disagree — a
 * later header "Log in" click therefore always changes the URL and switches.
 */
export function useAuthTab(): [AuthTab, (tab: AuthTab) => void] {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const urlTab = authTabFromParams(searchParams)

  const [activeTab, setActiveTab] = useState<AuthTab>(urlTab)
  // React's "adjust state when a prop changes" pattern: re-sync during render
  // (no effect → no frame showing the wrong tab).
  const [syncedUrlTab, setSyncedUrlTab] = useState<AuthTab>(urlTab)
  if (syncedUrlTab !== urlTab) {
    setSyncedUrlTab(urlTab)
    setActiveTab(urlTab)
  }

  const selectTab = useCallback(
    (tab: AuthTab) => {
      // Switch immediately; the URL update below is async.
      setActiveTab(tab)
      if (authTabFromParams(searchParams) === tab) return
      // Keep every other param (callbackUrl, ...). `mode` is dropped because
      // `tab` now says the same thing.
      const params = new URLSearchParams(searchParams.toString())
      params.set('tab', tab)
      params.delete('mode')
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [searchParams, router, pathname],
  )

  return [activeTab, selectTab]
}
