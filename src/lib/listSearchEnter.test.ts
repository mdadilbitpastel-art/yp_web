// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { LIST_OPEN_ATTR, findExactMatch, isInsideOpenList } from './listSearchEnter'

describe('isInsideOpenList', () => {
  it('true for an element inside an open list root', () => {
    const root = document.createElement('div')
    root.setAttribute(LIST_OPEN_ATTR, 'true')
    const input = document.createElement('input')
    root.appendChild(input)
    expect(isInsideOpenList(input)).toBe(true)
    expect(isInsideOpenList(root)).toBe(true)
  })
  it('false when the list root is closed or absent', () => {
    const root = document.createElement('div')
    const input = document.createElement('input')
    root.appendChild(input)
    expect(isInsideOpenList(input)).toBe(false)
    root.setAttribute(LIST_OPEN_ATTR, 'false')
    expect(isInsideOpenList(input)).toBe(false)
  })
  it('false for null / non-element targets', () => {
    expect(isInsideOpenList(null)).toBe(false)
    expect(isInsideOpenList(window)).toBe(false)
  })
})

describe('findExactMatch', () => {
  const items = [{ n: 'React' }, { n: 'Node.js' }]
  it('matches trimmed, case-insensitive', () => {
    expect(findExactMatch(items, '  react ', (i) => i.n)).toBe(items[0])
  })
  it('no partial matches, no empty matches', () => {
    expect(findExactMatch(items, 'Rea', (i) => i.n)).toBeUndefined()
    expect(findExactMatch(items, '   ', (i) => i.n)).toBeUndefined()
  })
})
