import { describe, it, expect } from 'vitest'
import { SIGNUP_EMAIL_REGEX, isValidSignupEmail } from './signupEmail'

// The pattern used before Issue 5 (catastrophic backtracking). Only ever run
// on SHORT inputs here, where it is still fast.
const OLD_REGEX =
  /^[a-z0-9]+([._%+-]?[a-z0-9]+)*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/

const timeMs = (fn: () => void) => {
  const t = performance.now()
  fn()
  return performance.now() - t
}

describe('isValidSignupEmail', () => {
  it.each([
    'ann@example.com',
    'ann.lee@example.co.uk',
    'ann_lee+jobs@mail-server.io',
    'a1.b2-c3@x.org',
    'abc@sub-domain.example.travel',
  ])('accepts %s', (email) => {
    expect(isValidSignupEmail(email)).toBe(true)
  })

  it.each([
    '',
    'annexample.com',
    'ann@',
    'ann@example',
    'ann@example.c',
    '.ann@example.com',
    'ann.@example.com',
    'ann..lee@example.com',
    'ann@example.123',
    'ann lee@example.com',
  ])('rejects %j', (email) => {
    expect(isValidSignupEmail(email)).toBe(false)
  })

  // The bug: 30+ letters without "@" froze the tab; ~52 letters took minutes.
  it.each([30, 52, 200, 5000])(
    'rejects %i letters without "@" quickly (no freeze)',
    (n) => {
      const input = 'a'.repeat(n)
      let result = true
      const ms = timeMs(() => {
        result = isValidSignupEmail(input)
      })
      expect(result).toBe(false)
      expect(ms).toBeLessThan(50)
    },
  )

  it('stays fast on other long near-miss inputs', () => {
    const inputs = [
      'a'.repeat(5000) + '!',
      'a.'.repeat(2500),
      'a'.repeat(2500) + '@' + 'b'.repeat(2500),
      'a@' + 'b.'.repeat(2500),
      'a@' + 'b-'.repeat(2500) + '.c',
    ]
    for (const input of inputs) {
      expect(timeMs(() => isValidSignupEmail(input)), input.slice(0, 12)).toBeLessThan(50)
    }
  })

  it('accepts exactly the same emails as the old pattern (short inputs)', () => {
    // Deterministic pseudo-random strings over the characters that matter.
    const alphabet = 'ab1._%+-@'
    let seed = 12345
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed
    }
    for (let i = 0; i < 20000; i++) {
      const len = 1 + (rand() % 14)
      let s = ''
      for (let j = 0; j < len; j++) s += alphabet[rand() % alphabet.length]
      // Half the cases get a valid domain so the local part is really tested.
      if (i % 2) s += '@ex.com'
      expect(SIGNUP_EMAIL_REGEX.test(s), s).toBe(OLD_REGEX.test(s))
    }
  })
})
