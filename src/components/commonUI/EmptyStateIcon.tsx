'use client'

import type { IconType } from 'react-icons'
import { useTheme } from '@/context/ThemeContext'

/**
 * Gradient-circle icon used by list empty states (Notifications, Jobs,
 * Event bookings, Companies). Mirrors the mobile app's `EmptyState`
 * (YP-APP/components/EmptyState.tsx) 1:1 so both platforms look the same:
 * 112px circle, 135deg brand gradient, 48px Ionicons outline glyph,
 * 20px gap to the title below.
 */
export default function EmptyStateIcon({ icon: Icon }: { icon: IconType }) {
  const { resolvedTheme } = useTheme()
  const isLight = resolvedTheme === 'light'

  return (
    <div
      aria-hidden='true'
      style={{
        width: 112,
        height: 112,
        borderRadius: '50%',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 20,
        background: isLight
          ? 'linear-gradient(135deg, rgba(84, 51, 255, 0.08), rgba(32, 188, 255, 0.05))'
          : 'linear-gradient(135deg, rgba(84, 51, 255, 0.18), rgba(32, 188, 255, 0.10))',
      }}
    >
      <Icon size={48} color={isLight ? '#AAAAAA' : 'rgba(255, 255, 255, 0.55)'} />
    </div>
  )
}
