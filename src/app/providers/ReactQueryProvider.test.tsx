// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { InfiniteQueryObserver, MutationObserver, onlineManager, QueryObserver } from '@tanstack/react-query'
import { toast } from 'react-toastify'
import { NO_INTERNET_MESSAGE } from '@/lib/networkError'

vi.mock('react-toastify', () => ({ toast: { error: vi.fn() } }))
vi.mock('@/lib/sessionExpiry', () => ({ handleAccountInactive: vi.fn() }))

import { createQueryClient } from './ReactQueryProvider'

const setOnline = (value: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
  onlineManager.setOnline(value)
}
const OFFLINE = [NO_INTERNET_MESSAGE, { toastId: 'no-internet' }]
const calls = () => vi.mocked(toast.error).mock.calls
const tick = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => vi.mocked(toast.error).mockClear())
afterEach(() => {
  onlineManager.setOnline(true)
  vi.restoreAllMocks()
})

describe('React Query while offline', () => {
  it('a mutation fails at once: message, own onError, no optimistic change, no request', async () => {
    setOnline(false)
    const mutationFn = vi.fn(async () => 'saved')
    const onMutate = vi.fn()
    const onError = vi.fn()
    const mutation = new MutationObserver(createQueryClient(), { mutationFn, onMutate, onError })
    await expect(mutation.mutate(undefined)).rejects.toThrow(NO_INTERNET_MESSAGE)
    expect(calls()).toEqual([OFFLINE])
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onMutate).not.toHaveBeenCalled()
    // Not queued: nothing is sent behind the user's back after reconnecting.
    setOnline(true)
    await tick()
    expect(mutationFn).not.toHaveBeenCalled()
  })

  it('a mutation whose request drops mid-way shows the message', async () => {
    const mutation = new MutationObserver(createQueryClient(), {
      mutationFn: async () => { throw new TypeError('Failed to fetch') },
    })
    await expect(mutation.mutate()).rejects.toThrow()
    expect(calls()).toEqual([OFFLINE])
  })

  it('other mutation failures raise no offline message', async () => {
    const mutation = new MutationObserver(createQueryClient(), {
      mutationFn: async () => { throw new Error('Sold out') },
    })
    await expect(mutation.mutate()).rejects.toThrow('Sold out')
    expect(calls()).toEqual([])
  })

  it('opening content that is not loaded shows the message, then loads on reconnect', async () => {
    setOnline(false)
    const queryFn = vi.fn(async () => 'jobs')
    const client = createQueryClient()
    client.mount()
    const observer = new QueryObserver(client, { queryKey: ['jobs'], queryFn })
    const stop = observer.subscribe(() => {})
    await tick()
    expect(calls()).toEqual([OFFLINE])
    expect(queryFn).not.toHaveBeenCalled()
    setOnline(true)
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe('jobs'))
    stop()
    client.unmount()
  })

  it('a background refresh of content already on screen stays silent', async () => {
    setOnline(false)
    const client = createQueryClient()
    client.setQueryData(['jobs'], 'cached')
    const observer = new QueryObserver(client, { queryKey: ['jobs'], queryFn: async () => 'new', staleTime: 0 })
    const stop = observer.subscribe(() => {})
    void observer.refetch()
    await tick()
    expect(observer.getCurrentResult().fetchStatus).toBe('paused')
    expect(calls()).toEqual([])
    stop()
  })

  it('loading the next page shows the message', async () => {
    const client = createQueryClient()
    const observer = new InfiniteQueryObserver(client, {
      queryKey: ['feeds'],
      queryFn: async ({ pageParam }) => pageParam,
      initialPageParam: 1,
      getNextPageParam: (last: number) => last + 1,
    })
    const stop = observer.subscribe(() => {})
    await vi.waitFor(() => expect(observer.getCurrentResult().data?.pages).toEqual([1]))
    setOnline(false)
    void observer.fetchNextPage()
    await tick()
    expect(calls()).toEqual([OFFLINE])
    stop()
  })
})
