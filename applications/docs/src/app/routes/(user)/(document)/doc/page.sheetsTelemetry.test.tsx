import { render, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useEffect } from 'react'

import type { FileToDocConversionResult } from '@proton/docs-core/Types/FileToDocConversionResult'
import type { DocumentAction } from '@proton/docs-shared/DocumentAction'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportSpreadsheetCreated } from '~/utils/sheetsTelemetry'

import UserDocumentPage from './page'

// A new spreadsheet the page creates, and one it converts from a file opened from Drive, as Sheets telemetry sees them

const api = vi.fn() as unknown as Api
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }))
vi.mock('~/utils/sheetsTelemetry')

const mockCreateDocumentNode = vi.fn(async (..._args: unknown[]) => ({ volumeId: 'VOLUME', linkId: 'NEW' }))
vi.mock('@proton/docs-core/Crypto/useCreateDocumentNode', () => ({
  useCreateDocumentNode: () => mockCreateDocumentNode,
}))
vi.mock('@proton/docs-core/DriveSDK/getMyFilesNodeMeta', () => ({
  getMyFilesNodeMeta: async () => ({ volumeId: 'VOLUME', linkId: 'ROOT' }),
}))
vi.mock('@proton/docs-core/DriveSDK/getNodeContents', () => ({ getNodeContents: vi.fn() }))

let mockOpenAction: DocumentAction | null = null
// As the real URL bar, the page's next address opens the document it created or converted
const mockUrlBar = {
  searchParams: new URLSearchParams(),
  updateParameters: ({ newVolumeId, newLinkId }: { newVolumeId: string; newLinkId: string }) => {
    mockOpenAction = { type: mockOpenAction?.type ?? 'doc', mode: 'open', volumeId: newVolumeId, linkId: newLinkId }
  },
  navigateToAction: () => {},
}
vi.mock('~/utils/docs-url-bar', () => ({ useDocsUrlBar: () => ({ ...mockUrlBar, openAction: mockOpenAction }) }))
vi.mock('~/utils/application-context', () => ({ useApplication: () => ({ logger: { info: vi.fn() } }) }))
vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{}] }))
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }))
vi.mock('react-router-dom-v5-compat', () => ({ useLocation: () => ({ search: '' }) }))
vi.mock('../../__utils/notifications-context', () => ({ useDocsNotifications: () => ({ isReady: false }) }))
vi.mock('./__components/EmailOptInModal/EmailOptInModal', () => ({ useEmailOptInModal: () => [null, vi.fn()] }))
vi.mock('./__components/PrivateHookChangesToEvents', () => ({ PrivateHookChangesToEvents: () => null }))
vi.mock('./__components/PublicDocumentCopier', () => ({ PublicDocumentCopier: () => null }))
vi.mock('~/components/document/DocumentViewer/DocumentViewer', () => ({ DocumentViewer: () => null }))
vi.mock('~/components/document/DocumentLayout/DocumentLayout', () => ({
  DocumentLayout: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('~/components/document/WordCount', () => ({
  WordCountProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('~/components/document/context', () => ({
  DocsProvider: ({ children }: { children: ReactNode }) => children,
}))

// The converter's work is docs-core's; here it succeeds at once with a spreadsheet's shell
vi.mock('./__components/DocumentConverter', () => ({
  DocumentConverter: ({ onSuccess }: { onSuccess: (result: FileToDocConversionResult) => void }) => {
    useEffect(() => {
      onSuccess({
        newShell: { volumeId: 'VOLUME', linkId: 'NEW' },
        dataToConvert: { data: new Uint8Array(), type: { docType: 'sheet', dataType: 'xlsx' } },
      } as unknown as FileToDocConversionResult)
    }, [onSuccess])
    return null
  },
}))

afterEach(() => {
  mockOpenAction = null
  vi.clearAllMocks()
})

describe('a new document', () => {
  it('reports a blank spreadsheet once created', async () => {
    mockOpenAction = { type: 'sheet', mode: 'new' }

    render(<UserDocumentPage />)

    await waitFor(() => expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'blank'))
    expect(mockCreateDocumentNode).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'sheet')
  })

  it("reports Drive's New spreadsheet, created in its folder", async () => {
    mockOpenAction = { type: 'spreadsheet', mode: 'create', volumeId: 'VOLUME', parentLinkId: 'FOLDER' }

    render(<UserDocumentPage />)

    await waitFor(() => expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'blank'))
  })

  it('reports nothing while the spreadsheet is being created', async () => {
    mockOpenAction = { type: 'sheet', mode: 'new' }
    mockCreateDocumentNode.mockImplementationOnce(() => new Promise(() => {}))

    render(<UserDocumentPage />)
    await waitFor(() => expect(mockCreateDocumentNode).toHaveBeenCalled())

    expect(reportSpreadsheetCreated).not.toHaveBeenCalled()
  })
})

describe('a file opened from Drive', () => {
  it('reports an imported spreadsheet once converted', async () => {
    mockOpenAction = { type: 'sheet', mode: 'convert', volumeId: 'VOLUME', linkId: 'FILE' }

    render(<UserDocumentPage />)

    await waitFor(() => expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'import'))
  })
})
