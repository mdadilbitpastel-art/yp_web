'use client'

import { useCallback } from 'react'

/** Height the empty state may use when there is room (previous fixed value). */
const MAX_VH = 0.6

/** Nearest ancestor that scrolls vertically (the listing's list box), if any. */
function findScrollParent(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement
  while (node && node !== document.body) {
    const oy = getComputedStyle(node).overflowY
    if (oy === 'auto' || oy === 'scroll') return node
    node = node.parentElement
  }
  return null
}

/**
 * Sizes a listing's empty-state block so an empty page never scrolls.
 *
 * The block used a fixed `min-height: 60vh`. On phones / tablets the sidebar,
 * tabs and search bar are stacked above the list, so 60vh pushed the page (and
 * the list box) past the bottom of the window. This starts from 60vh and
 * shrinks the block by exactly the overflow (page and list box), never below
 * its own content, so the icon + text stay centred in the space that is left
 * (on the smallest windows its 20px vertical padding is trimmed too).
 * Re-fits on window resize and whenever the page layout changes height
 * (e.g. the profile card loads above the list).
 *
 * Usage: `const fitRef = useFitEmptyState<HTMLDivElement>()` (callback ref) →
 * `<div ref={fitRef} style={{ display: 'flex', justifyContent: 'center', ... }}>`
 * (no min-height in the style — the hook owns it).
 */
export function useFitEmptyState<T extends HTMLElement>() {
  // Callback ref (React 19 runs the returned cleanup on detach): the empty
  // block mounts/unmounts long after the listing itself, as data changes.
  return useCallback((el: T | null) => {
    if (!el) return
    const scroller = findScrollParent(el)
    const doc = document.scrollingElement || document.documentElement

    const fit = () => {
      el.style.minHeight = '0px'
      const natural = el.offsetHeight
      let target = Math.max(natural, Math.floor(window.innerHeight * MAX_VH))
      // Two passes: the first removes the overflow, the second catches the
      // case where the list box stops being height-capped while shrinking.
      for (let i = 0; i < 2; i++) {
        el.style.minHeight = `${target}px`
        const over = Math.max(
          doc.scrollHeight - window.innerHeight,
          scroller ? scroller.scrollHeight - scroller.clientHeight : 0,
          0,
        )
        if (over === 0) break
        target = Math.max(natural, target - over)
      }
      el.style.minHeight = `${target}px`

      // Very small windows: even the bare content overflows — give up the
      // block's own vertical padding (20px top/bottom) before scrolling.
      el.style.paddingTop = ''
      el.style.paddingBottom = ''
      const left = Math.max(
        doc.scrollHeight - window.innerHeight,
        scroller ? scroller.scrollHeight - scroller.clientHeight : 0,
        0,
      )
      if (target === natural && left > 0) {
        const pad = parseFloat(getComputedStyle(el).paddingTop) || 0
        const trimmed = `${Math.max(0, pad - Math.ceil(left / 2))}px`
        el.style.paddingTop = trimmed
        el.style.paddingBottom = trimmed
        el.style.minHeight = '0px'
      }
    }

    let raf = 0
    const schedule = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(fit)
    }

    fit()
    window.addEventListener('resize', schedule)
    // Body height changes when content above the list loads; fit() itself
    // settles on a stable size, so this does not loop.
    const ro = new ResizeObserver(schedule)
    ro.observe(document.body)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', schedule)
      ro.disconnect()
    }
  }, [])
}
