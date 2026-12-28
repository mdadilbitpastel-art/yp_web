'use client'

import { useCallback, useState } from 'react'
import { getDocLoadId } from '@/lib/documentLoad'

/**
 * Persists listing UI state (active tab, search text, applied filters, etc.)
 * to sessionStorage so back-navigation from a detail page restores the
 * listing in exactly the state the user left it.
 *
 * Pairs with `useListingPreserve` (which handles scroll) and TanStack Query
 * (which handles cached server data). When a listing remounts, its query
 * keys recompute from the restored state and TanStack Query short-circuits
 * with cached pages — no extra network round-trip.
 *
 *   const [state, setState] = useListingState('job-list', {
 *     activeTab: 'all',
 *     search: '',
 *     filters: { ... },
 *   })
 *
 * The first arg is a stable, app-unique key. Stored under
 * `yp:listing:<key>:state`.
 */
export function useListingState<T>(
  key: string,
  defaults: T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const storageKey = `yp:listing:${key}:state`

  // Only state saved during THIS page load is restored: Back from a detail page
  // (client-side navigation) restores the listing, a reload starts it from
  // `defaults`. Do not rely on "is React hydrating?" for this: when a page's
  // Suspense boundary gets an update before it has hydrated, React renders it
  // on the client instead, and the state from before the reload came back.
  // The first render after a page load always equals the server's (`defaults`),
  // so there is no hydration mismatch either.
  const [state, setStateInternal] = useState<T>(() =>
    readStored(storageKey, defaults),
  )

  const setState = useCallback(
    (next: T | ((prev: T) => T)) => {
      setStateInternal(prev => {
        const value =
          typeof next === 'function' ? (next as (p: T) => T)(prev) : next
        try {
          window.sessionStorage.setItem(
            storageKey,
            JSON.stringify({ docLoadId: getDocLoadId(), value }),
          )
        } catch {}
        return value
      })
    },
    [storageKey],
  )

  return [state, setState]
}

function readStored<T>(storageKey: string, defaults: T): T {
  if (typeof window === 'undefined') return defaults
  try {
    const raw = window.sessionStorage.getItem(storageKey)
    if (!raw) return defaults
    const saved = JSON.parse(raw)
    if (saved?.docLoadId !== getDocLoadId()) return defaults
    return mergeDefaults(defaults, saved.value)
  } catch {
    return defaults
  }
}

/**
 * Shallow-merge persisted state on top of defaults so newly-added state
 * fields stay defined when the persisted blob predates them.
 */
function mergeDefaults<T>(defaults: T, persisted: any): T {
  if (
    persisted &&
    typeof persisted === 'object' &&
    !Array.isArray(persisted) &&
    defaults &&
    typeof defaults === 'object' &&
    !Array.isArray(defaults)
  ) {
    return { ...(defaults as object), ...persisted } as T
  }
  return persisted as T
}

/**
 * Manually clear a listing's persisted state (e.g. on logout).
 */
export function clearListingState(key: string): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(`yp:listing:${key}:state`)
  } catch {}
}

/**
 * Clear every persisted listing-state entry. Call on logout and on
 * account deletion so the next session starts clean.
 *
 * Iterates sessionStorage keys with the `yp:listing:` prefix so future
 * listings are picked up automatically without updating this list.
 */
export function clearAllListingState(): void {
  if (typeof window === 'undefined') return
  try {
    const toRemove: string[] = []
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i)
      if (key && key.startsWith('yp:listing:')) toRemove.push(key)
    }
    toRemove.forEach(k => window.sessionStorage.removeItem(k))
  } catch {}
}
