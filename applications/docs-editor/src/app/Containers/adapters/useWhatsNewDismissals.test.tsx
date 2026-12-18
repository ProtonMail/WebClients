import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import { act, renderHook, waitFor } from '@testing-library/react'

import { reportErrorToSentry } from '../../Utils/errorMessage'
import { useWhatsNewDismissals } from './useWhatsNewDismissals'

vi.mock('../../Utils/errorMessage', () => ({ reportErrorToSentry: vi.fn() }))

function renderDismissals(getWhatsNewDismissed: EditorRequiresClientMethods['getWhatsNewDismissed']) {
  const dismissWhatsNew = vi.fn(async () => {})
  const clientInvoker = { getWhatsNewDismissed, dismissWhatsNew } as unknown as EditorRequiresClientMethods
  const { result } = renderHook(() => useWhatsNewDismissals(clientInvoker, 'sheets'))
  return { result, dismissWhatsNew }
}

it("is null until the client answers, then the client's dismissals for that editor", async () => {
  let answer: (dismissed: string[]) => void = () => {}
  const getWhatsNewDismissed = vi.fn(() => new Promise<string[]>((resolve) => (answer = resolve)))
  const { result } = renderDismissals(getWhatsNewDismissed)

  expect(result.current.whatsNewDismissed).toBeNull()
  expect(getWhatsNewDismissed).toHaveBeenCalledWith('sheets')

  await act(async () => answer(['tables']))

  expect(result.current.whatsNewDismissed).toEqual(['tables'])
})

it('adds a dismissal at once, and sends it to the client', async () => {
  const { result, dismissWhatsNew } = renderDismissals(async () => ['tables'])
  await waitFor(() => expect(result.current.whatsNewDismissed).toEqual(['tables']))

  act(() => result.current.dismissWhatsNew(['dark-mode']))

  expect(result.current.whatsNewDismissed).toEqual(['tables', 'dark-mode'])
  expect(dismissWhatsNew).toHaveBeenCalledWith('sheets', ['dark-mode'])
})

it("reports a client that can't answer, leaving What's new to the editor's own storage", async () => {
  const error = new Error('No answer')
  const { result } = renderDismissals(async () => Promise.reject(error))

  await waitFor(() => expect(result.current.whatsNewDismissed).toEqual([]))
  expect(reportErrorToSentry).toHaveBeenCalledWith(error)
})
