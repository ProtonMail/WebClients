import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { AuthenticatedDocControllerInterface } from '@proton/docs-core/AuthenticatedDocController/AuthenticatedDocControllerInterface'
import type { EditorControllerInterface } from '@proton/docs-core/EditorController/EditorController'
import type { DocumentState } from '@proton/docs-core/State/DocumentState'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentCreated } from '~/utils/docsTelemetry'

import { DocumentTitleDropdown } from './DocumentTitleDropdown'

// The title menu's New document and Make a copy, and the document.created they send once the document exists

const api = vi.fn() as unknown as Api
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }))
vi.mock('~/utils/docsTelemetry')

vi.mock('~/utils/application-context', () => ({
  useApplication: () => ({
    isPublicMode: false,
    eventBus: { addEventCallback: () => () => {} },
    syncedEditorState: {},
    logger: { error: vi.fn() },
  }),
}))
vi.mock('~/utils/flags', () => ({
  useIsDownloadLogsAllowed: () => false,
  useIsSheetsEnabled: () => false,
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
const mockOpenDocument = vi.fn()
vi.mock('@proton/docs-shared/Hooks/useOpenDocument', () => ({ useOpenDocument: () => mockOpenDocument }))
vi.mock('./ExportToPDFModal', () => ({ useExportToPDFModal: () => [null, vi.fn()] }))
vi.mock('../HistoryViewerModal/HistoryViewerModal', () => ({ useHistoryViewerModal: () => [null, vi.fn()] }))
vi.mock('./SheetImportModal', () => ({ useSheetImportModal: () => [null, vi.fn()] }))
vi.mock('@proton/drive/public/moveItemsModal', () => ({
  useMoveItemsModal: () => ({ moveItemsModal: null, showMoveItemsModal: vi.fn() }),
}))
vi.mock('./useDriveSharing', () => ({ useDriveSharing: () => ({ sharing: undefined, failed: false, retry: vi.fn() }) }))
vi.mock('./useSyncToEditor', () => ({ useSyncToEditor: () => {} }))

const editorController = {
  exportData: async () => new Uint8Array(),
  setTableOfContentsVisible: async () => {},
} as unknown as EditorControllerInterface

const mockCreateNewDocument = vi.fn(async (..._args: unknown[]) => ({}))
const mockDuplicateDocument = vi.fn(async (..._args: unknown[]) => ({ nodeMeta: {}, documentType: 'doc' }))
const authenticatedController = {
  createNewDocument: (...args: unknown[]) => mockCreateNewDocument(...args),
  duplicateDocument: (...args: unknown[]) => mockDuplicateDocument(...args),
} as unknown as AuthenticatedDocControllerInterface

afterEach(() => vi.clearAllMocks())

describe('New document', () => {
  it('reports a blank document once created', async () => {
    renderDropdown()

    await choose('dropdown-new-document')

    await waitFor(() => expect(mockOpenDocument).toHaveBeenCalled())
    expect(mockCreateNewDocument).toHaveBeenCalledWith('doc')
    expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'blank')
  })

  it('reports nothing when the creation fails', async () => {
    renderDropdown()
    mockCreateNewDocument.mockRejectedValueOnce(new Error('creation failed'))

    await choose('dropdown-new-document')

    await waitFor(() => expect(mockCreateNewDocument).toHaveBeenCalled())
    expect(reportDocumentCreated).not.toHaveBeenCalled()
  })
})

describe('Make a copy', () => {
  it("reports a document's copy once created", async () => {
    renderDropdown()

    await choose('dropdown-duplicate')

    await waitFor(() => expect(mockOpenDocument).toHaveBeenCalled())
    expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy')
  })

  it('reports nothing when the copy fails', async () => {
    renderDropdown()
    mockDuplicateDocument.mockRejectedValueOnce(new Error('copy failed'))

    await choose('dropdown-duplicate')

    await waitFor(() => expect(mockDuplicateDocument).toHaveBeenCalled())
    expect(reportDocumentCreated).not.toHaveBeenCalled()
  })
})

async function choose(testId: string) {
  await userEvent.click(screen.getByTestId('document-name-dropdown'))
  await userEvent.click(await screen.findByTestId(testId))
}

function renderDropdown() {
  const properties: Record<string, unknown> = {
    documentName: 'Plans',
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
      documentType="doc"
    />,
  )
}
