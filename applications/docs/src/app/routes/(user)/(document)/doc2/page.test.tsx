import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { CompatRouter, Link, Route, Routes, useLocation } from 'react-router-dom-v5-compat'

import { ConfigContext } from '@proton/app-context/configContext'
import { MemberRole, generateNodeUid, getDrive } from '@proton/drive/sdk'
import { SupportedProtonDocsMimeTypes } from '@proton/shared/lib/drive/constants'
import { setLocation } from '@proton/vitest-config/setLocation'
import { assignUrl } from '@proton/shared/lib/helpers/location'
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config'
import { PROTON_DOCS_DOCUMENT_MIMETYPE } from '@proton/shared/lib/helpers/mimetype'

import type { DocsSession } from '~/session/docsSession'
import { createTestDocsSession, withDocsSession } from '~/session/testing'
import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import { DocsNotificationsProvider } from '../../__utils/notifications-context'
import { DocsUrlContextProvider } from '~/utils/docs-url-bar'
import { reportDocumentCreated } from '~/utils/docsTelemetry'
import { createFakeSession } from './__utils/createFakeSession'
import { EDITOR_FRAME_READY_TIMEOUT_MS } from './__utils/loadDocument'
import { DocsLoadMark } from './__utils/loadMarks'
import { docsLoadMarks, withNodePerformance } from './__utils/loadMarksTesting'
import DocumentPageV2 from './page'
import { getMyFilesNodeMeta } from './__utils/getMyFilesNodeMeta'

let mockEmailOptInFlag = false
vi.mock('./__utils/getMyFilesNodeMeta', () => ({ getMyFilesNodeMeta: vi.fn() }))
vi.mock('~/utils/docsTelemetry')
vi.mock('./__utils/useCreateDocumentNode', () => ({ useCreateDocumentNode: () => createDocumentNode }))
vi.mock('~/utils/flags', () => ({
  useIsSheetsEnabled: () => true,
  useIsDarkThemeEnabled: () => false,
}))
vi.mock('@proton/unleash/useFlag', () => ({
  useFlag: (name: string) => name === 'DocsEnableNotificationsOnNewComment' && mockEmailOptInFlag,
}))
vi.mock('@proton/shared/lib/helpers/location')
// The app shell and its headers need the whole app around them
vi.mock('./__components/DocumentShell', () => ({
  DocumentShell: ({
    header,
    children,
    loadingScreen,
  }: {
    header: ReactNode
    children?: ReactNode
    loadingScreen?: ReactNode
  }) => (
    <>
      {header}
      {children}
      {loadingScreen}
    </>
  ),
}))
vi.mock('./__components/ErrorHeader', () => ({ ErrorHeader: () => <div>Error header</div> }))
vi.mock('@proton/components/containers/app/LoaderPage', () => ({
  default: ({ text }: { text?: string }) => <div>{`Loader page: ${text}`}</div>,
}))
vi.mock('./__components/DocumentHeaderV2', () => ({ DocumentHeaderV2: () => <div>Document header</div> }))
// A fixed version for the page's log line; the rest of the SDK, such as DocsApiError, stays real.
vi.mock('@proton-docs/realtime-sdk', async () => ({
  ...(await vi.importActual('@proton-docs/realtime-sdk')),
  version: '0.0.0',
}))
const mockCreateSession = vi.fn()
const mockClient = {
  createSession: mockCreateSession,
  prefetchBootstrap: () => ({ confirm: () => {}, end: () => {} }),
  seedInitialCommit: vi.fn(async () => ({ commitId: 'COMMIT' })),
}
vi.mock('./__utils/useRealtimeClient', () => ({ useRealtimeClient: () => mockClient }))
// The editor's import runs in its frame, which a test has none of
const CONVERTED = new Uint8Array([7])
vi.mock('./__utils/convertInFrame', () => ({ convertInFrame: vi.fn(async () => CONVERTED) }))
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: vi.fn() }),
}))
// The app's notifications context, real, over the Drive settings API
const mockSettings = { DocsCommentsNotificationsEnabled: null, DocsCommentsNotificationsIncludeDocumentName: null } as {
  DocsCommentsNotificationsEnabled: boolean | null
  DocsCommentsNotificationsIncludeDocumentName: boolean | null
}
const mockApi = vi.fn(async ({ method, data }: { method: string; data?: Partial<typeof mockSettings> }) => {
  if (method === 'put') {
    Object.assign(mockSettings, data)
  }
  return { UserSettings: { ...mockSettings } }
})
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => mockApi }))
vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: vi.fn(),
}))

const ORIGIN = 'https://docs.proton.dev'

