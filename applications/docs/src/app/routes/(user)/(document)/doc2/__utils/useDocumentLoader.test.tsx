import { renderHook } from '@testing-library/react'

import type { LoaderDeps } from './loadDocument'
import { useDocumentLoader } from './useDocumentLoader'

vi.mock('./loadDocument', async () => ({
  ...(await vi.importActual('./loadDocument')),
  loadDocument: vi.fn(async () => {}),
}))

describe('useDocumentLoader', () => {
  // So the Loading Screen's first paint says what the run's first step will, and never goes back a stage
  test.each([
    { open: "a member's", deps: {}, step: 'invite' },
    { open: "a share link's", deps: { publicLink: {} }, step: 'node' },
    { open: "a member's, an invite still to check,", deps: { inviteJustAccepted: () => false }, step: 'invite' },
    {
      open: "a member's, after a public link accepted the invite and redirected here,",
      deps: { inviteJustAccepted: () => true },
      step: 'node',
    },
  ])('starts at $open first step, $step', ({ deps, step }) => {
    const { result } = renderHook(() => useDocumentLoader(deps as unknown as LoaderDeps))

    expect(result.current.status).toEqual({ name: 'loading', step })
  })

  test('reads whether an invite was just accepted once, at mount, leaving the marker to the run', () => {
    const inviteJustAccepted = vi.fn(() => true)
    const deps = { inviteJustAccepted } as unknown as LoaderDeps
    const { rerender } = renderHook(() => useDocumentLoader(deps))
    rerender()

    expect(inviteJustAccepted).toHaveBeenCalledTimes(1)
  })
})
