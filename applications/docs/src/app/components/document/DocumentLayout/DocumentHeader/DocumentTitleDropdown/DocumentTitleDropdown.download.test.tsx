import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentDownloaded } from '~/utils/docsTelemetry'

import { DocumentTitleDropdown } from './DocumentTitleDropdown'

// The title menu's Download, and the telemetry it sends once the file is saved: file.downloaded for every format, and
// odt.downloaded too for .odt

let mockEnvironment: string | undefined
let mockIsDevOrBlack = false
vi.mock('@proton/account/earlyAccess/versionCookie', () => ({
  get versionCookieAtLoad() {
    return mockEnvironment
  },
}))
vi.mock('@proton/shared/lib/env', () => ({ isDevOrBlack: () => mockIsDevOrBlack }))

const api = vi.fn() as unknown as Api
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }))
vi.mock('~/utils/docsTelemetry')

const mockReportEditorTelemetry = vi.fn()
let mockIsPublicMode = false
vi.mock('~/utils/application-context', () => ({
  useApplication: () => ({
    isPublicMode: mockIsPublicMode,
    eventBus: { addEventCallback: () => () => {} },
    syncedEditorState: {},
    metrics: { reportEditorTelemetry: mockReportEditorTelemetry },
    logger: { error: vi.fn() },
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
const mockOpenPdfModal = vi.fn()
vi.mock('./ExportToPDFModal', () => ({ useExportToPDFModal: () => [null, mockOpenPdfModal] }))
vi.mock('../HistoryViewerModal/HistoryViewerModal', () => ({ useHistoryViewerModal: () => [null, vi.fn()] }))
vi.mock('./SheetImportModal', () => ({ useSheetImportModal: () => [null, vi.fn()] }))
vi.mock('@proton/drive/public/moveItemsModal', () => ({
  useMoveItemsModal: () => ({ moveItemsModal: null, showMoveItemsModal: vi.fn() }),
}))
vi.mock('./useDriveSharing', () => ({ useDriveSharing: () => ({ sharing: undefined, failed: false, retry: vi.fn() }) }))
vi.mock('./useSyncToEditor', () => ({ useSyncToEditor: () => {} }))

const mockExportAndDownload = vi.fn(async (..._args: unknown[]) => {})
const mockPrintAsPDF = vi.fn(async () => {})
const editorController = {
  exportAndDownload: (...args: unknown[]) => mockExportAndDownload(...args),
  printAsPDF: () => mockPrintAsPDF(),
  setTableOfContentsVisible: async () => {},
} as unknown as EditorControllerInterface

afterEach(() => {
  mockIsPublicMode = false
  mockEnvironment = undefined
  mockIsDevOrBlack = false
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

test.each(['docx', 'odt', 'html', 'txt', 'md'] as const)(
  'the .%s download reports file.downloaded once saved',
  async (format) => {
    renderDropdown()

    let save: () => void = () => {}
    mockExportAndDownload.mockImplementationOnce(() => new Promise<void>((resolve) => (save = resolve)))
    await download(`download-${format}`)
    expect(mockExportAndDownload).toHaveBeenLastCalledWith(format)
    expect(reportDocumentDownloaded).not.toHaveBeenCalled()

    save()

    await waitFor(() => expect(reportDocumentDownloaded).toHaveBeenCalledExactlyOnceWith(api, format))
  },
)

test("a public document's download reports file.downloaded too", async () => {
  mockIsPublicMode = true
  renderDropdown()

  await download('download-docx')

  await waitFor(() => expect(reportDocumentDownloaded).toHaveBeenCalledExactlyOnceWith(api, 'docx'))
})

test('a failed download reports nothing', async () => {
  renderDropdown()
  mockExportAndDownload.mockRejectedValueOnce(new Error('export failed'))

  await download('download-odt')

  await waitFor(() => expect(mockExportAndDownload).toHaveBeenCalled())
  expect(reportDocumentDownloaded).not.toHaveBeenCalled()
  expect(mockReportEditorTelemetry).not.toHaveBeenCalled()
})

test('the PDF download reports file.downloaded as it prints', async () => {
  renderDropdown()

  await download('download-pdf')
  // The PDF modal explains how to save a PDF, and prints as it closes
  expect(mockPrintAsPDF).not.toHaveBeenCalled()
  expect(reportDocumentDownloaded).not.toHaveBeenCalled()

  mockOpenPdfModal.mock.lastCall?.[0].onClose()

  expect(mockPrintAsPDF).toHaveBeenCalledOnce()
  expect(reportDocumentDownloaded).toHaveBeenCalledExactlyOnceWith(api, 'pdf')
})

test.each(['alpha', 'dev', 'beta', 'live'])(
  'debug toggle visibility on %s survives reopening the menu',
  async (environment) => {
    mockEnvironment = environment === 'alpha' || environment === 'beta' ? environment : undefined
    mockIsDevOrBlack = environment === 'dev'
    renderDropdown()
    const alwaysVisible = environment === 'alpha' || environment === 'dev'
    for (let attempt = 0; attempt < 2; attempt++) {
      await userEvent.click(screen.getByTestId('document-name-dropdown'))
      await screen.findByTestId('dropdown-download')
      expect(!!screen.queryByText('Toggle debug mode')).toBe(alwaysVisible)
      await userEvent.keyboard('{Escape}')
    }
  },
)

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
