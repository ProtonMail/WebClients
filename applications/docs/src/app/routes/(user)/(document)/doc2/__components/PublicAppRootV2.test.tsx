import { render, screen } from '@testing-library/react'
import { createBrowserHistory } from 'history'
import type { ReactNode } from 'react'
import { Router } from 'react-router-dom'
import { CompatRouter } from 'react-router-dom-v5-compat'

import { HandshakeInfoVendorType } from '@proton/shared/lib/interfaces/drive/sharing'

import { createTestDocsSession, withDocsSession } from '~/session/testing'
import { resetPickedEngineForTests } from '~/utils/engine'

import type { PublicLinkV2State, SignedInLink } from '../__utils/usePublicLinkV2'
import { PublicAppRootV2 } from './PublicAppRootV2'

/** `ProtonSheet` is not a member of the enum yet */
const ProtonSheet = 2 as HandshakeInfoVendorType

let mockRealtimeSdkEnabled = true
let mockDevOrBlack = false
let mockFlagsStatus = { flagsReady: true, flagsError: null as unknown }
let mockLinkState: PublicLinkV2State
vi.mock('@proton/unleash/useFlag', () => ({
  useFlag: (name: string) => name === 'DocsRealtimeSdkEnabled' && mockRealtimeSdkEnabled,
}))
vi.mock('@proton/shared/lib/env', async () => ({
  ...(await vi.importActual('@proton/shared/lib/env')),
  isDevOrBlack: () => mockDevOrBlack,
}))
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
  ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
  setSentryTags: vi.fn(),
}))
vi.mock('@unleash/proxy-client-react', async () => ({
  ...(await vi.importActual('@unleash/proxy-client-react')),
  useFlagsStatus: () => mockFlagsStatus,
}))
vi.mock('../__utils/usePublicLinkV2', () => ({
  usePublicLinkV2: () => ({ publicLinkState: mockLinkState, submitPublicLinkPassword: vi.fn() }),
  traceErrorSDK: vi.fn(),
}))
// The URL context needs the signed-in app around it
vi.mock('~/utils/docs-url-bar', async () => ({
  ...(await vi.importActual('~/utils/docs-url-bar')),
  DocsUrlContextProvider: ({ children }: { children: ReactNode }) => children,
  useDocsUrlBar: () => ({ openAction: null, removeLocalIDFromUrl: vi.fn() }),
}))
vi.mock('@proton/drive/sdk', async () => ({
  ...(await vi.importActual('@proton/drive/sdk')),
  getDrive: () => ({}),
  useDrive: () => ({ init: vi.fn() }),
}))
vi.mock('../../../../(public)/__components/PublicAppRootContainer', () => ({
  PublicAppRootContainer: () => <div>public app</div>,
}))
vi.mock('../publicPage', () => ({ default: () => <div>doc2 public page</div> }))
vi.mock('@proton/components/containers/app/LoaderPage', () => ({
  default: ({ text }: { text?: string }) => <div>{`Loader page: ${text}`}</div>,
}))
vi.mock('../__utils/useOpenDocumentHeartbeat', () => ({ useOpenDocumentHeartbeat: vi.fn() }))

// The visitor is signed out
const wrapper = withDocsSession(createTestDocsSession({ localId: undefined }))

const QUERY = '?mode=open-url&token=TOKEN&linkId=LINK'
const SIGNED_IN = { publicDrive: {}, linkInfo: { linkId: 'LINK' } } as unknown as SignedInLink
const READY: PublicLinkV2State = {
  isReady: true,
  isError: false,
  isPasswordNeeded: false,
  isWaitingForPasswordFromDriveWindow: false,
  vendorType: HandshakeInfoVendorType.ProtonDoc,
  signedIn: SIGNED_IN,
}

