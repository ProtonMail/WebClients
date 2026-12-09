import { act, render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { CompatRouter } from 'react-router-dom-v5-compat'

import { ConfigContext } from '@proton/app-context/configContext'
import type { ProtonDrivePublicLinkClient } from '@proton/drive/sdk'
import { SHARE_URL_PERMISSIONS } from '@proton/shared/lib/drive/permissions'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import type { UserModel } from '@proton/shared/lib/interfaces/User'
import { setLocation } from '@proton/vitest-config/setLocation'

import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import { DebugModeProvider } from '~/utils/debug-mode-context'

import type { EditorInvoker } from '../__utils/EditorInvoker'
import { createFakePublicSession } from '../__utils/createFakeSession'
import type { LoaderDeps, LoaderStatus } from '../__utils/loadDocument'
import type { PublicLinkHandoff } from '../__utils/publicLink'
import type { DocumentHeaderV2Props } from './DocumentHeaderV2'
import type { PublicHeaderOptionsProps } from './PublicHeaderOptions'
import { PublicDocumentViewer } from './PublicDocumentViewer'
import { DocsSessionProvider } from '~/session/docsSession'
import { createTestDocsSession } from '~/session/testing'

// The viewer's comments and Suggesting for a public editor, with the Loader at the status each test gives

let mockStatus: LoaderStatus
let mockLoaderDeps: LoaderDeps | undefined
vi.mock('../__utils/useDocumentLoader', () => ({
  useDocumentLoader: (deps: LoaderDeps) => {
    mockLoaderDeps = deps
    return { status: mockStatus, onFrameReady: vi.fn() }
  },
}))
const mockCreateCopy = vi.fn()
vi.mock('../__utils/publicDocumentCopying', async () => ({
  ...(await vi.importActual('../__utils/publicDocumentCopying')),
  usePublicDocumentCopying: () => mockCreateCopy,
}))
const mockShowSignupFlowModal = vi.fn()
vi.mock('./SignupFlowModal', () => ({ useSignupFlowModal: () => [null, mockShowSignupFlowModal] }))
let mockHeaderProps: DocumentHeaderV2Props | undefined
vi.mock('./DocumentHeaderV2', () => ({
  DocumentHeaderV2: (props: DocumentHeaderV2Props) => {
    mockHeaderProps = props
    return null
  },
}))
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
  localId: undefined,
  getAddresses: mockGetAddresses,
})
vi.mock('@proton/unleash/useGetFlag', () => ({ useGetFlag: () => () => false }))
vi.mock('~/utils/flags', () => ({ useIsDarkThemeEnabled: () => false }))
let mockSuggestionsAllowed = true
vi.mock('../__utils/flags', () => ({ useSuggestionsAllowed: () => mockSuggestionsAllowed }))
const mockCreateNotification = vi.fn((_options: { text: ReactNode }) => 1)
const mockRemoveNotification = vi.fn()
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: mockCreateNotification, removeNotification: mockRemoveNotification }),
}))

const NODE = { uid: 'VOLUME~LINK', name: { ok: true, value: 'Plans' } }

describe('PublicDocumentViewer, comments and Suggesting', () => {
  beforeEach(() => {
    setLocation('https://docs.proton.dev/doc2?mode=open-url&token=TOKEN&linkId=LINK#urlPassword')
    mockSuggestionsAllowed = true
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  test.each([
    { hasComments: true, allowed: true, enabled: true },
    { hasComments: false, allowed: true, enabled: false },
    { hasComments: true, allowed: false, enabled: false },
  ])(
    'Suggesting is $enabled for a session with comments $hasComments, DocsSuggestionsDisabled allowing it $allowed',
    ({ hasComments, allowed, enabled }) => {
      mockSuggestionsAllowed = allowed
      mockStatus = { name: 'loading', step: 'node' } as unknown as LoaderStatus
      render(viewerElement({ permissions: SHARE_URL_PERMISSIONS.EDITOR }))
      const editorInvoker = invoker()

      mockLoaderDeps!.sendEditorBasics(editorInvoker as unknown as EditorInvoker, { hasComments })

      expect(editorInvoker.syncProperty).toHaveBeenCalledWith('suggestionsEnabled', enabled)
    },
  )

  test("a public editor's session with comments gets the comments button, its unread dot, and the panel", async () => {
    const fake = createFakePublicSession()
    mockStatus = revealed('Editor', fake.session)
    render(viewerElement({ permissions: SHARE_URL_PERMISSIONS.EDITOR }))

    expect(publicOptions()).toMatchObject({ hasComments: true, hasUnreadComments: false })
    act(() => fake.setComments({ hasUnread: true }))
    expect(publicOptions().hasUnreadComments).toBe(true)
    await act(async () => publicOptions().onShowComments!())
    expect(
      (mockStatus as unknown as { editorInvoker: Record<string, unknown> }).editorInvoker.showCommentsPanel,
    ).toHaveBeenCalled()
  })

  test("a session without comments, a viewer's, gets no comments button", () => {
    const fake = createFakePublicSession()
    Object.assign(fake.mocks, { comments: undefined })
    mockStatus = revealed('Viewer', fake.session)
    render(viewerElement())

    expect(publicOptions()).toMatchObject({ hasComments: false, onShowComments: undefined })
  })

  test('a comment change the Docs API refuses shows a notification', () => {
    mockStatus = revealed('Editor', createFakePublicSession().session)
    render(viewerElement({ permissions: SHARE_URL_PERMISSIONS.EDITOR }))

    act(() => mockLoaderDeps!.bridgeHandlers.onCommentChangeFailed!({ call: 'createComment', threadDeleted: false }))

    expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }))
  })
})

/** Every call answers, as the editor's do; the presence bridge reads the editor's client id */
function invoker() {
  return new Proxy({ getClientId: vi.fn(async () => 7) } as Record<string | symbol, ReturnType<typeof vi.fn>>, {
    get: (calls, method) => (calls[method] ??= vi.fn(async () => undefined)),
  })
}

function revealed(role: 'Viewer' | 'Editor', session: unknown): LoaderStatus {
  return { name: 'revealed', node: NODE, role, session, editorInvoker: invoker() } as unknown as LoaderStatus
}

function publicOptions(): PublicHeaderOptionsProps {
  return (mockHeaderProps!.publicOptions as ReactElement<PublicHeaderOptionsProps>).props
}

function viewerElement({
  user,
  permissions = SHARE_URL_PERMISSIONS.VIEWER,
}: { user?: UserModel; permissions?: SHARE_URL_PERMISSIONS } = {}) {
  const application = {
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  } as unknown as ApplicationProviderProps['application']
  const handoff: PublicLinkHandoff = {
    publicDrive: {} as ProtonDrivePublicLinkClient,
    linkInfo: {
      linkId: 'LINK',
      volumeId: 'VOLUME',
      permissions,
      isSharedUrlAFolder: false,
      hasDirectAccess: false,
    },
    user,
    providerType: user ? 'public-authenticated' : 'public-unauthenticated',
  }
  return (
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
    </ConfigContext.Provider>
  )
}
