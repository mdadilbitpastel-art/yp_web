// @vitest-environment jsdom
//
// YP-002-ONBOARDING Issue 5: Enter in the Skills / Location list search must add
// the typed value and must NOT move the onboarding form to its next step.
// `StepForm` mirrors the onboarding form's Enter wiring (onKeyDown and
// onSubmit) so the real interaction is exercised.
import React, { useState } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import MultiSelectDropdown, { Option } from './Multiselect'
import Autocomplete from './Autocomplete'
import { isInsideOpenList } from '@/lib/listSearchEnter'

afterEach(cleanup)

function StepForm({ onNext, children }: { onNext: () => void; children: React.ReactNode }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onNext()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        if (isInsideOpenList(e.target)) return
        e.preventDefault()
        onNext()
      }}
    >
      {children}
      <input placeholder="Other field" />
      <button type="submit">Save & Continue</button>
    </form>
  )
}

const SKILLS: Option[] = [
  { value: 'React', label: 'React' },
  { value: 'Python', label: 'Python' },
]

function Skills({ onNext, initial = [], max = 10 }: { onNext: () => void; initial?: string[]; max?: number }) {
  const [items, setItems] = useState<string[]>(initial)
  return (
    <StepForm onNext={onNext}>
      <MultiSelectDropdown
        options={SKILLS}
        selectedItems={items.map((v) => ({ value: v, label: v }))}
        onChange={(next) => setItems(next.map((i) => i.value))}
        maxSelections={max}
        placeholder="Enter top skills here"
        searchPlaceholder="Search top skills..."
        customAddon
      />
      <output data-testid="skills">{items.join('|')}</output>
    </StepForm>
  )
}

const LOCATIONS = [
  { id: 1, name: 'London' },
  { id: 2, name: 'Leeds' },
]

function Location({ onNext, initial = '' }: { onNext: () => void; initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <StepForm onNext={onNext}>
      <Autocomplete
        options={LOCATIONS}
        value={value}
        onChange={setValue}
        placeholder="Location*"
        dropdownSearchPlaceholder="Search Locations..."
        customAddon
        allowTyping={false}
      />
      <output data-testid="location">{value}</output>
    </StepForm>
  )
}

async function openSkills(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText('Enter top skills here'))
  return screen.getByPlaceholderText('Search top skills...')
}

describe('Skills list search — Enter', () => {
  it('adds a new custom skill and stays on the step', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} />)
    const search = await openSkills(user)
    await user.type(search, 'GraphQL{Enter}')
    expect(screen.getByTestId('skills').textContent).toBe('GraphQL')
    expect(onNext).not.toHaveBeenCalled()
    // list stays open with an empty search, ready for the next skill
    expect((screen.getByPlaceholderText('Search top skills...') as HTMLInputElement).value).toBe('')
  })

  it('adds an existing option by exact (case-insensitive) name', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} />)
    await user.type(await openSkills(user), 'react{Enter}')
    expect(screen.getByTestId('skills').textContent).toBe('React')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('several skills in a row, each with Enter', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} />)
    const search = await openSkills(user)
    await user.type(search, 'Go{Enter}Rust{Enter}Python{Enter}')
    expect(screen.getByTestId('skills').textContent).toBe('Go|Rust|Python')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('Enter on an already-selected skill never removes it', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} initial={['React']} />)
    await user.click(screen.getByTitle('React'))
    const search = screen.getByPlaceholderText('Search top skills...')
    await user.type(search, 'React{Enter}')
    expect(screen.getByTestId('skills').textContent).toBe('React')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('empty search + Enter does nothing (no step change)', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} />)
    await user.type(await openSkills(user), '{Enter}')
    expect(screen.getByTestId('skills').textContent).toBe('')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('respects the max selections', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} initial={['A', 'B']} max={2} />)
    await user.click(screen.getByTitle('A'))
    await user.type(screen.getByPlaceholderText('Search top skills...'), 'C{Enter}')
    expect(screen.getByTestId('skills').textContent).toBe('A|B')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('Enter in a normal field still moves to the next step', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Skills onNext={onNext} />)
    await user.type(screen.getByPlaceholderText('Other field'), 'x{Enter}')
    expect(onNext).toHaveBeenCalled()
  })
})

describe('Location list search — Enter', () => {
  async function openLocation(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByPlaceholderText('Location*'))
    return screen.getByPlaceholderText('Search Locations...')
  }

  it('adds a new custom location and stays on the step', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Location onNext={onNext} />)
    await user.type(await openLocation(user), 'Bristol{Enter}')
    expect(screen.getByTestId('location').textContent).toBe('Bristol')
    expect(onNext).not.toHaveBeenCalled()
    expect(screen.queryByPlaceholderText('Search Locations...')).toBeNull()
  })

  it('selects an existing location by exact name', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Location onNext={onNext} />)
    await user.type(await openLocation(user), 'leeds{Enter}')
    expect(screen.getByTestId('location').textContent).toBe('Leeds')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('changing an already-set location with Enter does not advance', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Location onNext={onNext} initial="London" />)
    await user.type(await openLocation(user), 'Manchester{Enter}')
    expect(screen.getByTestId('location').textContent).toBe('Manchester')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('too-short custom text + Enter: nothing added, no step change', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Location onNext={onNext} />)
    await user.type(await openLocation(user), 'X{Enter}')
    expect(screen.getByTestId('location').textContent).toBe('')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('Enter on the open main field picks the highlighted row, no step change', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Location onNext={onNext} />)
    const main = screen.getByPlaceholderText('Location*')
    await user.click(main)
    fireEvent.keyDown(main, { key: 'ArrowDown' })
    await user.type(main, '{Enter}')
    expect(screen.getByTestId('location').textContent).toBe('London')
    expect(onNext).not.toHaveBeenCalled()
  })

  it('Enter on the closed location field still advances (unchanged)', async () => {
    const user = userEvent.setup()
    const onNext = vi.fn()
    render(<Location onNext={onNext} initial="London" />)
    await user.type(screen.getByPlaceholderText('Other field'), '{Enter}')
    expect(onNext).toHaveBeenCalled()
  })
})
