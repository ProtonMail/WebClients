import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CryptoProxy } from '@protontech/crypto'
import { DocsApiError, SeedError, SquashError, version } from '@proton-docs/realtime-sdk'
import type { DebugArtifacts, HistoryEntry, SessionDiagnostics, SquashErrorReason } from '@proton-docs/realtime-sdk'
import JSZip from 'jszip'
import * as Y from 'yjs'

import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import { getPickedEngine, getPickedDefaultEngine, isEngineOverrideHonoured } from '~/utils/engine'

import { createFakeSession } from '../__utils/createFakeSession'
import { DocumentDebugMenu, type DocumentDebugMenuProps } from './DocumentDebugMenu'

vi.mock('~/utils/engine', async () => ({
  ...(await vi.importActual('~/utils/engine')),
  getPickedEngine: vi.fn(),
  getPickedDefaultEngine: vi.fn(),
  isEngineOverrideHonoured: vi.fn(),
}))

const mockDownloadFile = vi.fn()
vi.mock('@proton/shared/lib/helpers/downloadFile', () => ({
  __esModule: true,
  default: (blob: Blob, filename: string) => mockDownloadFile(blob, filename),
}))

const SESSION_CLIENT_ID = 1234
const EDITOR_CLIENT_ID = 5678
const BASE_COMMIT: DebugArtifacts['baseCommit'] = {
  commitId: 'commit-1',
  updates: [
    {
      uuid: 'u-1',
      encrypted: new Uint8Array([9]),
      decrypted: { content: new Uint8Array([1]), timestamp: 100, authorAddress: 'a@example.com' } as never,
    },
  ],
}
const HISTORY: HistoryEntry[] = [
  {
    uuid: 'u-1',
    origin: 'baseState',
    timestamp: 100,
    authorAddress: 'a@example.com',
    content: new Uint8Array([1]),
    acknowledged: true,
  },
  {
    uuid: 'u-2',
    origin: 'sent',
    timestamp: 500,
    authorAddress: 'a@example.com',
    content: new Uint8Array([4]),
    acknowledged: true,
  },
  {
    uuid: 'u-3',
    origin: 'sent',
    timestamp: 600,
    authorAddress: 'a@example.com',
    content: new Uint8Array([5]),
    acknowledged: false,
  },
]
const BUFFER: DebugArtifacts['buffer'] = [{ since: 700, content: new Uint8Array([6]) }]
const EDITOR_STATE = new Uint8Array([7, 8, 9])

/** Two real yjs updates, typing `secret` then ` text`, as History Log entries: the timeline and obfuscation decode them */
function typedHistory(): HistoryEntry[] {
  const doc = new Y.Doc()
  const updates: Uint8Array<ArrayBuffer>[] = []
  doc.on('update', (update) => updates.push(new Uint8Array(update)))
  doc.getText('root').insert(0, 'secret')
  doc.getText('root').insert(6, ' text')
  return updates.map((content, index) => ({
    uuid: `t-${index}`,
    origin: 'sent',
    timestamp: 100 * (index + 1),
    authorAddress: 'a@example.com',
    content,
    acknowledged: true,
  }))
}

async function textOf(blob: Blob) {
  return new TextDecoder().decode(await blob.arrayBuffer())
}

function diagnostics(documentSize: number, documentUpdateCount: number): SessionDiagnostics {
  return { sdkVersion: version, entries: [], error: undefined, documentSize, documentUpdateCount }
}