const createDocumentNode = vi.fn()
// The session the page runs in
const session = createTestDocsSession({
  api: mockApi as unknown as DocsSession['api'],
  localId: 1,
  getUserSettings: async () => ({}) as Awaited<ReturnType<DocsSession['getUserSettings']>>,
  getAddresses: async () => [],
  useUser: () => ({ DisplayName: '', Name: 'member', Email: '' }) as ReturnType<DocsSession['useUser']>,
  useContactEmails: () => undefined,
})
const getNode = vi.fn()
const getNodeHierarchy = vi.fn()
const getMyFilesRootFolder = vi.fn()

describe('DocumentPageV2', () => {
  beforeEach(() => {
    mockEmailOptInFlag = false
    mockSettings.DocsCommentsNotificationsEnabled = null
    mockSettings.DocsCommentsNotificationsIncludeDocumentName = null
    vi.mocked(getDrive).mockReturnValue({
      getNode,
      getNodeHierarchy,
      getMyFilesRootFolder,
      getAvailableName: async (_parentUid: string, name: string) => name,
      getFileDownloader: async () => ({
        downloadToStream: (stream: WritableStream) => {
          const written = stream.getWriter().write(new Uint8Array([1]))
          return { completion: () => written }
        },
      }),
    } as unknown as ReturnType<typeof getDrive>)
    // The document is the last item of its hierarchy
    getNodeHierarchy.mockImplementation(async (uid: string) => [
      { uid, name: 'Plans', mediaType: PROTON_DOCS_DOCUMENT_MIMETYPE },
    ])
    mockCreateSession.mockReturnValue(pendingSession(() => new Promise(() => {})))
    vi.mocked(getMyFilesNodeMeta).mockResolvedValue({ volumeId: 'MY_VOLUME', linkId: 'MY_FILES' })
    createDocumentNode.mockResolvedValue({ volumeId: 'MY_VOLUME', linkId: 'NEW_DOC' })
  })

  afterEach(() => {
    vi.clearAllMocks()
    vi.useRealTimers()
  })

  test('a bare /doc creates a document', async () => {
    renderAt('/doc')

    expect(screen.getByRole('status')).toHaveTextContent('Creating new document…')
    expect(screen.getByRole('progressbar', { name: 'Loading' })).toBeInTheDocument()
    await waitFor(() => expect(currentUrl()).toBe('/doc?mode=open&volumeId=MY_VOLUME&linkId=NEW_DOC'))
    expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(mockApi, 'blank')
  })

  test('an unsupported mode shows its error and a way home', async () => {
    renderAt('/doc?mode=open-url&token=TOKEN&linkId=LINK')

    expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent('This link is not supported on this page.')
    expect(screen.getByText('Error header')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Go to Docs home' }))

    expect(screen.getByText('Recents page')).toBeInTheDocument()
  })

  test('open without a linkId shows the invalid URL message', () => {
    renderAt('/doc?mode=open&volumeId=VOLUME')

    expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent('No document supplied in URL.')
  })

  test('a URL truncated by Slack shows the Slack message', () => {
    renderAt('/doc?mode=open&volumeId=VOLU[%E2%80%A6]')

    expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent('copied from Slack incorrectly')
  })

  test('resolves the URL it is on, not the one the app loaded', async () => {
    renderAt('/recents')

    await userEvent.click(screen.getByRole('link', { name: 'Public link' }))

    expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent('This link is not supported on this page.')
  })

  test('mode convert converts the file into a document next to it, seeds it, then opens it', async () => {
    getNodeHierarchy.mockImplementation(async (uid: string) => [
      { uid: generateNodeUid('VOLUME', 'FOLDER'), directRole: MemberRole.Editor },
      {
        uid,
        parentUid: generateNodeUid('VOLUME', 'FOLDER'),
        name: 'Report.docx',
        mediaType: SupportedProtonDocsMimeTypes.docx,
        directRole: MemberRole.Inherited,
      },
    ])
    renderAt('/doc?mode=convert&volumeId=VOLUME&linkId=LINK')

    await waitFor(() => expect(currentUrl()).toBe('/doc?mode=open&volumeId=MY_VOLUME&linkId=NEW_DOC'))
    expect(createDocumentNode).toHaveBeenCalledWith({ volumeId: 'VOLUME', linkId: 'FOLDER' }, 'Report', 'doc')
    expect(mockClient.seedInitialCommit).toHaveBeenCalledWith({
      nodeMeta: { volumeId: 'MY_VOLUME', linkId: 'NEW_DOC' },
      state: CONVERTED,
    })
    expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(mockApi, 'import')
  })

  test('mode convert converts the file, and a file of no convertible type shows its error with no Try again', async () => {
    renderAt('/doc?mode=convert&volumeId=VOLUME&linkId=LINK')

    expect(screen.getByRole('status')).toHaveTextContent('Converting document…')
    await waitFor(() =>
      expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent(
        'Failed to import document due to unsupported file format.',
      ),
    )
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(createDocumentNode).not.toHaveBeenCalled()
    expect(reportDocumentCreated).not.toHaveBeenCalled()
  })

  test('open-url-reauth goes back to the public document on /doc, under the account the user app is on', () => {
    renderAt('/u/1/doc?mode=open-url-reauth&token=TOKEN&linkId=LINK', '#urlPassword')

    // The boot screen, naming no product: the public link's type is read there
    expect(screen.getByTestId('boot-screen')).toBeInTheDocument()
    expect(screen.queryByText('Proton Docs')).not.toBeInTheDocument()
    const url = new URL(vi.mocked(assignUrl).mock.lastCall![0])
    expect(url.origin).toBe(ORIGIN)
    expect(url.pathname).toBe('/u/1/doc')
    expect(url.searchParams.get('mode')).toBe('open-url')
    expect(url.searchParams.get('token')).toBe('TOKEN')
    expect(url.searchParams.get('linkId')).toBe('LINK')
    expect(url.hash).toBe('#urlPassword')
  })

  test('open-url-reauth keeps the action to resume after the sign-in', () => {
    renderAt('/u/1/doc?mode=open-url-reauth&token=TOKEN&linkId=LINK&action=make-copy', '#urlPassword')

    const url = new URL(vi.mocked(assignUrl).mock.lastCall![0])
    expect(url.pathname).toBe('/u/1/doc')
    expect(url.searchParams.get('action')).toBe('make-copy')
  })

  test('a public link, which only the public app opens, is unsupported here', () => {
    renderAt('/u/1/doc?mode=open-url&token=TOKEN&linkId=LINK', '#urlPassword')

    expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent('This link is not supported on this page.')
  })

  describe('creating a document', () => {
    test('/new creates a document in My files, then opens it on /doc', async () => {
      renderAt('/new')

      await waitFor(() => expect(currentUrl()).toBe('/doc?mode=open&volumeId=MY_VOLUME&linkId=NEW_DOC'))
      expect(createDocumentNode).toHaveBeenCalledWith(
        { volumeId: 'MY_VOLUME', linkId: 'MY_FILES' },
        expect.stringMatching(/^Untitled document /),
        'doc',
      )
      expect(mockCreateSession).toHaveBeenCalledWith({
        documentType: 'doc',
        nodeMeta: { volumeId: 'MY_VOLUME', linkId: 'NEW_DOC' },
        prefetch: expect.anything(),
        // The page runs on a dev host.
        commitDuLimit: 50,
      })
      expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(mockApi, 'blank')
    })

    test('mode create creates the document in its parent folder', async () => {
      renderAt('/doc?mode=create&volumeId=VOLUME&parentLinkId=PARENT')

      await waitFor(() => expect(currentUrl()).toBe('/doc?mode=open&volumeId=MY_VOLUME&linkId=NEW_DOC'))
      expect(vi.mocked(getMyFilesNodeMeta)).not.toHaveBeenCalled()
      expect(createDocumentNode).toHaveBeenCalledWith(
        { volumeId: 'VOLUME', linkId: 'PARENT' },
        expect.any(String),
        'doc',
      )
    })

    test('leaving the page during creation leaves the new page URL alone', async () => {
      let resolve: (node: { volumeId: string; linkId: string }) => void = () => {}
      const created = new Promise((resolveCreated) => (resolve = resolveCreated))
      createDocumentNode.mockReturnValue(created)
      renderAt('/new')
      await waitFor(() => expect(createDocumentNode).toHaveBeenCalled())
      expect(reportDocumentCreated).not.toHaveBeenCalled()

      await userEvent.click(screen.getByRole('link', { name: 'Leave' }))
      await act(async () => {
        resolve({ volumeId: 'MY_VOLUME', linkId: 'NEW_DOC' })
        await new Promise((settled) => setTimeout(settled, 0))
      })

      expect(currentUrl()).toBe('/recents')
      expect(screen.getByText('Recents page')).toBeInTheDocument()
      expect(mockCreateSession).not.toHaveBeenCalled()
      // The document exists all the same
      expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(mockApi, 'blank')
    })

    test('a creation failure shows the error page, and retry creates the document', async () => {
      createDocumentNode.mockRejectedValueOnce(new Error('Creation failed'))
      renderAt('/new')

      expect(await screen.findByTestId('invalid-openaction-error')).toHaveTextContent(
        'The document could not be created.',
      )
      expect(reportDocumentCreated).not.toHaveBeenCalled()

      await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

      await waitFor(() => expect(currentUrl()).toBe('/doc?mode=open&volumeId=MY_VOLUME&linkId=NEW_DOC'))
      expect(createDocumentNode).toHaveBeenCalledTimes(2)
      expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(mockApi, 'blank')
    })
  })

  describe('opening a document', () => {
    test("mode download, Drive's Download, opens the document, and the address bar opens it from then on", async () => {
      const replaceState = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
      renderAt('/doc?mode=download&volumeId=VOLUME&linkId=LINK')

      await waitFor(() =>
        expect(mockCreateSession).toHaveBeenCalledWith(
          expect.objectContaining({ nodeMeta: { volumeId: 'VOLUME', linkId: 'LINK' } }),
        ),
      )
      expect(screen.queryByTestId('invalid-openaction-error')).not.toBeInTheDocument()
      const addressBar = new URL(replaceState.mock.lastCall![2] as string)
      expect(addressBar.pathname + addressBar.search).toBe('/doc?mode=open&volumeId=VOLUME&linkId=LINK')
      replaceState.mockRestore()
    })

    test('a bootstrap failure shows the error page, and retry bootstraps again', async () => {
      mockCreateSession.mockReturnValueOnce(pendingSession(() => Promise.reject(new Error('Bootstrap failed'))))
      renderAt('/doc?mode=open&volumeId=VOLUME&linkId=LINK')

      expect(await screen.findByTestId('document-load-error')).toHaveTextContent('Something went wrong')
      expect(screen.getByText('Error header')).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Reload' }))

      await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(2))
      expect(screen.queryByTestId('document-load-error')).not.toBeInTheDocument()
    })

    test('a base state with an unreadable update shows the error page, and retry bootstraps again', async () => {
      let onUnreadable: (event: { uuid: string; origin: string }) => void = () => {}
      mockCreateSession.mockReturnValueOnce({
        on: vi.fn((_event, listener) => {
          onUnreadable = listener
          return vi.fn()
        }),
        bootstrap: async () => {
          onUnreadable({ uuid: 'update-1', origin: 'baseState' })
          return { disconnect: vi.fn(async () => {}) }
        },
      })
      renderAt('/doc?mode=open&volumeId=VOLUME&linkId=LINK')

      expect(await screen.findByTestId('invalid-openaction-error')).toHaveTextContent(
        "Some of the document's content could not be read.",
      )

      await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

      await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(2))
      expect(screen.queryByTestId('invalid-openaction-error')).not.toBeInTheDocument()
    })

    test('an editor that never gets ready shows the error page, and retry loads the document again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      mockCreateSession.mockReturnValueOnce(createFakeSession().session)
      renderAt('/doc?mode=open&volumeId=VOLUME&linkId=LINK')
      await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(1))

      await act(() => vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS))

      expect(screen.getByTestId('invalid-openaction-error')).toHaveTextContent('The editor could not be loaded.')

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

      expect(screen.queryByTestId('invalid-openaction-error')).not.toBeInTheDocument()
      await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(2))
    })

    describe('load marks', () => {
      withNodePerformance()

      test('marks the route mounted as the page mounts, before the document loads', async () => {
        renderAt('/doc?mode=open&volumeId=VOLUME&linkId=LINK')

        await waitFor(() => expect(mockCreateSession).toHaveBeenCalled())

        expect(docsLoadMarks()).toEqual([DocsLoadMark.RouteMounted])
      })
    })

    test('a node that is not a text document shows the unsupported error, with no retry', async () => {
      getNodeHierarchy.mockImplementation(async (uid: string) => [{ uid, mediaType: 'application/pdf' }])
      renderAt('/doc?mode=open&volumeId=VOLUME&linkId=LINK')

      expect(await screen.findByTestId('invalid-openaction-error')).toHaveTextContent(
        'This link is not supported on this page.',
      )
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
      expect(mockCreateSession).not.toHaveBeenCalled()
    })
  })

  describe('the email opt-in', () => {
    const openDocument = async () => {
      renderAt('/doc?mode=open&volumeId=VOLUME&linkId=LINK')
      await waitFor(() => expect(mockCreateSession).toHaveBeenCalled())
    }

    test('with the flag on and a setting unset, opens; saving sets both settings, and it does not open again', async () => {
      mockEmailOptInFlag = true
      mockSettings.DocsCommentsNotificationsEnabled = true
      await openDocument()

      expect(await screen.findByTestId('email-opt-in-modal')).toBeInTheDocument()
      // The unset setting's switch starts on, as on /doc
      expect(screen.getByTestId('include-doc-name')).toBeChecked()
      await userEvent.click(screen.getByTestId('enable-notifications'))
      await userEvent.click(screen.getByRole('button', { name: 'Save preferences' }))

      await endModalExit()
      expect(mockApi).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'put',
          data: { DocsCommentsNotificationsEnabled: false, DocsCommentsNotificationsIncludeDocumentName: true },
        }),
      )
      expect(screen.queryByTestId('email-opt-in-modal')).not.toBeInTheDocument()
    })

    test('"Ask me next time" closes it, and a retry does not open it again', async () => {
      mockEmailOptInFlag = true
      mockCreateSession.mockReturnValueOnce(pendingSession(() => Promise.reject(new Error('Bootstrap failed'))))
      await openDocument()

      await userEvent.click(await screen.findByRole('button', { name: 'Ask me next time' }))
      await endModalExit()
      await userEvent.click(await screen.findByRole('button', { name: 'Reload' }))

      await waitFor(() => expect(mockCreateSession).toHaveBeenCalledTimes(2))
      expect(screen.queryByTestId('email-opt-in-modal')).not.toBeInTheDocument()
      expect(mockApi).not.toHaveBeenCalledWith(expect.objectContaining({ method: 'put' }))
    })

    // jsdom plays no animation and its events carry no animationName: end the modal's exit by hand
    const endModalExit = async () => {
      const modalRoot = await waitFor(() => document.querySelector('.modal-two--out')!)
      const exitAnimationEnd = createEvent.animationEnd(modalRoot)
      Object.defineProperty(exitAnimationEnd, 'animationName', { value: 'anime-modal-two-out' })
      fireEvent(modalRoot, exitAnimationEnd)
      expect(screen.queryByTestId('email-opt-in-modal')).not.toBeInTheDocument()
    }

    test('shows over a document only, as on /doc: not over an error', async () => {
      mockEmailOptInFlag = true
      renderAt('/doc?mode=open&volumeId=VOLUME')
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith(expect.objectContaining({ method: 'get' })))

      expect(screen.getByTestId('invalid-openaction-error')).toBeInTheDocument()
      expect(screen.queryByTestId('email-opt-in-modal')).not.toBeInTheDocument()
    })

    test('with the flag off, does not open', async () => {
      await openDocument()
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith(expect.objectContaining({ method: 'get' })))

      expect(screen.queryByTestId('email-opt-in-modal')).not.toBeInTheDocument()
    })

    test('with both settings set, does not open', async () => {
      mockEmailOptInFlag = true
      mockSettings.DocsCommentsNotificationsEnabled = false
      mockSettings.DocsCommentsNotificationsIncludeDocumentName = false
      await openDocument()
      await waitFor(() => expect(mockApi).toHaveBeenCalledWith(expect.objectContaining({ method: 'get' })))

      expect(screen.queryByTestId('email-opt-in-modal')).not.toBeInTheDocument()
    })
  })

  function pendingSession(bootstrap: () => Promise<unknown>) {
    return { on: vi.fn(() => vi.fn()), bootstrap }
  }

  function currentUrl() {
    return screen.getByTestId('location').textContent
  }

  function renderAt(path: string, hash = '') {
    setLocation(`${ORIGIN}${path}${hash}`)
    const application = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    } as unknown as ApplicationProviderProps['application']
    const page = <DocumentPageV2 />

    render(
      <ConfigContext.Provider value={{ APP_VERSION: '0.0.0' } as ProtonConfig}>
        <ApplicationProvider application={application}>
          <DocsNotificationsProvider>
            <MemoryRouter initialEntries={[path]}>
              <CompatRouter>
                <DocsUrlContextProvider>
                  <LocationDisplay />
                  <Link to="/recents">Leave</Link>
                  <Routes>
                    <Route path="/doc" element={page} />
                    <Route path="/new" element={page} />
                    <Route path="/u/1/doc" element={page} />
                    <Route
                      path="/recents"
                      element={
                        <>
                          Recents page
                          <Link to="/doc?mode=open-url&token=TOKEN&linkId=LINK">Public link</Link>
                        </>
                      }
                    />
                  </Routes>
                </DocsUrlContextProvider>
              </CompatRouter>
            </MemoryRouter>
          </DocsNotificationsProvider>
        </ApplicationProvider>
      </ConfigContext.Provider>,
      { wrapper: withDocsSession(session) },
    )
  }
})

function LocationDisplay() {
  const { pathname, search } = useLocation()
  return <div data-testid="location">{`${pathname}${search}`}</div>
}