describe('PublicAppRootV2', () => {
  beforeEach(() => {
    resetPickedEngineForTests()
    mockRealtimeSdkEnabled = true
    mockDevOrBlack = false
    mockFlagsStatus = { flagsReady: true, flagsError: null }
    mockLinkState = READY
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  test.each(['/doc', '/u/1/doc', '/'])(
    'renders doc2 public page on %s with DocsRealtimeSdkEnabled on',
    async (pathname) => {
      renderAt(pathname)

      expect(await screen.findByText('doc2 public page')).toBeInTheDocument()
      expect(window.location.pathname).toBe(pathname)
    },
  )

  test.each(['/doc', '/u/1/doc'])('hands over to the public app on %s with DocsRealtimeSdkEnabled off', (pathname) => {
    mockRealtimeSdkEnabled = false
    renderAt(pathname)

    expect(screen.getByText('public app')).toBeInTheDocument()
  })

  test('on dev or black, /doc follows the flag', () => {
    mockRealtimeSdkEnabled = false
    mockDevOrBlack = true
    renderAt('/doc')

    expect(screen.getByText('public app')).toBeInTheDocument()
  })

  test('waits until Unleash is ready, then picks the page', async () => {
    mockFlagsStatus = { flagsReady: false, flagsError: null }
    const { rerender } = renderAt('/doc')

    // Doc2's boot screen: no product is known yet
    expect(screen.getByTestId('boot-screen')).toBeInTheDocument()

    mockFlagsStatus = { flagsReady: true, flagsError: null }
    rerender()

    expect(await screen.findByText('doc2 public page')).toBeInTheDocument()
  })

  test('reads the flag as Unleash has it when Unleash fails', () => {
    mockRealtimeSdkEnabled = false
    mockFlagsStatus = { flagsReady: false, flagsError: new Error('Unleash is down') }
    renderAt('/doc')

    expect(screen.getByText('public app')).toBeInTheDocument()
  })

  test('keeps the page it picked when the flag changes later', async () => {
    const { rerender } = renderAt('/doc')
    mockRealtimeSdkEnabled = false
    rerender()

    expect(await screen.findByText('doc2 public page')).toBeInTheDocument()
  })

  test('waits for the handshake with the boot screen, naming no product, as no document type is known yet', () => {
    mockLinkState = { ...READY, isReady: false, vendorType: undefined, signedIn: undefined }
    renderAt('/doc')

    expect(screen.getByTestId('boot-screen')).toBeInTheDocument()
    expect(screen.queryByTestId('loading-screen')).not.toBeInTheDocument()
  })

  test("waits for the sign-in of a document's link with Proton Docs' Loading Screen, once the handshake names it", () => {
    mockLinkState = { ...READY, isReady: false, signedIn: undefined }
    renderAt('/doc')

    expect(screen.getByRole('status')).toHaveTextContent('Initializing…')
    expect(screen.getByText('Proton Docs')).toBeInTheDocument()
    expect(screen.getByTestId('loading-screen-icon-doc')).toBeInTheDocument()
  })

  test('loads a spreadsheet in the public app on /sheet, before any password', () => {
    const replace = vi.spyOn(window.location, 'replace').mockImplementation(() => {})
    mockLinkState = { ...READY, isReady: false, isPasswordNeeded: true, vendorType: ProtonSheet, signedIn: undefined }
    renderAt('/u/1/doc')

    // Proton Sheets' Loading Screen, the handshake having named a spreadsheet
    expect(screen.getByRole('status')).toHaveTextContent('Initializing…')
    expect(screen.getByText('Proton Sheets')).toBeInTheDocument()
    expect(screen.getByTestId('loading-screen-icon-sheet')).toBeInTheDocument()
    expect(screen.queryByText('Proton Docs')).not.toBeInTheDocument()
    expect(replace).toHaveBeenCalledWith(`/u/1/sheet${QUERY}#urlPassword`)
  })
})

function renderAt(pathname: string) {
  window.history.replaceState(null, '', `${pathname}${QUERY}#urlPassword`)
  const history = createBrowserHistory()
  const app = () => (
    <Router history={history}>
      <CompatRouter>
        <PublicAppRootV2 hasReadySession={false} />
      </CompatRouter>
    </Router>
  )
  const result = render(app(), { wrapper })
  return { rerender: () => result.rerender(app()) }
}
