import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect } from 'react'

import type { AuthenticatedDocControllerInterface } from '@proton/docs-core/AuthenticatedDocController/AuthenticatedDocControllerInterface'
import type { EditorInvoker } from '@proton/docs-core/Bridge/EditorInvoker'
import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import type { NativeVersionHistory } from '@proton/docs-core/VersionHistory/NativeVersionHistory'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'

import type { HistoryTimelineProps } from './HistoryTimeline'
import { useHistoryViewerModal } from './HistoryViewerModal'

// The version history's exports of a past version, and the telemetry the .odt one sends once the file is saved

const mockReportEditorTelemetry = vi.fn()
vi.mock('~/utils/application-context', () => ({
  useApplication: () => ({ metrics: { reportEditorTelemetry: mockReportEditorTelemetry } }),
}))
vi.mock('~/utils/flags', () => ({ useIsODTEnabled: () => true }))
vi.mock('~/utils/debug-mode-context', () => ({ useDebugMode: () => ({ isDebugMode: false }) }))
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn(), hideNotification: vi.fn() }),
}))
vi.mock('@proton/docs-shared/Hooks/useOpenDocument', () => ({ useOpenDocument: () => vi.fn() }))
const mockDownloadExport = vi.fn()
vi.mock('@proton/docs-core/UseCase/ExportAndDownload', () => ({
  downloadExport: (...args: unknown[]) => mockDownloadExport(...args),
}))
// The revision's view hands over its editor at once; the timeline is one button per revision
const mockExportData = vi.fn(async (format: string) => new Uint8Array([format.length]))
vi.mock('./SingleRevisionViewer', () => ({
  SingleRevisionViewer: ({ onEditorInvokerRef }: { onEditorInvokerRef: (invoker: EditorInvoker) => void }) => {
    useEffect(
      () => onEditorInvokerRef({ exportData: mockExportData } as unknown as EditorInvoker),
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

afterEach(() => {
  vi.clearAllMocks()
})

test("a past version's .odt export reports odt.version_downloaded once saved", async () => {
  renderHistory()
  await userEvent.click(await screen.findByRole('button', { name: 'Past version' }))

  // The export is still running: nothing is saved yet, so nothing is reported
  let exported: (data: Uint8Array<ArrayBuffer>) => void = () => {}
  mockExportData.mockImplementationOnce(() => new Promise((resolve) => (exported = resolve)))
  await waitFor(() => expect(screen.getByTestId('export-revision-odt')).toBeEnabled())
  await userEvent.click(screen.getByTestId('export-revision-odt'))
  expect(mockExportData).toHaveBeenLastCalledWith('odt')
  expect(mockReportEditorTelemetry).not.toHaveBeenCalled()

  exported(new Uint8Array())

  await waitFor(() =>
    expect(mockReportEditorTelemetry).toHaveBeenCalledExactlyOnceWith(TelemetryDocsEditorEvents.odt_version_downloaded),
  )
  expect(mockDownloadExport).toHaveBeenLastCalledWith(expect.any(Uint8Array), 'Plans', 'odt')
})

function renderHistory() {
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
        docController: {} as AuthenticatedDocControllerInterface,
        documentType: 'doc',
        documentState,
      })
    }, [showModal])
    return modal
  }
  render(<History />)
}
