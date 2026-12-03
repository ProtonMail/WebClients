import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'

import { DocumentTitleDropdown } from './DocumentTitleDropdown'

// The title menu's Download, and the telemetry its .odt item sends once the file is saved

const mockReportEditorTelemetry = vi.fn()
let mockIsPublicMode = false
vi.mock('~/utils/application-context', () => ({
  useApplication: () => ({
    isPublicMode: mockIsPublicMode,
    eventBus: { addEventCallback: () => () => {} },
    syncedEditorState: {},
    metrics: { reportEditorTelemetry: mockReportEditorTelemetry },
  }),
}))
vi.mock('~/utils/flags', () => ({
  useIsDownloadLogsAllowed: () => false,
  useIsSheetsEnabled: () => false,
  useIsODTEnabled: () => true,
  useIsDarkThemeEnabled: () => false,
}))
vi.mock('~/utils/debug-mode-context', () => ({
  useDebugMode: () => ({ isDebugMode: false, toggleDebugMode: vi.fn() }),
}))
vi.mock('../../../context', () => ({ useDocsContext: () => ({ privateContext: undefined, publicContext: undefined }) }))
vi.mock('../../../WordCount', () => ({ useWordCount: () => ({}) }))
vi.mock('@proton/components/hooks/useAuthentication', () => ({
  __esModule: true,
  default: () => ({ getLocalID: () => 0 }),
}))
vi.mock('@proton/components/hooks/useAppTitle', () => ({ __esModule: true, default: () => {} }))
vi.mock('@proton/app-context/useConfig', () => ({ __esModule: true, useConfig: () => ({ APP_VERSION: '1.0.0' }) }))
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn() }),
}))
vi.mock('@proton/docs-shared/Hooks/useOpenDocument', () => ({ useOpenDocument: () => vi.fn() }))
vi.mock('./ExportToPDFModal', () => ({ useExportToPDFModal: () => [null, vi.fn()] }))
vi.mock('../HistoryViewerModal/HistoryViewerModal', () => ({ useHistoryViewerModal: () => [null, vi.fn()] }))
vi.mock('./SheetImportModal', () => ({ useSheetImportModal: () => [null, vi.fn()] }))
vi.mock('@proton/drive/public/moveItemsModal', () => ({
  useMoveItemsModal: () => ({ moveItemsModal: null, showMoveItemsModal: vi.fn() }),
}))
vi.mock('./useDriveSharing', () => ({ useDriveSharing: () => ({ sharing: undefined, failed: false, retry: vi.fn() }) }))
vi.mock('./useSyncToEditor', () => ({ useSyncToEditor: () => {} }))

const mockExportAndDownload = vi.fn(async (..._args: unknown[]) => {})
const editorController = {
  exportAndDownload: (...args: unknown[]) => mockExportAndDownload(...args),
  setTableOfContentsVisible: async () => {},
} as unknown as EditorControllerInterface

afterEach(() => {
  mockIsPublicMode = false
  vi.clearAllMocks()
})

test('the .odt download reports odt.downloaded once saved', async () => {
  renderDropdown()

  // The export is still running: nothing is saved yet, so nothing is reported
  let save: () => void = () => {}
  mockExportAndDownload.mockImplementationOnce(() => new Promise<void>((resolve) => (save = resolve)))
  await download('download-odt')
  expect(mockExportAndDownload).toHaveBeenLastCalledWith('odt')
  expect(mockReportEditorTelemetry).not.toHaveBeenCalled()

  save()

  await waitFor(() =>
    expect(mockReportEditorTelemetry).toHaveBeenCalledExactlyOnceWith(TelemetryDocsEditorEvents.odt_downloaded),
  )
})

test("a public document's .odt download reports it too", async () => {
  mockIsPublicMode = true
  renderDropdown()

  await download('download-odt')

  await waitFor(() =>
    expect(mockReportEditorTelemetry).toHaveBeenCalledExactlyOnceWith(TelemetryDocsEditorEvents.odt_downloaded),
  )
})

async function download(testId: string) {
  await userEvent.click(screen.getByTestId('document-name-dropdown'))
  await userEvent.click(await screen.findByTestId('dropdown-download'))
  await userEvent.click(await screen.findByTestId(testId))
}

function renderDropdown() {
  const properties: Record<string, unknown> = {
    documentName: 'Plans',
    documentTrashState: undefined,
    editorReady: false,
    entitlements: { nodeMeta: {} },
    // Every role check says no: the menu offers no rename, move or trash
    userRole: new Proxy({}, { get: () => () => false }),
  }
  const documentState = {
    getProperty: (name: string) => properties[name],
    subscribeToProperty: () => () => {},
  } as unknown as DocumentState
  render(
    <DocumentTitleDropdown
      authenticatedController={undefined}
      renameController={undefined}
      editorController={editorController}
      documentState={documentState}
      documentType="doc"
    />,
  )
}