function renderMenu({ baseUpdateCount = 3 } = {}) {
  const fake = createFakeSession({ status: { name: 'connected' }, delivery: 'pending', baseCommitId: 'commit-1' })
  fake.mocks.getBaseState.mockReturnValue({
    commitId: 'commit-1',
    updates: Array.from({ length: baseUpdateCount }, () => BASE_COMMIT.updates[0].decrypted!),
  })
  fake.mocks.getHistory.mockReturnValue(HISTORY)
  const session = Object.assign(fake.session, {
    config: { clientId: SESSION_CLIENT_ID },
    squash: vi.fn(async () => {}),
    exportDebugArtifacts: vi.fn(() => ({ baseCommit: BASE_COMMIT, sentOrReceived: [], outbox: [], buffer: BUFFER })),
    getDiagnostics: vi.fn(() => diagnostics(2_400_000, 42)),
    debug: { requestServerCommit: vi.fn(() => true), closeConnection: vi.fn((_code: number) => true) },
  })
  const editorInvoker = {
    getClientId: vi.fn(async () => EDITOR_CLIENT_ID),
    getYDocAsJSON: vi.fn(async () => ({ root: ['ydoc'] })),
    getCurrentEditorState: vi.fn(async () => ({ root: { type: 'root' } }) as never),
    getDocumentState: vi.fn(async () => EDITOR_STATE),
    toggleDebugTreeView: vi.fn(async () => {}),
    receiveMessage: vi.fn(async () => {}),
  }
  const client = {
    seedInitialCommit: vi.fn(async (_input: { nodeMeta: unknown; state: Uint8Array<ArrayBuffer> }) => ({
      commitId: 'seeded-commit',
    })),
  }
  const props: DocumentDebugMenuProps = {
    session,
    snapshot: session.getSnapshot(),
    editorInvoker,
    client,
  }
  const application = {
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  } as unknown as ApplicationProviderProps['application']
  render(<DocumentDebugMenu {...props} />, {
    wrapper: ({ children }) => <ApplicationProvider application={application}>{children}</ApplicationProvider>,
  })
  return { session, mocks: fake.mocks, editorInvoker, client, logger: application.logger }
}

async function open() {
  await userEvent.click(screen.getByTestId('debug-menu-button'))
}

async function filesOf(zip: Blob) {
  const { files } = await JSZip.loadAsync(zip)
  return Object.keys(files)
}

beforeAll(async () => {
  const { Api: CryptoApi } = await import('@protontech/crypto/proxy/endpoint/api.ts')
  CryptoApi.init({})
  CryptoProxy.setEndpoint(new CryptoApi(), (endpoint) => endpoint.clearKeyStore())
})

afterAll(() => CryptoProxy.releaseEndpoint())

