import { act, render, waitFor } from '@testing-library/react'

import type { AuthenticatedDocControllerInterface } from '@proton/docs-core/AuthenticatedDocController/AuthenticatedDocControllerInterface'
import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import type { FileMenuAction } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportSpreadsheetCreated, reportSpreadsheetDownloaded } from '~/utils/sheetsTelemetry'

import { DocumentTitleDropdown } from './DocumentTitleDropdown'

// The File menu's Download, New spreadsheet and Make a copy, and the Sheets telemetry they send

const api = vi.fn() as unknown as Api
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }))
vi.mock('~/utils/sheetsTelemetry')

let fileMenuCallback: ((action: FileMenuAction) => Promise<void>) | undefined
vi.mock('~/utils/application-context', () => ({
  useApplication: () => ({
    isPublicMode: false,
    eventBus: {
      addEventCallback: (callback: (action: FileMenuAction) => Promise<void>) => {
        fileMenuCallback = callback
        return () => {}
      },
    },
    syncedEditorState: {},
    logger: { error: vi.fn() },
  }),
}))
vi.mock('~/utils/flags', () => ({
  useIsDownloadLogsAllowed: () => false,
  useIsSheetsEnabled: () => true,
  useIsODTEnabled: () => false,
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
  exportData: async () => new Uint8Array(),
  setTableOfContentsVisible: async () => {},
} as unknown as EditorControllerInterface

const mockCreateNewDocument = vi.fn(async (..._args: unknown[]) => ({}))
const mockDuplicateDocument = vi.fn(async (..._args: unknown[]) => ({ nodeMeta: {}, documentType: 'sheet' }))
const authenticatedController = {
  createNewDocument: (...args: unknown[]) => mockCreateNewDocument(...args),
  duplicateDocument: (...args: unknown[]) => mockDuplicateDocument(...args),
} as unknown as AuthenticatedDocControllerInterface

afterEach(() => {
  fileMenuCallback = undefined
  vi.clearAllMocks()
})

describe('Download', () => {
  it('reports the format once the file is saved', async () => {
    renderDropdown()
    let save: () => void = () => {}
    mockExportAndDownload.mockImplementationOnce(() => new Promise<void>((resolve) => (save = resolve)))

    await chooseFromFileMenu({ type: 'download', format: 'ods' })
    expect(mockExportAndDownload).toHaveBeenLastCalledWith('ods')
    expect(reportSpreadsheetDownloaded).not.toHaveBeenCalled()

    save()

    await waitFor(() => expect(reportSpreadsheetDownloaded).toHaveBeenCalledExactlyOnceWith(api, 'ods'))
  })

  it('reports nothing when the download fails', async () => {
    renderDropdown()
    mockExportAndDownload.mockRejectedValueOnce(new Error('export failed'))

    await chooseFromFileMenu({ type: 'download', format: 'xlsx' })

    expect(mockExportAndDownload).toHaveBeenCalled()
    expect(reportSpreadsheetDownloaded).not.toHaveBeenCalled()
  })
})

describe('New spreadsheet', () => {
  it('reports a blank spreadsheet once created', async () => {
    renderDropdown()

    await chooseFromFileMenu({ type: 'new-spreadsheet' })

    expect(mockCreateNewDocument).toHaveBeenCalledWith('sheet')
    expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'blank')
  })

  it('reports nothing when the creation fails', async () => {
    renderDropdown()
    mockCreateNewDocument.mockRejectedValueOnce(new Error('creation failed'))

    await chooseFromFileMenu({ type: 'new-spreadsheet' })

    expect(reportSpreadsheetCreated).not.toHaveBeenCalled()
  })
})

describe('Make a copy', () => {
  it("reports a spreadsheet's copy", async () => {
    renderDropdown()

    await chooseFromFileMenu({ type: 'make-a-copy' })

    expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy')
  })
})

async function chooseFromFileMenu(action: FileMenuAction) {
  await act(async () => {
    await fileMenuCallback?.(action)
  })
}

function renderDropdown() {
  const properties: Record<string, unknown> = {
    documentName: 'Budget',
    documentTrashState: undefined,
    editorReady: false,
    entitlements: { nodeMeta: {} },
    userRole: new Proxy({}, { get: () => () => false }),
  }
  const documentState = {
    getProperty: (name: string) => properties[name],
    subscribeToProperty: () => () => {},
  } as unknown as DocumentState
  render(
    <DocumentTitleDropdown
      authenticatedController={authenticatedController}
      renameController={undefined}
      editorController={editorController}
      documentState={documentState}
      documentType="sheet"
    />,
  )
}
