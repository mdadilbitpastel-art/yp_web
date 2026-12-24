import { beforeEach, expect, it, vi } from 'vitest'

const jar = new Map<string, string>()
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}))

import { POST } from './route'
import { GET } from '../get-user/route'

const store = (user: object) =>
  POST(new Request('http://localhost/api/auth/set-user-cookie', {
    method: 'POST',
    body: JSON.stringify({ user }),
  }))
const read = async () => (await (await GET()).json()).user

beforeEach(() => jar.clear())

it('carries the first and last name separately from sign-up to onboarding', async () => {
  await store({ id: '1', full_name: 'Mary Jane Smith', first_name: 'Mary Jane', last_name: 'Smith' })
  expect(await read()).toMatchObject({
    full_name: 'Mary Jane Smith', first_name: 'Mary Jane', last_name: 'Smith',
  })
})

it('returns null names when the account has none stored', async () => {
  await store({ id: '1', full_name: 'Ann Lee' })
  expect(await read()).toMatchObject({ full_name: 'Ann Lee', first_name: null, last_name: null })
})
