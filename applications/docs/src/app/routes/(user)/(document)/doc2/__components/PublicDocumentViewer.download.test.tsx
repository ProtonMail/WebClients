import type * as Metrics from '@proton/shared/lib/helpers/metrics'
import { act, render, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { CompatRouter } from 'react-router-dom-v5-compat'

import { ConfigContext } from '@proton/app-context/configContext'
import type { ProtonDrivePublicLinkClient } from '@proton/drive/sdk'
import { TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { SHARE_URL_PERMISSIONS } from '@proton/shared/lib/drive/permissions'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import type { UserModel } from '@proton/shared/lib/interfaces/User'
import { setLocation } from '@proton/vitest-config/setLocation'

import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import { DebugModeProvider } from '~/utils/debug-mode-context'

import type { LoaderDeps, LoaderStatus } from '../__utils/loadDocument'
import type { PublicLinkHandoff } from '../__utils/publicLink'
import { PublicDocumentViewer } from './PublicDocumentViewer'
import { type DocsSession, DocsSessionProvider } from '~/session/docsSession'
import { createTestDocsSession } from '~/session/testing'

// The viewer's Download, from the title menu or the editor's, and the telemetry it sends once the file is saved

let mockLoaderDeps: LoaderDeps | undefined
vi.mock('../__utils/useDocumentLoader', () => ({
  useDocumentLoader: (deps: LoaderDeps) => {
    mockLoaderDeps = deps
    return { status: revealed(), onFrameReady: vi.fn() }
  },
}))
const mockExportAndDownload = vi.fn(async (..._args: unknown[]) => {})
vi.mock('../__utils/downloadExport', () => ({
  exportAndDownload: (...args: unknown[]) => mockExportAndDownload(...args),
}))
const mockApi = vi.fn(async (_request: unknown): Promise<unknown> => ({}))
// Its theme.in_use is editorTheme.telemetry.test.tsx's: these tests count the download events
vi.mock('~/utils/editorTheme', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useReportEditorThemeInUse: () => undefined,
}))
const mockSendTelemetryReport = vi.fn()
vi.mock('@proton/shared/lib/helpers/metrics', async (importOriginal) => ({
  ...(await importOriginal<typeof Metrics>()),
  sendTelemetryReport: (...args: unknown[]) => mockSendTelemetryReport(...args),
}))
vi.mock('./DocumentHeaderV2', () => ({ DocumentHeaderV2: () => null }))
vi.mock('./DocumentShell', () => ({
  DocumentShell: ({ header, children }: Record<string, ReactNode>) => (
    <>
      {header}
      {children}
    </>
  ),
}))
vi.mock('~/components/document/EditorFrame', () => ({ EditorFrame: () => null }))
vi.mock('../__utils/usePublicRealtimeClient', () => ({ usePublicRealtimeClient: () => ({}) }))
const mockGetAddresses = async () => []
// A visitor signed out: no local ID
const testSession = createTestDocsSession({
  api: mockApi as unknown as DocsSession['api'],
  localId: undefined,
  getAddresses: mockGetAddresses,
})
vi.mock('@proton/unleash/useGetFlag', () => ({ useGetFlag: () => () => false }))
vi.mock('~/utils/flags', () => ({ useIsDarkThemeEnabled: () => false }))
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn(), removeNotification: vi.fn() }),
}))

const NODE = { uid: 'VOLUME~LINK', name: { ok: true, value: 'Plans' } }

beforeEach(() => {
  setLocation('https://docs.proton.dev/doc2?mode=open-url&token=TOKEN&linkId=LINK#urlPassword')
})

afterEach(() => {
  vi.clearAllMocks()
})

