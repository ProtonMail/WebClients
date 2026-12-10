import { act, render, waitFor } from '@testing-library/react'

import type { DocumentAction } from '@proton/docs-shared/DocumentAction'
import { Result } from '@proton/docs-shared/Result'
import { getAppHref } from '@proton/shared/lib/apps/helper'
import { APPS } from '@proton/shared/lib/constants'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentCreated } from '~/utils/docsTelemetry'

import { PublicDocumentCopier } from './PublicDocumentCopier'

// Create a copy of a public link: the copy this window makes in the visitor's Drive, as Docs telemetry sees it

const api = vi.fn() as unknown as Api
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }))
vi.mock('~/utils/docsTelemetry')

const mockExecutePublic = vi.fn()
vi.mock('~/utils/application-context', () => ({
  useApplication: () => ({
    duplicateDocumentUseCase: { executePublic: mockExecutePublic },
    eventBus: { publish: vi.fn() },
  }),
}))
vi.mock('@proton/docs-shared/Hooks/useOpenDocument', () => ({ useDocumentWindowAction: () => vi.fn() }))

beforeEach(() => {
  // The public link's tab, which opened this one
  vi.spyOn(window, 'opener', 'get').mockReturnValue({ postMessage: vi.fn() })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

test("a public text document's copy reports a copy once made", async () => {
  mockExecutePublic.mockResolvedValue(Result.ok({ volumeId: 'VOLUME', linkId: 'COPY' }))
  renderCopier({ type: 'doc', mode: 'copy-public' })

  receiveDocumentToCopy()

  await waitFor(() => expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy'))
  expect(mockExecutePublic).toHaveBeenCalledWith('Plans', expect.any(Uint8Array), 'doc')
})

test('a failed copy reports nothing', async () => {
  mockExecutePublic.mockResolvedValue(Result.fail('copy failed'))
  renderCopier({ type: 'doc', mode: 'copy-public' })

  receiveDocumentToCopy()

  await waitFor(() => expect(mockExecutePublic).toHaveBeenCalled())
  expect(reportDocumentCreated).not.toHaveBeenCalled()
})

function renderCopier(openAction: DocumentAction) {
  render(<PublicDocumentCopier openAction={openAction} />)
}

function receiveDocumentToCopy() {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        origin: new URL(getAppHref('/', APPS.PROTONDOCS)).origin,
        data: { type: 'data-for-copying', doc: { name: 'Plans', yjsData: new Uint8Array([1]) } },
      }),
    )
  })
}
