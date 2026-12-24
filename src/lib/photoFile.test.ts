// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadPhotoForCrop, PHOTO_TYPE_MESSAGE, PHOTO_UNREADABLE_MESSAGE } from './photoFile'

// jsdom never loads images, so decide here whether the file "opens".
let opens = true
class FakeImage {
  onload?: () => void
  onerror?: () => void
  set src(_: string) {
    queueMicrotask(() => (opens ? this.onload?.() : this.onerror?.()))
  }
}

beforeEach(() => {
  opens = true
  vi.stubGlobal('Image', FakeImage)
})
afterEach(() => vi.unstubAllGlobals())

it.each(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])('accepts %s', async (type) => {
  await expect(loadPhotoForCrop(new File(['x'], 'a', { type }))).resolves.toMatch(`data:${type}`)
})

it.each(['text/plain', 'application/pdf', 'image/svg+xml', ''])('rejects type "%s"', async (type) => {
  await expect(loadPhotoForCrop(new File(['x'], 'a', { type }))).rejects.toThrow(PHOTO_TYPE_MESSAGE)
})

it('rejects a file that only claims to be an image', async () => {
  opens = false
  const file = new File(['hello'], 'notes.jpg', { type: 'image/jpeg' })
  await expect(loadPhotoForCrop(file)).rejects.toThrow(PHOTO_UNREADABLE_MESSAGE)
})