test('an .odt download reports odt.downloaded and file.downloaded once saved', async () => {
  renderViewer({ user: {} as UserModel })

  await act(async () => mockLoaderDeps!.bridgeHandlers.onFileMenuAction!({ type: 'download', format: 'odt' }))

  expect(mockExportAndDownload).toHaveBeenLastCalledWith(expect.anything(), 'Plans', 'odt')
  await waitFor(() =>
    expect(docsEditorEventsSent()).toEqual([
      TelemetryDocsEditorEvents.odt_downloaded,
      TelemetryDocsEditorEvents.file_downloaded,
    ]),
  )
})

test("an anonymous visitor's .odt download reports it too, with the page's API", async () => {
  renderViewer()

  await act(async () => mockLoaderDeps!.bridgeHandlers.onFileMenuAction!({ type: 'download', format: 'odt' }))

  await waitFor(() =>
    expect(docsEditorEventsSent()).toEqual([
      TelemetryDocsEditorEvents.odt_downloaded,
      TelemetryDocsEditorEvents.file_downloaded,
    ]),
  )
})

test('a download reports file.downloaded with its format once saved', async () => {
  renderViewer({ user: {} as UserModel })

  await act(async () => mockLoaderDeps!.bridgeHandlers.onFileMenuAction!({ type: 'download', format: 'md' }))

  await waitFor(() => expect(docsEditorEventsSent()).toEqual([TelemetryDocsEditorEvents.file_downloaded]))
  expect(mockSendTelemetryReport).toHaveBeenLastCalledWith(expect.objectContaining({ dimensions: { format: 'md' } }))
})

test('a failed .odt download reports nothing', async () => {
  mockExportAndDownload.mockRejectedValueOnce(new Error('Editor did not answer exportData'))
  const { logger } = renderViewer({ user: {} as UserModel })

  await act(async () => mockLoaderDeps!.bridgeHandlers.onFileMenuAction!({ type: 'download', format: 'odt' }))

  await waitFor(() => expect(logger.error).toHaveBeenCalledWith('Failed to download the document', expect.any(Error)))
  expect(docsEditorEventsSent()).toEqual([])
})

/** The Docs editor telemetry events sent, in order, each with the page's API and no delay */
function docsEditorEventsSent() {
  return mockSendTelemetryReport.mock.calls
    .map(([report]) => report)
    .filter((report) => report.measurementGroup === TelemetryMeasurementGroups.docsEditor)
    .map(({ api, event, delay }) => {
      expect(api).toBe(mockApi)
      expect(delay).toBe(false)
      return event
    })
}

function revealed(): LoaderStatus {
  return {
    name: 'revealed',
    node: NODE,
    role: 'Viewer',
    // Every invoker call answers, as the editor's do
    editorInvoker: new Proxy({} as Record<string | symbol, unknown>, {
      get: (calls, method) => (calls[method] ??= vi.fn(async () => undefined)),
    }),
  } as unknown as LoaderStatus
}

function renderViewer({ user }: { user?: UserModel } = {}) {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  const application = { logger } as unknown as ApplicationProviderProps['application']
  const handoff: PublicLinkHandoff = {
    publicDrive: {} as ProtonDrivePublicLinkClient,
    linkInfo: {
      linkId: 'LINK',
      volumeId: 'VOLUME',
      permissions: SHARE_URL_PERMISSIONS.VIEWER,
      isSharedUrlAFolder: false,
      hasDirectAccess: false,
    },
    user,
    providerType: user ? 'public-authenticated' : 'public-unauthenticated',
  }
  render(
    <ConfigContext.Provider value={{ APP_VERSION: '0.0.0' } as ProtonConfig}>
      <DocsSessionProvider session={testSession}>
        <ApplicationProvider application={application}>
          <MemoryRouter>
            <CompatRouter>
              <DebugModeProvider>
                <PublicDocumentViewer token="TOKEN" handoff={handoff} publicEditing onRetry={vi.fn()} />
              </DebugModeProvider>
            </CompatRouter>
          </MemoryRouter>
        </ApplicationProvider>
      </DocsSessionProvider>
    </ConfigContext.Provider>,
  )
  return { logger }
}
