import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'

import type { AuthenticatedDocControllerInterface } from '@proton/docs-core/AuthenticatedDocController/AuthenticatedDocControllerInterface'
import type { EditorInvoker } from '@proton/docs-core/Bridge/EditorInvoker'
import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import type { NativeVersionHistory } from '@proton/docs-core/VersionHistory/NativeVersionHistory'
import type { DocumentType } from '@proton/docs-shared/BasicTypes'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentCreated } from '~/utils/docsTelemetry'

import type { HistoryTimelineProps } from './HistoryTimeline'
import { useHistoryViewerModal } from './HistoryViewerModal'

// The version history's Make a copy of a past version, and the document.created it sends

const api = vi.fn() as unknown as Api
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }))
vi.mock('~/utils/docsTelemetry')
vi.mock('~/utils/application-context', () => ({ useApplication: () => ({}) }))
vi.mock('~/utils/flags', () => ({ useIsODTEnabled: () => false }))
vi.mock('~/utils/debug-mode-context', () => ({ useDebugMode: () => ({ isDebugMode: false }) }))
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn(), hideNotification: vi.fn() }),
}))
vi.mock('@proton/docs-shared/Hooks/useOpenDocument', () => ({ useOpenDocument: () => vi.fn() }))
// The revision's view hands over its editor at once; the timeline is one button per revision
vi.mock('./SingleRevisionViewer', () => ({
  SingleRevisionViewer: ({ onEditorInvokerRef }: { onEditorInvokerRef: (invoker: EditorInvoker) => void }) => {
    useEffect(
      () => onEditorInvokerRef({ getDocumentState: async () => new Uint8Array([1]) } as unknown as EditorInvoker),
      [onEditorInvokerRef],
    )
    return null
  },
}))
vi.mock('./HistoryTimeline', () => ({
  HistoryTimeline: ({ onSelectedBatchIndexChange }: HistoryTimelineProps) => (
    <button onClick={() => onSelectedBatchIndexChange(0)}>Past version</button>
  ),
}))

const mockRestoreRevisionAsCopy = vi.fn()

afterEach(() => {
  vi.clearAllMocks()
})

test("a text document's past version copied reports a copy once made", async () => {
  renderHistory('doc')

  await makeACopy()

  await waitFor(() => expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy'))
})

test('a failed copy reports nothing', async () => {
  renderHistory('doc')
  mockRestoreRevisionAsCopy.mockRejectedValue(new Error('copy failed'))

  await makeACopy()

  await waitFor(() => expect(mockRestoreRevisionAsCopy).toHaveBeenCalled())
  expect(reportDocumentCreated).not.toHaveBeenCalled()
})

async function makeACopy() {
  await userEvent.click(await screen.findByRole('button', { name: 'Past version' }))
  await userEvent.click(await screen.findByTestId('restore-revision-by-copy'))
}

function renderHistory(documentType: DocumentType) {
  mockRestoreRevisionAsCopy.mockResolvedValue({ nodeMeta: {}, documentType })
  // Two revisions: the past one, then the current version
  const versionHistory = {
    batchThreshold: 10,
    batches: [[], []],
    isCurrentBatchIndex: (index: number) => index === 1,
    getMergedUpdateForBatchIndex: () => new Uint8Array(),
    getFormattedDateAndTimeForBatch: () => 'Yesterday',
    getShortFormattedDateAndTimeForBatch: () => 'Yesterday',
    getFormattedBatchGroups: () => [],
  } as unknown as NativeVersionHistory
  const documentState = { getProperty: () => 'Plans' } as unknown as DocumentState

  function History() {
    const [modal, showModal] = useHistoryViewerModal()
    useEffect(() => {
      showModal({
        versionHistory,
        editorController: {} as EditorControllerInterface,
        docController: {
          restoreRevisionAsCopy: mockRestoreRevisionAsCopy,
        } as unknown as AuthenticatedDocControllerInterface,
        documentType,
        documentState,
      })
    }, [showModal])
    return modal
  }
  render(<History />)
}
