import { renderHook } from '@testing-library/react'
import { useFlag } from '@proton/unleash/useFlag'
import { useBulkMoveEnabled, useBulkTrashEnabled } from './flags'

describe('useBulkTrashEnabled', () => {
  test.each([
    [{ DocsHomepageBulkTrash: true }, true],
    [{ DocsHomepageBulkTrash: false }, false],
  ])('%j -> %s', (flags: Record<string, boolean>, expected) => {
    vi.mocked(useFlag).mockImplementation((name) => flags[name])

    const { result } = renderHook(() => useBulkTrashEnabled())

    expect(result.current).toBe(expected)
  })
})

describe('useBulkMoveEnabled', () => {
  const withFlags = (bulkMove: boolean, bulkTrash: boolean) => ({
    DocsHomepageBulkMove: bulkMove,
    DocsHomepageBulkTrash: bulkTrash,
  })

  test.each([
    [withFlags(true, true), true],
    [withFlags(true, false), false],
    [withFlags(false, true), false],
    [withFlags(false, false), false],
  ])('%j -> %s', (flags: Record<string, boolean>, expected) => {
    vi.mocked(useFlag).mockImplementation((name) => flags[name])

    const { result } = renderHook(() => useBulkMoveEnabled())

    expect(result.current).toBe(expected)
  })
})