describe('DocumentDebugMenu', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => {}) },
      configurable: true,
    })
  })
  afterEach(() => vi.clearAllMocks())

  test('opens from its button onto the diagnostics: both client ids, the base commit, status, delivery and SDK version', async () => {
    const { session } = renderMenu()
    expect(screen.queryByTestId('debug-menu')).not.toBeInTheDocument()

    await open()

    const diagnostics = screen.getByTestId('debug-diagnostics')
    await waitFor(() => expect(diagnostics).toHaveTextContent(`Editor client ID: ${EDITOR_CLIENT_ID}`))
    expect(diagnostics).toHaveTextContent(`Session client ID: ${SESSION_CLIENT_ID}`)
    expect(diagnostics).toHaveTextContent('Base commit: commit-1')
    expect(diagnostics).toHaveTextContent('Status: connected')
    expect(diagnostics).toHaveTextContent('Delivery: pending')
    expect(diagnostics).toHaveTextContent(`SDK version: ${version}`)
    expect(session.exportDebugArtifacts).not.toHaveBeenCalled()
    expect(session.getHistory).not.toHaveBeenCalled()
  })

  test("shows the document's size, against the size lock, and its document update count, read once each time it opens", async () => {
    const { session } = renderMenu()
    expect(session.getDiagnostics).not.toHaveBeenCalled()

    await open()

    const rows = screen.getByTestId('debug-diagnostics')
    expect(rows).toHaveTextContent('Document size: 2.29 MB (10.0% of the size lock)')
    expect(rows).toHaveTextContent('Document updates: 42')
    expect(session.getDiagnostics).toHaveBeenCalledTimes(1)

    session.getDiagnostics.mockReturnValue(diagnostics(12_000_000, 43))
    await userEvent.click(screen.getByRole('button', { name: 'Copy Y.Doc as JSON' }))
    expect(rows).toHaveTextContent('Document updates: 42')
    expect(session.getDiagnostics).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'Close menu' }))
    await open()

    const reopened = screen.getByTestId('debug-diagnostics')
    expect(reopened).toHaveTextContent('Document size: 11.44 MB (50.0% of the size lock)')
    expect(reopened).toHaveTextContent('Document updates: 43')
    expect(session.getDiagnostics).toHaveBeenCalledTimes(2)
  })

  test.each([
    ['Copy Y.Doc as JSON', JSON.stringify({ root: ['ydoc'] })],
    ['Copy Editor State as JSON', JSON.stringify({ root: { type: 'root' } })],
  ])('%s copies it to the clipboard', async (name, copied) => {
    renderMenu()
    await open()

    await userEvent.click(screen.getByRole('button', { name }))

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(copied))
  })

  test('Toggle Tree View toggles the editor tree view', async () => {
    const { editorInvoker } = renderMenu()
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Toggle Tree View' }))

    expect(editorInvoker.toggleDebugTreeView).toHaveBeenCalled()
  })

  test("Download Base Commit Updates exports the session's base commit only then, as /doc's zip", async () => {
    const { session } = renderMenu()
    await open()

    await userEvent.click(screen.getByRole('button', { name: /Download Base Commit Updates/ }))

    await waitFor(() =>
      expect(mockDownloadFile).toHaveBeenCalledWith(expect.any(Blob), 'document-all-updates-in-base-commit.zip'),
    )
    expect(session.exportDebugArtifacts).toHaveBeenCalledTimes(1)
    expect(await filesOf(mockDownloadFile.mock.lastCall![0])).toEqual(['100.bin'])
  })

  test("Download All Updates as ZIP reads the session's History Log and buffer only then, marking the edits the server hasn't acknowledged", async () => {
    const { session } = renderMenu()
    await open()
    expect(session.getHistory).not.toHaveBeenCalled()
    expect(session.exportDebugArtifacts).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: /Download All Updates as ZIP/ }))

    await waitFor(() => expect(mockDownloadFile).toHaveBeenCalledWith(expect.any(Blob), 'document-all-updates.zip'))
    expect(session.getHistory).toHaveBeenCalledTimes(1)
    expect(session.exportDebugArtifacts).toHaveBeenCalledTimes(1)
    // `sha1sum` of the bytes 01, 04, 05 and 06
    expect(await filesOf(mockDownloadFile.mock.lastCall![0])).toEqual([
      '100-bf8b4530d8d246dd74ac53a13471bba17941dff7.bin',
      '500-a42c6cf1de3abfdea9b95f34687cbbe92b9a7383.bin',
      '600-8dc00598417d4eb788a77ac6ccef3cb484905d8b-unacknowledged.bin',
      '700-2d0134ed3b9de132c720fe697b532b4c232ff9fe-buffered.bin',
    ])
  })

  test('Download Current State as ZIP downloads the logs', async () => {
    renderMenu()
    await open()

    await userEvent.click(screen.getByRole('button', { name: /Download Current State as ZIP/ }))

    await waitFor(() =>
      expect(mockDownloadFile).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^document-logs-.*\.zip$/)),
    )
  })

  test("Download YJS State as One Update downloads the editor's whole state as one yjs update, as /doc names it", async () => {
    const { editorInvoker } = renderMenu()
    await open()
    expect(editorInvoker.getDocumentState).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Download YJS State as One Update' }))

    await waitFor(() => expect(mockDownloadFile).toHaveBeenCalledWith(expect.any(Blob), 'yjs-state-as-update.bin'))
    const blob: Blob = mockDownloadFile.mock.lastCall![0]
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(EDITOR_STATE)
  })

  test("Download Update Metadata reads the History Log only then, and downloads /doc's update timeline without the document's text", async () => {
    const { session, mocks } = renderMenu()
    const history = typedHistory()
    mocks.getHistory.mockReturnValue(history)
    await open()
    expect(session.getHistory).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Download Update Metadata' }))

    await waitFor(() => expect(mockDownloadFile).toHaveBeenCalledWith(expect.any(Blob), 'update-timeline.json'))
    const text = await textOf(mockDownloadFile.mock.lastCall![0])
    expect(text).not.toContain('secret')
    const { entries } = JSON.parse(text)
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      timestamp: 100,
      authorAddress: 'a@example.com',
      size: history[0].content.byteLength,
      structCount: 1,
      structTypes: ['Item'],
      deleteSet: {},
      affectedParents: ['root'],
    })
    expect(entries[1].timestamp).toBe(200)
  })

  test('Download Obfuscated Updates zips the History Log and buffer as the plain zip names them, with the text replaced', async () => {
    const { session, mocks } = renderMenu()
    const history = typedHistory()
    mocks.getHistory.mockReturnValue(history)
    session.exportDebugArtifacts.mockReturnValue({
      baseCommit: BASE_COMMIT,
      sentOrReceived: [],
      outbox: [],
      buffer: [{ since: 700, content: history[1].content }],
    })
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Download Obfuscated Updates' }))

    await waitFor(() =>
      expect(mockDownloadFile).toHaveBeenCalledWith(expect.any(Blob), 'document-all-updates-obfuscated.zip'),
    )
    const { files } = await JSZip.loadAsync(mockDownloadFile.mock.lastCall![0])
    const names = Object.keys(files)
    expect(names).toHaveLength(3)
    expect(names[0]).toMatch(/^100-[0-9a-f]{40}\.bin$/)
    expect(names[2]).toMatch(/^700-[0-9a-f]{40}-buffered\.bin$/)
    const doc = new Y.Doc()
    for (const name of names.slice(0, 2)) {
      Y.applyUpdate(doc, await files[name].async('uint8array'))
    }
    expect(doc.getText('root').toString()).toHaveLength('secret text'.length)
    expect(doc.getText('root').toString()).not.toContain('secret')
  })

  test("Create Initial Commit seeds the editor's state as the document's first commit, and says to reload", async () => {
    const { client, logger } = renderMenu()
    let finish = () => {}
    client.seedInitialCommit.mockReturnValue(
      new Promise((resolve) => (finish = () => resolve({ commitId: 'seeded-commit' }))),
    )
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Create Initial Commit' }))

    await waitFor(() => expect(screen.getByTestId('seed-result')).toHaveTextContent('Creating the initial commit…'))
    expect(screen.getByRole('button', { name: 'Create Initial Commit' })).toBeDisabled()
    await act(async () => finish())
    expect(screen.getByTestId('seed-result')).toHaveTextContent('Created commit seeded-commit: reload to open it')
    expect(client.seedInitialCommit).toHaveBeenCalledWith({
      nodeMeta: { volumeId: 'VOLUME', linkId: 'LINK' },
      state: EDITOR_STATE,
    })
    expect(logger.info).toHaveBeenCalledWith('Debug menu seeded an initial commit', { commitId: 'seeded-commit' })
  })

  test.each([
    [
      'the document already has a commit',
      new DocsApiError('seedInitialCommit', 422, 250003),
      'Not created: the document already has a commit',
    ],
    [
      'the Docs API never answered',
      new DocsApiError('seedInitialCommit', undefined),
      'No response: the commit may have been created, reload or try again',
    ],
    [
      'the state is too large',
      new SeedError('stateTooLarge', { attemptedBytes: 2, limitBytes: 1 }),
      'Create Initial Commit failed: stateTooLarge',
    ],
  ])('Create Initial Commit says so when %s', async (_, error, shown) => {
    const { client } = renderMenu()
    client.seedInitialCommit.mockRejectedValue(error)
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Create Initial Commit' }))

    await waitFor(() => expect(screen.getByTestId('seed-result')).toHaveTextContent(shown))
    expect(screen.getByRole('button', { name: 'Create Initial Commit' })).toBeEnabled()
  })

  test('Commit Document with RTS asks RTS to commit through the session, and says where RTS acts on it', async () => {
    const { session, logger } = renderMenu()
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Commit Document with RTS' }))

    expect(session.debug.requestServerCommit).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('commit-with-rts-result')).toHaveTextContent(
      'Commit requested: RTS acts on it only on internal environments, within minutes',
    )
    expect(logger.info).toHaveBeenCalledWith('Debug menu requested a commit from RTS', { sent: true })
  })

  test('Commit Document with RTS says it sent nothing when the session is not connected', async () => {
    const { session } = renderMenu()
    session.debug.requestServerCommit.mockReturnValue(false)
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Commit Document with RTS' }))

    expect(screen.getByTestId('commit-with-rts-result')).toHaveTextContent('Not sent: the session is not connected')
  })

  test("Close Connection closes with /doc's default code, 1000, as if RTS had closed it", async () => {
    const { session, logger } = renderMenu()
    await open()

    expect(screen.getByTestId('close-code')).toHaveValue(1000)
    await userEvent.click(screen.getByRole('button', { name: 'Close Connection' }))

    expect(session.debug.closeConnection).toHaveBeenCalledWith(1000)
    expect(screen.getByTestId('close-connection-result')).toHaveTextContent('Closed as if RTS closed it with 1000')
    expect(logger.info).toHaveBeenCalledWith('Debug menu closed the connection', { code: 1000, closed: true })
  })

  test('Close Connection closes with the code typed, any number, browser-reserved ones too', async () => {
    const { session } = renderMenu()
    await open()

    await userEvent.clear(screen.getByTestId('close-code'))
    await userEvent.type(screen.getByTestId('close-code'), '1006')
    await userEvent.click(screen.getByRole('button', { name: 'Close Connection' }))

    expect(session.debug.closeConnection).toHaveBeenCalledWith(1006)
    expect(screen.getByTestId('close-connection-result')).toHaveTextContent('Closed as if RTS closed it with 1006')
  })

  test('Close Connection is disabled until the code is a whole number', async () => {
    renderMenu()
    await open()

    await userEvent.clear(screen.getByTestId('close-code'))
    expect(screen.getByRole('button', { name: 'Close Connection' })).toBeDisabled()
    await userEvent.type(screen.getByTestId('close-code'), '3000.5')
    expect(screen.getByRole('button', { name: 'Close Connection' })).toBeDisabled()
    await userEvent.clear(screen.getByTestId('close-code'))
    await userEvent.type(screen.getByTestId('close-code'), '3009')
    expect(screen.getByRole('button', { name: 'Close Connection' })).toBeEnabled()
  })

  test('Close Connection says it closed nothing when the session is not connected', async () => {
    const { session } = renderMenu()
    session.debug.closeConnection.mockReturnValue(false)
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Close Connection' }))

    expect(screen.getByTestId('close-connection-result')).toHaveTextContent('Not closed: the session is not connected')
  })

  test('Create Initial Commit says it failed, and logs why, for any other error', async () => {
    const { client, logger } = renderMenu()
    const error = new DocsApiError('seedInitialCommit', 500)
    client.seedInitialCommit.mockRejectedValue(error)
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Create Initial Commit' }))

    await waitFor(() =>
      expect(screen.getByTestId('seed-result')).toHaveTextContent(
        'Create Initial Commit failed: unexpected error, see the logs',
      ),
    )
    expect(logger.error).toHaveBeenCalledWith('Debug menu seed failed', error)
  })

  test('Squash now squashes, and says so once done', async () => {
    const { session } = renderMenu()
    let finishSquash = () => {}
    session.squash.mockReturnValue(new Promise<void>((resolve) => (finishSquash = resolve)))
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Squash now' }))

    expect(screen.getByRole('button', { name: 'Squash now' })).toBeDisabled()
    expect(screen.getByTestId('squash-result')).toHaveTextContent('Squashing…')
    await act(async () => finishSquash())
    expect(screen.getByTestId('squash-result')).toHaveTextContent('Squashed')
    expect(session.squash).toHaveBeenCalledTimes(1)
  })

  test.each([0, 1, 2])(
    'Squash now says there was nothing to squash when the base commit has %i updates, which the SDK leaves as they are',
    async (baseUpdateCount) => {
      const { session } = renderMenu({ baseUpdateCount })
      await open()

      await userEvent.click(screen.getByRole('button', { name: 'Squash now' }))

      await waitFor(() =>
        expect(screen.getByTestId('squash-result')).toHaveTextContent(
          `Nothing to squash: the base commit has ${baseUpdateCount} updates`,
        ),
      )
      expect(session.squash).toHaveBeenCalledTimes(1)
    },
  )

  test.each<SquashErrorReason>([
    'unreadableUpdatePresent',
    'alreadyInProgress',
    'lockUnavailable',
    'lockExpired',
    'commitNotFound',
    'requestFailed',
  ])('Squash now shows the SquashError reason %s', async (reason) => {
    const { session } = renderMenu()
    session.squash.mockRejectedValue(new SquashError(reason))
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Squash now' }))

    await waitFor(() => expect(screen.getByTestId('squash-result')).toHaveTextContent(`Squash failed: ${reason}`))
    expect(screen.getByRole('button', { name: 'Squash now' })).toBeEnabled()
  })

  test('Squash now says it failed, and logs why, for any other error', async () => {
    const { session, logger } = renderMenu()
    const error = new Error('No signMessage')
    session.squash.mockImplementation(() => {
      throw error
    })
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Squash now' }))

    await waitFor(() => expect(screen.getByTestId('squash-result')).toHaveTextContent('Squash failed'))
    expect(logger.error).toHaveBeenCalledWith('Debug menu squash failed', error)
  })

  test.each(['collapsed', 'unchanged'] as const)(
    'Collapse base commit collapses, logs it, says %s once done, and reloads nothing',
    async (result) => {
      const { session, logger } = renderMenu()
      let finish = () => {}
      vi.mocked(session.collapseBaseCommit).mockReturnValue(
        new Promise<'collapsed' | 'unchanged'>((resolve) => (finish = () => resolve(result))),
      )
      await open()

      await userEvent.click(screen.getByRole('button', { name: 'Collapse base commit' }))

      expect(screen.getByRole('button', { name: 'Collapse base commit' })).toBeDisabled()
      expect(screen.getByTestId('collapse-result')).toHaveTextContent('Collapsing…')
      await act(async () => finish())
      expect(screen.getByTestId('collapse-result')).toHaveTextContent(
        result === 'collapsed'
          ? 'Collapsed: reload to open the collapsed commit'
          : 'Unchanged: the collapsed commit would be no smaller',
      )
      expect(session.collapseBaseCommit).toHaveBeenCalledTimes(1)
      expect(logger.info).toHaveBeenCalledWith('Debug menu collapse done', { result })
    },
  )

  test.each<SquashErrorReason>(['wouldStayOverLimit', 'lockUnavailable', 'signatureCheckDeclined'])(
    'Collapse base commit shows and logs the SquashError reason %s',
    async (reason) => {
      const { session, logger } = renderMenu()
      vi.mocked(session.collapseBaseCommit).mockRejectedValue(new SquashError(reason))
      await open()

      await userEvent.click(screen.getByRole('button', { name: 'Collapse base commit' }))

      await waitFor(() => expect(screen.getByTestId('collapse-result')).toHaveTextContent(`Collapse failed: ${reason}`))
      expect(logger.warn).toHaveBeenCalledWith('Debug menu collapse failed', { reason })
      expect(screen.getByRole('button', { name: 'Collapse base commit' })).toBeEnabled()
    },
  )

  test('Collapse base commit says it failed, and logs why, for any other error', async () => {
    const { session, logger } = renderMenu()
    const error = new Error('No verifySignature')
    vi.mocked(session.collapseBaseCommit).mockRejectedValue(error)
    await open()

    await userEvent.click(screen.getByRole('button', { name: 'Collapse base commit' }))

    await waitFor(() => expect(screen.getByTestId('collapse-result')).toHaveTextContent('Collapse failed'))
    expect(logger.error).toHaveBeenCalledWith('Debug menu collapse failed', error)
    expect(session.collapseBaseCommit).toHaveBeenCalledTimes(1)
  })

  test('the Update Replay Tool applies the updates of a downloaded zip to the editor, and sends them through the session when asked', async () => {
    const { editorInvoker, mocks } = renderMenu()
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Open Update Replay Tool' }))
    const zip = new JSZip()
    zip.file('200-b.bin', new Uint8Array([2]))
    zip.file('100-a.bin', new Uint8Array([1]))
    const file = new File([await zip.generateAsync({ type: 'blob' })], 'all-updates.zip', { type: 'application/zip' })

    await userEvent.upload(await screen.findByTestId('replay-updates-input'), file)
    await screen.findByText('Applied: 0 / 2')
    await userEvent.click(screen.getByRole('button', { name: 'Apply next update' }))
    await screen.findByText('Applied: 1 / 2')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Persist applied updates' }))
    await userEvent.click(screen.getByRole('button', { name: 'Apply next update' }))
    await screen.findByText('Applied: 2 / 2')

    expect(editorInvoker.receiveMessage.mock.calls).toEqual([
      [{ type: { wrapper: 'du' }, content: new Uint8Array([1]) }],
      [{ type: { wrapper: 'du' }, content: new Uint8Array([2]) }],
    ])
    expect(mocks.sendUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.sendUpdate).toHaveBeenCalledWith(new Uint8Array([2]))
    expect(screen.getByRole('button', { name: 'Apply next update' })).toBeDisabled()
  })

  test('the Update Replay Tool counts and persists only what it applied before a failure, and logs the failure', async () => {
    const { editorInvoker, mocks, logger } = renderMenu()
    const failure = new Error('Editor did not answer receiveMessage')
    editorInvoker.receiveMessage.mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure)
    await open()
    await userEvent.click(screen.getByRole('button', { name: 'Open Update Replay Tool' }))
    const zip = new JSZip()
    ;[1, 2, 3].forEach((byte) => zip.file(`${byte}00-x.bin`, new Uint8Array([byte])))
    const file = new File([await zip.generateAsync({ type: 'blob' })], 'all-updates.zip', { type: 'application/zip' })
    await userEvent.upload(await screen.findByTestId('replay-updates-input'), file)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Persist applied updates' }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Apply multiple:' }), { target: { value: '3' } })

    await userEvent.click(screen.getByRole('button', { name: 'Apply 3 updates' }))

    await screen.findByText('Applied: 1 / 3')
    expect(mocks.sendUpdate).toHaveBeenCalledTimes(1)
    expect(mocks.sendUpdate).toHaveBeenCalledWith(new Uint8Array([1]))
    expect(logger.error).toHaveBeenCalledWith('Update Replay Tool failed to apply an update', failure)
    expect(screen.getByRole('button', { name: 'Apply next update' })).toBeEnabled()
  })

  test('Minimize hides the menu and keeps the Update Replay Tool open, with what it applied, until the menu closes', async () => {
    renderMenu()
    await open()
    expect(screen.queryByRole('button', { name: 'Minimize menu' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Open Update Replay Tool' }))
    const zip = new JSZip()
    zip.file('100-a.bin', new Uint8Array([1]))
    zip.file('200-b.bin', new Uint8Array([2]))
    const file = new File([await zip.generateAsync({ type: 'blob' })], 'all-updates.zip', { type: 'application/zip' })
    await userEvent.upload(await screen.findByTestId('replay-updates-input'), file)
    await userEvent.click(screen.getByRole('button', { name: 'Apply next update' }))
    await screen.findByText('Applied: 1 / 2')

    await userEvent.click(screen.getByRole('button', { name: 'Minimize menu' }))

    expect(screen.queryByTestId('debug-menu')).not.toBeInTheDocument()
    expect(screen.getByText('Applied: 1 / 2')).toBeInTheDocument()

    await userEvent.click(screen.getByTestId('debug-menu-button'))
    expect(screen.getByTestId('debug-menu')).toBeInTheDocument()
    expect(screen.getByText('Applied: 1 / 2')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Close menu' }))
    expect(screen.queryByTestId('debug-menu')).not.toBeInTheDocument()
    expect(screen.queryByTestId('update-replay-tool')).not.toBeInTheDocument()
  })
})

describe('DocumentDebugMenu: the Engine setting', () => {
  const reload = vi.fn()

  beforeEach(() => {
    vi.mocked(isEngineOverrideHonoured).mockReturnValue(true)
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v1', reason: 'flag' })
    vi.mocked(getPickedDefaultEngine).mockReturnValue('v1')
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    reload.mockClear()
    localStorage.removeItem('docs-engine')
  })

  test("shows Default, with the flag's engine for this load, where the override is honoured", async () => {
    renderMenu()
    await open()

    const select = screen.getByRole('combobox', { name: 'Engine' })
    expect(select).toHaveValue('default')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Default (v1)',
      'docs-core (v0)',
      'realtime-sdk (v1)',
    ])
  })

  test('docs-core (v0) stores docs-engine v0 and reloads, so the document opens on v0', async () => {
    renderMenu()
    await open()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Engine' }), 'docs-core (v0)')

    expect(localStorage.getItem('docs-engine')).toBe('v0')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('shows the stored override, and Default clears it and reloads', async () => {
    localStorage.setItem('docs-engine', 'v1')
    vi.mocked(getPickedEngine).mockReturnValue({ engine: 'v1', reason: 'override' })
    vi.mocked(getPickedDefaultEngine).mockReturnValue('v0')
    renderMenu()
    await open()

    const select = screen.getByRole('combobox', { name: 'Engine' })
    expect(select).toHaveValue('v1')
    await userEvent.selectOptions(select, 'Default (v0)')

    expect(localStorage.getItem('docs-engine')).toBeNull()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('is not there on beta or live, where the override is ignored', async () => {
    vi.mocked(isEngineOverrideHonoured).mockReturnValue(false)
    renderMenu()
    await open()

    expect(screen.getByTestId('debug-menu')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Engine' })).not.toBeInTheDocument()
  })
})
