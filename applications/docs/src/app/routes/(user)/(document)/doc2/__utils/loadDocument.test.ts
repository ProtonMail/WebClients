import { waitFor } from '@testing-library/react'

import { AnonymousUserEmail } from '@proton/docs-shared/AnonymousUser'
import { BroadcastSource } from '@proton/docs-shared/Bridge/BroadcastSource'
import { MemberRole, ValidationError, generateNodeUid } from '@proton/drive/sdk'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { addSentryBreadcrumb, captureInitiativeMessage } from '@proton/shared/lib/helpers/sentry'
import { PROTON_DOCS_DOCUMENT_MIMETYPE } from '@proton/shared/lib/helpers/mimetype'
import { DocsApiError, DocsApiErrorCode } from '@proton-docs/realtime-sdk'
import type { Participant, SessionSnapshot } from '@proton-docs/realtime-sdk'

import type { FallbackFrameWait } from '~/utils/engineFallback'

import type { ClientHandler } from './createClientHandler'
import { createFakePublicSession, createFakeSession, fakeThread } from './createFakeSession'
import {
  EDITOR_FRAME_LOADED_READY_TIMEOUT_MS,
  EDITOR_FRAME_READY_TIMEOUT_MS,
  type LoaderDeps,
  type LoaderStatus,
  type PrivateLoaderDeps,
  type LoaderStep,
  loadDocument,
} from './loadDocument'
import { DocsLoadMark } from './loadMarks'
import { docsLoadMarks, withNodePerformance } from './loadMarksTesting'
import { reportLoadTime } from './reportLoadTime'
import { createFrameLoads } from './useDocumentLoader'
import { countUnreadableUpdate } from './useSessionTelemetry'

vi.mock('./useSessionTelemetry', () => ({ countUnreadableUpdate: vi.fn() }))
vi.mock('./reportLoadTime', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  reportLoadTime: vi.fn(),
}))
vi.mock('@proton/shared/lib/helpers/sentry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  addSentryBreadcrumb: vi.fn(),
  captureInitiativeMessage: vi.fn(),
}))

vi.mock('@proton/shared/lib/env', async () => ({
  ...(await vi.importActual('@proton/shared/lib/env')),
  isDevOrBlack: vi.fn(() => false),
}))

/** Every call doc2 makes to the editor, in order */
const mockEditorCalls: string[] = []
let mockClientHandler: ClientHandler
const mockDestroyBridge = vi.fn()
const mockBridgeBuilt = vi.fn()
const mockEditor = {
  receiveMessage: vi.fn(async ({ content, origin }: { content: Uint8Array<ArrayBuffer>; origin?: unknown }) => {
    mockEditorCalls.push(`receiveMessage:${content[0]}${origin === undefined ? '' : ':base'}`)
  }),
  initializeEditor: vi.fn(async (_id: string, _address: string, role: string) => {
    mockEditorCalls.push(`initializeEditor:${role}`)
  }),
  showEditor: vi.fn(async () => {
    mockEditorCalls.push('showEditor')
  }),
  changeLockedState: vi.fn(async (locked: boolean) => {
    mockEditorCalls.push(locked ? 'lock' : 'unlock')
  }),
  broadcastPresenceState: vi.fn(async () => {}),
  handleCommentsChange: vi.fn(async () => {}),
}
vi.mock('./ClientEditorBridge', () => ({
  ClientEditorBridge: vi.fn().mockImplementation(function (_frame: unknown, clientHandler: ClientHandler) {
    mockBridgeBuilt()
    mockClientHandler = clientHandler
    return { editorInvoker: mockEditor, destroy: mockDestroyBridge }
  }),
}))

const NODE_UID = generateNodeUid('VOLUME', 'LINK')
const BASE_UPDATES = [1, 2]
const ROLES = { Admin: MemberRole.Admin, Editor: MemberRole.Editor, Viewer: MemberRole.Viewer }
/** A public link's visitor's, but a signed-in viewer's, who checks for an invite after the node step */
const PUBLIC_STEPS: LoaderStep[] = [
  'node',
  'bootstrap',
  'frame',
  'baseState',
  'catchUp',
  'initialize',
  'show',
  'settle',
]
/** A member's open accepts a pending invite first */
const STEPS: LoaderStep[] = ['invite', ...PUBLIC_STEPS]

function hierarchy(role: keyof typeof ROLES, node: object = {}) {
  return [
    { uid: 'ROOT', directRole: MemberRole.Inherited },
    { uid: NODE_UID, mediaType: PROTON_DOCS_DOCUMENT_MIMETYPE, directRole: ROLES[role], ...node },
  ]
}

function update(firstByte: number) {
  return {
    content: new Uint8Array([firstByte]),
    authorAddress: 'author@example.com',
    timestamp: 0,
    signature: new Uint8Array(),
    aad: '',
  }
}

/** `count` users, one client each, the user's own first */
function users(count: number): Participant[] {
  return Array.from({ length: count }, (_, user) => ({
    id: user,
    isSelf: user === 0,
    state: { name: `user ${user}`, anchorPos: null, focusPos: null, awarenessData: { userId: `user-${user}` } },
    lastSeenAt: 0,
  }))
}

/** The user's pending invitations: `find` answers the invitation's UID, none by default, and `accept` accepts it */
function fakeInvites({
  find = async () => [],
  accept = async () => {},
}: { find?: () => Promise<string[]>; accept?: () => Promise<void> } = {}) {
  return { find: vi.fn(find), accept: vi.fn(accept) }
}

/**
 * Starts a load with fakes: a session that catches up only when told, a frame given by hand unless `frameReady`, and
 * every status the run dispatches recorded
 */
function startLoad({
  role = 'Editor',
  frameReady = true,
  readHierarchy = async () => hierarchy(role),
  invites = fakeInvites(),
  inviteJustAccepted,
}: {
  role?: keyof typeof ROLES
  frameReady?: boolean
  readHierarchy?: () => Promise<unknown>
  /** The user's pending invitations, none by default */
  invites?: ReturnType<typeof fakeInvites>
  /** A public link accepted an invite and redirected here */
  inviteJustAccepted?: boolean
} = {}) {
  const fake = createFakeSession()
  fake.mocks.getBaseState.mockReturnValue({ commitId: 'commit-1', updates: BASE_UPDATES.map(update) })
  const drive = { getNodeHierarchy: vi.fn((_uid: string) => readHierarchy()) }
  const prefetch = {
    nodeMeta: { volumeId: 'VOLUME', linkId: 'LINK' },
    confirm: vi.fn(),
    end: vi.fn(() => ({ reads: 3, served: 3 })),
  }
  const client = {
    createSession: vi.fn((_config: unknown) => fake.session),
    prefetchBootstrap: vi.fn((_nodeMeta: unknown) => prefetch),
  }
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  const sendEditorBasics = vi.fn(() => {
    mockEditorCalls.push('basics')
  })
  const deps = {
    client,
    drive,
    nodeMeta: { volumeId: 'VOLUME', linkId: 'LINK' },
    logger,
    appVersion: '1.2.3',
    sendEditorBasics,
    getDocumentName: () => 'Plans',
    invitations: invites,
    takeInviteJustAccepted: () => inviteJustAccepted ?? false,
    bridgeHandlers: {
      isFlagEnabled: () => false,
      onWordCount: vi.fn(),
      showModal: vi.fn(),
      onFileMenuAction: vi.fn(),
      onPresenceUpdate: vi.fn(),
      fetchExternalImageAsBase64: vi.fn(),
      logger,
    },
  } as unknown as PrivateLoaderDeps
  let giveFrame: () => void = () => {}
  const frame = new Promise<HTMLIFrameElement>(
    (resolve) => (giveFrame = () => resolve(document.createElement('iframe'))),
  )
  if (frameReady) {
    giveFrame()
  }
  const frameLoads = createFrameLoads()
  const statuses: LoaderStatus[] = []
  const controller = new AbortController()
  const done = loadDocument(deps, {
    frame,
    frameLoads,
    dispatch: (status) => statuses.push(status),
    signal: controller.signal,
  })

  return {
    fake,
    drive,
    client,
    prefetch,
    logger,
    deps,
    statuses,
    controller,
    done,
    giveFrame,
    loadFrame: frameLoads.loaded,
    latest: () => statuses.at(-1)!,
    steps: () => statuses.flatMap((status) => ('step' in status ? [status.step] : [])),
    catchUp: () => fake.setSnapshot({ status: { name: 'connected' }, caughtUp: true }),
    render: () => mockClientHandler.updateFrameSize(480),
  }
}

/** Starts a load and takes it to the Reveal Point */
async function startRevealed(options?: Parameters<typeof startLoad>[0]) {
  const load = startLoad(options)
  await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
  load.catchUp()
  await waitFor(() => expect(mockEditor.changeLockedState).toHaveBeenCalled())
  load.render()
  await waitFor(() => expect(load.latest().name).toBe('revealed'))
  mockEditorCalls.length = 0
  return load
}

/** Has the editor hold its answer to every next lock call until the test answers it */
function holdLockAnswers() {
  const answers: (() => void)[] = []
  mockEditor.changeLockedState.mockImplementation(async (locked: boolean) => {
    mockEditorCalls.push(locked ? 'lock' : 'unlock')
    await new Promise<void>((resolve) => answers.push(resolve))
  })
  return answers
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('loadDocument', () => {
  afterEach(() => {
    mockEditorCalls.length = 0
    vi.clearAllMocks()
    mockEditor.changeLockedState.mockImplementation(async (locked: boolean) => {
      mockEditorCalls.push(locked ? 'lock' : 'unlock')
    })
    mockEditor.receiveMessage.mockImplementation(async ({ content, origin }) => {
      mockEditorCalls.push(`receiveMessage:${content[0]}${origin === undefined ? '' : ':base'}`)
    })
    vi.useRealTimers()
  })

  test('runs the steps in order, each once, and reveals the document', async () => {
    const load = startLoad()
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
    load.fake.emit('update', update(3))
    load.catchUp()
    await waitFor(() => expect(mockEditorCalls).toContain('unlock'))

    expect(load.latest()).toMatchObject({ name: 'loading', step: 'settle' })

    load.render()
    await waitFor(() => expect(load.latest().name).toBe('revealed'))

    expect([...new Set(load.steps())]).toEqual(STEPS)
    expect(mockEditorCalls).toEqual([
      'receiveMessage:1:base',
      'receiveMessage:2:base',
      'receiveMessage:3',
      'basics',
      'initializeEditor:Editor',
      'showEditor',
      'unlock',
    ])
    expect(load.latest()).toEqual({
      name: 'revealed',
      node: expect.objectContaining({ uid: NODE_UID }),
      role: 'Editor',
      session: load.fake.session,
      editorInvoker: mockEditor,
      editRefused: false,
    })
    expect(load.drive.getNodeHierarchy).toHaveBeenCalledTimes(1)
    expect(load.drive.getNodeHierarchy).toHaveBeenCalledWith(NODE_UID)
    expect(load.client.createSession).toHaveBeenCalledWith({
      documentType: 'doc',
      nodeMeta: { volumeId: 'VOLUME', linkId: 'LINK' },
      prefetch: load.prefetch,
      comments: { getDocumentNameForEmails: load.deps.getDocumentName },
    })
    expect(mockBridgeBuilt).toHaveBeenCalledTimes(1)
    expect(mockEditor.broadcastPresenceState).toHaveBeenCalled()
  })

  test('hands the page the node and role, then the session, then the editor once it holds the base state', async () => {
    const load = startLoad()
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

    const at = (step: LoaderStep) => load.statuses.find((status) => 'step' in status && status.step === step)
    expect(at('node')).toMatchObject({ node: undefined, session: undefined })
    expect(at('bootstrap')).toMatchObject({ node: { uid: NODE_UID }, role: 'Editor', session: undefined })
    expect(at('frame')).toMatchObject({ session: load.fake.session, editorInvoker: undefined })
    expect(at('baseState')).toMatchObject({ editorInvoker: undefined })
    expect(at('catchUp')).toMatchObject({ editorInvoker: mockEditor })
  })

  describe("the bootstrap's prefetch", () => {
    test('are prefetched and confirmed once the invite step is done, beside the node step, and the prefetch ends when the bootstrap does', async () => {
      let readNode: () => void = () => {}
      let bootstrap: () => void = () => {}
      const load = startLoad({
        readHierarchy: () => new Promise((resolve) => (readNode = () => resolve(hierarchy('Editor')))),
      })
      load.fake.mocks.bootstrap.mockReturnValueOnce(
        new Promise((resolve) => (bootstrap = () => resolve(load.fake.session))),
      )
      await waitFor(() => expect(load.steps()).toContain('node'))

      expect(load.client.prefetchBootstrap).toHaveBeenCalledWith({ volumeId: 'VOLUME', linkId: 'LINK' })
      expect(load.drive.getNodeHierarchy).toHaveBeenCalled()
      expect(load.prefetch.confirm).toHaveBeenCalledTimes(1)

      readNode()
      await waitFor(() => expect(load.client.createSession).toHaveBeenCalled())
      expect(load.prefetch.end).not.toHaveBeenCalled()

      bootstrap()
      await waitFor(() => expect(load.steps()).toContain('frame'))
      expect(load.prefetch.end).toHaveBeenCalledTimes(1)
      expect(load.client.prefetchBootstrap).toHaveBeenCalledTimes(1)
      expect(load.client.createSession).toHaveBeenCalledWith(expect.objectContaining({ prefetch: load.prefetch }))
    })

    test.each<[string, Parameters<typeof startLoad>[0]]>([
      ['trashed', { readHierarchy: async () => hierarchy('Admin', { trashTime: new Date() }) }],
      ['unsupported', { readHierarchy: async () => hierarchy('Editor', { mediaType: 'application/pdf' }) }],
      ['unreadable by Drive', { readHierarchy: () => Promise.reject(new Error('Boom')) }],
    ])('end with a node that is %s', async (_, options) => {
      const load = startLoad(options)

      await load.done

      expect(load.prefetch.end).toHaveBeenCalledTimes(1)
    })

    test('end with a bootstrap that fails', async () => {
      const load = startLoad()
      load.fake.mocks.bootstrap.mockRejectedValueOnce(new Error('Boom'))

      await load.done

      expect(load.prefetch.end).toHaveBeenCalledTimes(1)
    })

    test.each<LoaderStep>(['node', 'bootstrap'])('end with an abort in the %s step', async (step) => {
      const load = startLoad(step === 'node' ? { readHierarchy: () => new Promise(() => {}) } : {})
      load.fake.mocks.bootstrap.mockReturnValueOnce(new Promise(() => {}))
      await waitFor(() => expect(load.latest()).toMatchObject({ step }))

      load.controller.abort()
      await load.done

      expect(load.prefetch.end).toHaveBeenCalledTimes(1)
    })
  })

  test.each<keyof typeof ROLES>(['Admin', 'Editor'])('turns comments on for a %s', async (role) => {
    const load = startLoad({ role })

    await waitFor(() =>
      expect(load.client.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ comments: { getDocumentNameForEmails: load.deps.getDocumentName } }),
      ),
    )
  })

  test('tells the editor of comment changes only once it is initialized, as it throws on a call before', async () => {
    const load = startLoad()
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

    load.fake.setComments({ threads: [fakeThread()] })
    expect(mockEditor.handleCommentsChange).not.toHaveBeenCalled()

    load.catchUp()
    await waitFor(() => expect(mockEditorCalls).toContain('initializeEditor:Editor'))
    await waitFor(() => expect(mockEditor.showEditor).toHaveBeenCalled())
    load.fake.setComments({ threads: [fakeThread({ unread: true })] })

    expect(mockEditor.handleCommentsChange).toHaveBeenCalledTimes(1)
  })

  test('turns comments off for a viewer', async () => {
    const load = startLoad({ role: 'Viewer' })

    await waitFor(() => expect(load.client.createSession).toHaveBeenCalled())
    expect(load.client.createSession).toHaveBeenCalledWith(expect.not.objectContaining({ comments: expect.anything() }))
  })

  test('squashes at 50 document updates on dev and black, as /doc does', async () => {
    vi.mocked(isDevOrBlack).mockReturnValueOnce(true)
    const load = startLoad()

    await waitFor(() =>
      expect(load.client.createSession).toHaveBeenCalledWith(expect.objectContaining({ commitDuLimit: 50 })),
    )
  })

  describe('the editor frame', () => {
    test.each([
      ['before its step', 'before'],
      ['during its step', 'during'],
    ])('arriving %s, is awaited by the frame step only', async (_, when) => {
      const load = startLoad({ frameReady: when === 'before' })
      await waitFor(() => expect(load.steps()).toContain('frame'))
      await flush()

      expect(mockBridgeBuilt).toHaveBeenCalledTimes(when === 'before' ? 1 : 0)

      load.giveFrame()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      expect(mockBridgeBuilt).toHaveBeenCalledTimes(1)
    })

    test('arriving after the bootstrap step started waits for it, and the session first', async () => {
      let bootstrap: () => void = () => {}
      const load = startLoad({ frameReady: false })
      load.fake.mocks.bootstrap.mockReturnValueOnce(
        new Promise((resolve) => (bootstrap = () => resolve(load.fake.session))),
      )
      await waitFor(() => expect(load.steps()).toContain('bootstrap'))
      load.giveFrame()
      await flush()

      expect(mockBridgeBuilt).not.toHaveBeenCalled()

      bootstrap()
      await waitFor(() => expect(mockBridgeBuilt).toHaveBeenCalledTimes(1))
    })

    test('aborted while waiting for it, builds no bridge on a frame that arrives afterwards', async () => {
      const load = startLoad({ frameReady: false })
      await waitFor(() => expect(load.steps()).toContain('frame'))

      load.controller.abort()
      load.giveFrame()
      await load.done
      await flush()

      expect(mockBridgeBuilt).not.toHaveBeenCalled()
      expect(load.fake.mocks.disconnect).toHaveBeenCalledTimes(1)
    })

    test(`fails the editor when it is not there within ${EDITOR_FRAME_READY_TIMEOUT_MS} ms of its step`, async () => {
      vi.useFakeTimers()
      const load = startLoad({ frameReady: false })
      await vi.advanceTimersByTimeAsync(0)
      expect(load.steps()).toContain('frame')

      await vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS)

      expect(load.latest()).toEqual({
        name: 'failed',
        reason: 'editorFailed',
        session: load.fake.session,
        frameWait: { rule: 'cap', hidden: false },
      })
      expect(load.logger.error).toHaveBeenCalledWith(
        'Document load step failed',
        expect.objectContaining({ step: 'frame' }),
        expect.any(Error),
      )
    })

    describe(`once the frame loaded, gives it ${EDITOR_FRAME_LOADED_READY_TIMEOUT_MS} ms to be ready`, () => {
      const SILENT_AFTER_LOAD = `Editor frame was not ready within ${EDITOR_FRAME_LOADED_READY_TIMEOUT_MS} ms of loading`

      /** Starts a load whose frame isn't ready, and takes it into the frame step */
      async function inFrameStep() {
        vi.useFakeTimers()
        const load = startLoad({ frameReady: false })
        await vi.advanceTimersByTimeAsync(0)
        expect(load.steps()).toContain('frame')
        return load
      }

      function expectFrameFailed(
        load: ReturnType<typeof startLoad>,
        message: string,
        frameWait: FallbackFrameWait = {
          rule: 'loaded',
          sinceLoadMs: EDITOR_FRAME_LOADED_READY_TIMEOUT_MS,
          hidden: false,
        },
      ) {
        expect(load.latest()).toEqual({ name: 'failed', reason: 'editorFailed', session: load.fake.session, frameWait })
        expect(load.logger.error).toHaveBeenCalledWith(
          'Document load step failed',
          expect.objectContaining({ step: 'frame' }),
          expect.objectContaining({ message }),
        )
      }

      test('fails the editor when a frame that loaded during the step says nothing', async () => {
        const load = await inFrameStep()
        await vi.advanceTimersByTimeAsync(1_000)
        load.loadFrame()

        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS - 1)
        expect(load.latest()).toMatchObject({ name: 'loading', step: 'frame' })

        await vi.advanceTimersByTimeAsync(1)
        expectFrameFailed(load, SILENT_AFTER_LOAD)
      })

      test('counts from a load before the step, not from the step', async () => {
        vi.useFakeTimers()
        let bootstrap: () => void = () => {}
        const load = startLoad({ frameReady: false })
        load.fake.mocks.bootstrap.mockReturnValueOnce(
          new Promise((resolve) => (bootstrap = () => resolve(load.fake.session))),
        )
        await vi.advanceTimersByTimeAsync(0)
        expect(load.steps()).toContain('bootstrap')
        load.loadFrame()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS - 1_000)

        bootstrap()
        await vi.advanceTimersByTimeAsync(999)
        expect(load.latest()).toMatchObject({ name: 'loading', step: 'frame' })

        await vi.advanceTimersByTimeAsync(1)
        expectFrameFailed(load, SILENT_AFTER_LOAD)
      })

      test('waits again from each new load, as when the frame reloads itself', async () => {
        const load = await inFrameStep()
        load.loadFrame()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS - 1)
        load.loadFrame()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS - 1)
        expect(load.latest()).toMatchObject({ name: 'loading', step: 'frame' })

        await vi.advanceTimersByTimeAsync(1)
        expect(load.latest()).toMatchObject({ name: 'failed', reason: 'editorFailed' })
      })

      test('builds the bridge on a frame ready in time, and fails nothing afterwards', async () => {
        const load = await inFrameStep()
        load.loadFrame()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS - 1)
        load.giveFrame()
        await vi.advanceTimersByTimeAsync(0)
        expect(mockBridgeBuilt).toHaveBeenCalledTimes(1)

        load.loadFrame()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS)
        expect(load.statuses.some((status) => status.name === 'failed')).toBe(false)
      })

      test('aborted while waiting, fails nothing on a load that comes afterwards', async () => {
        const load = await inFrameStep()
        load.loadFrame()
        load.controller.abort()
        await load.done
        const dispatched = load.statuses.length

        load.loadFrame()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS)
        expect(load.statuses).toHaveLength(dispatched)
        expect(load.logger.error).not.toHaveBeenCalled()
      })

      test(`waits ${EDITOR_FRAME_READY_TIMEOUT_MS} ms for a frame that hasn't loaded, as on a slow network`, async () => {
        const load = await inFrameStep()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS - 1)
        expect(load.latest()).toMatchObject({ name: 'loading', step: 'frame' })

        await vi.advanceTimersByTimeAsync(1)
        expectFrameFailed(load, `Editor frame was not ready within ${EDITOR_FRAME_READY_TIMEOUT_MS} ms`, {
          rule: 'cap',
          hidden: false,
        })
      })

      test('the cap says how long ago a frame that loaded late loaded', async () => {
        const load = await inFrameStep()
        await vi.advanceTimersByTimeAsync(EDITOR_FRAME_READY_TIMEOUT_MS - 2_000)
        load.loadFrame()

        await vi.advanceTimersByTimeAsync(2_000)
        expectFrameFailed(load, `Editor frame was not ready within ${EDITOR_FRAME_READY_TIMEOUT_MS} ms`, {
          rule: 'cap',
          sinceLoadMs: 2_000,
          hidden: false,
        })
      })

      describe('whether the page was hidden while it waited, where timers are throttled', () => {
        let visibility: DocumentVisibilityState
        let visibilityState: ReturnType<typeof vi.spyOn>
        beforeEach(() => {
          visibility = 'visible'
          visibilityState = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
        })
        afterEach(() => {
          visibilityState.mockRestore()
        })

        function setVisibility(next: DocumentVisibilityState) {
          visibility = next
          document.dispatchEvent(new Event('visibilitychange'))
        }

        test('hidden for a while, then shown again', async () => {
          const load = await inFrameStep()
          setVisibility('hidden')
          setVisibility('visible')
          load.loadFrame()

          await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS)
          expectFrameFailed(load, SILENT_AFTER_LOAD, {
            rule: 'loaded',
            sinceLoadMs: EDITOR_FRAME_LOADED_READY_TIMEOUT_MS,
            hidden: true,
          })
        })

        test('hidden from the start', async () => {
          visibility = 'hidden'
          const load = await inFrameStep()
          load.loadFrame()

          await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS)
          expect(load.latest()).toMatchObject({ name: 'failed', frameWait: { hidden: true } })
        })

        test('a frame that loaded while hidden, before the step, counts as hidden', async () => {
          vi.useFakeTimers()
          let bootstrap: () => void = () => {}
          const load = startLoad({ frameReady: false })
          load.fake.mocks.bootstrap.mockReturnValueOnce(
            new Promise((resolve) => (bootstrap = () => resolve(load.fake.session))),
          )
          await vi.advanceTimersByTimeAsync(0)
          setVisibility('hidden')
          load.loadFrame()
          setVisibility('visible')
          bootstrap()

          await vi.advanceTimersByTimeAsync(EDITOR_FRAME_LOADED_READY_TIMEOUT_MS)
          expect(load.latest()).toMatchObject({ name: 'failed', frameWait: { rule: 'loaded', hidden: true } })
        })

        test('stops watching once the frame step is over', async () => {
          const added = vi.spyOn(document, 'addEventListener')
          const removed = vi.spyOn(document, 'removeEventListener')
          try {
            const load = await inFrameStep()
            const listener = added.mock.calls.find(([type]) => type === 'visibilitychange')?.[1]
            expect(listener).toEqual(expect.any(Function))
            load.loadFrame()
            load.giveFrame()
            await vi.advanceTimersByTimeAsync(0)

            expect(removed).toHaveBeenCalledWith('visibilitychange', listener)
          } finally {
            added.mockRestore()
            removed.mockRestore()
          }
        })
      })
    })
  })

  describe('marks, measures and logs', () => {
    withNodePerformance()

    test("places an editor's marks once each, in order, and the revealed mark last", async () => {
      await startRevealed()

      expect(docsLoadMarks()).toEqual([
        DocsLoadMark.DocumentLoaded,
        DocsLoadMark.BaseStateSent,
        DocsLoadMark.CaughtUp,
        DocsLoadMark.EditorShown,
        DocsLoadMark.EditorEditable,
        DocsLoadMark.Revealed,
      ])
    })

    test('reveals a viewer with no editable mark, its editor locked', async () => {
      await startRevealed({ role: 'Viewer' })

      expect(mockEditor.changeLockedState).toHaveBeenLastCalledWith(true)
      expect(docsLoadMarks()).not.toContain(DocsLoadMark.EditorEditable)
      expect(docsLoadMarks().at(-1)).toBe(DocsLoadMark.Revealed)
    })

    test('marks editable only once the editor is rendered, after it answered the unlock', async () => {
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      load.catchUp()
      await waitFor(() => expect(mockEditorCalls).toContain('unlock'))
      await flush()

      expect(docsLoadMarks()).not.toContain(DocsLoadMark.EditorEditable)

      load.render()
      await waitFor(() =>
        expect(docsLoadMarks().slice(-2)).toEqual([DocsLoadMark.EditorEditable, DocsLoadMark.Revealed]),
      )
    })

    test('measures each step as docs-loader:<step> and logs one line for each', async () => {
      const load = await startRevealed()

      expect(
        performance
          .getEntriesByType('measure')
          .map(({ name }) => name)
          .filter((name) => name.startsWith('docs-loader:')),
      ).toEqual(STEPS.map((step) => `docs-loader:${step}`))
      const logged = load.logger.info.mock.calls.filter(([message]) => message === 'Document load step done')
      expect(logged.map(([, { step }]) => step)).toEqual(STEPS)
      expect(logged.every(([, { durationMs }]) => typeof durationMs === 'number')).toBe(true)
    })

    test("reports a member's load time once, from the node step's start to the bootstrap's end", async () => {
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

      expect(reportLoadTime).toHaveBeenCalledExactlyOnceWith(
        expect.any(Number),
        expect.any(Number),
        BASE_UPDATES.length,
      )
      const [start, end] = vi.mocked(reportLoadTime).mock.calls[0]
      const measured = (step: LoaderStep) => performance.getEntriesByName(`docs-loader:${step}`, 'measure')[0]
      expect(start).toBeLessThanOrEqual(measured('node').startTime)
      expect(end).toBeGreaterThanOrEqual(measured('bootstrap').startTime + measured('bootstrap').duration)

      load.catchUp()
      load.render()
      await waitFor(() => expect(load.latest().name).toBe('revealed'))
      expect(reportLoadTime).toHaveBeenCalledTimes(1)
    })

    test('leaves a Sentry breadcrumb for each step, with its duration, before its log line', async () => {
      const load = await startRevealed()

      const breadcrumbs = vi.mocked(addSentryBreadcrumb).mock
      expect(breadcrumbs.calls.map(([{ data }]) => data?.step)).toEqual(STEPS)
      expect(breadcrumbs.calls.every(([{ category, level }]) => category === 'doc2.load' && level === 'info')).toBe(
        true,
      )
      expect(breadcrumbs.calls.every(([{ data }]) => Number.isInteger(data?.durationMs))).toBe(true)
      const logged = load.logger.info.mock.calls.flatMap(([message], call) =>
        message === 'Document load step done' ? [load.logger.info.mock.invocationCallOrder[call]] : [],
      )
      expect(breadcrumbs.invocationCallOrder.every((order, step) => order < logged[step])).toBe(true)
    })

    test("leaves a failed step's breadcrumb before the step's error, which reaches Sentry, is logged", async () => {
      const load = startLoad({ readHierarchy: async () => Promise.reject(new Error('Drive is down')) })
      await load.done

      expect(addSentryBreadcrumb).toHaveBeenLastCalledWith({
        category: 'doc2.load',
        level: 'error',
        message: 'Document load step failed',
        data: { step: 'node', durationMs: expect.any(Number) },
      })
      expect(vi.mocked(addSentryBreadcrumb).mock.invocationCallOrder.at(-1)).toBeLessThan(
        load.logger.error.mock.invocationCallOrder[0],
      )
    })

    test('reports a load that reveals within 5 s to no one', async () => {
      await startRevealed()

      expect(captureInitiativeMessage).not.toHaveBeenCalled()
    })

    describe('a load slower than 5 s', () => {
      let offset = 0
      /** Moves the clock `ms` ahead, so the step in progress takes that much longer */
      const elapse = (ms: number) => (offset += ms)
      beforeEach(() => {
        offset = 0
        const realNow = performance.now.bind(performance)
        vi.spyOn(performance, 'now').mockImplementation(() => realNow() + offset)
      })
      afterEach(() => vi.restoreAllMocks())

      /** Takes a load to the Reveal Point, the editor's first render 6 s late, after `beforeRender` */
      async function revealLate(beforeRender: (load: ReturnType<typeof startLoad>) => void = () => {}) {
        const load = startLoad()
        await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
        load.catchUp()
        await waitFor(() => expect(mockEditorCalls).toContain('unlock'))
        beforeRender(load)
        elapse(6_000)
        load.render()
        await waitFor(() => expect(load.latest().name).toBe('revealed'))
        return load
      }

      test("is reported to Sentry once, at the Reveal Point, with each step's duration and no id", async () => {
        await revealLate()

        expect(captureInitiativeMessage).toHaveBeenCalledExactlyOnceWith(
          'realtime-sdk-switch',
          'Document load was slow',
          {
            level: 'info',
            tags: {
              feature: 'Doc2Load',
              slowestStep: 'settle',
              visibility: 'private',
              role: 'Editor',
              updates: '10s',
              hidden: 'false',
              stopped: 'false',
            },
            extra: {
              totalMs: expect.any(Number),
              stepsMs: Object.fromEntries(STEPS.map((step) => [step, expect.any(Number)])),
              updates: BASE_UPDATES.length,
              baseStateBytes: BASE_UPDATES.length,
            },
            fingerprint: ['doc2-load-slow', 'settle'],
          },
        )
        const { extra } = vi.mocked(captureInitiativeMessage).mock.calls[0][2]!
        expect(extra!.totalMs).toBeGreaterThanOrEqual(6_000)
        expect(JSON.stringify(vi.mocked(captureInitiativeMessage).mock.calls)).not.toMatch(/VOLUME|LINK|commit-1/)
      })

      test('says the session stopped before the Reveal Point, and the page was hidden', async () => {
        await revealLate((load) => {
          load.fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } })
          load.fake.setSnapshot({ status: { name: 'connected' }, caughtUp: true })
          vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
          document.dispatchEvent(new Event('visibilitychange'))
        })

        expect(vi.mocked(captureInitiativeMessage).mock.calls[0][2]?.tags).toMatchObject({
          hidden: 'true',
          stopped: 'true',
        })
      })

      test('that is aborted before the Reveal Point is reported to no one', async () => {
        const load = startLoad()
        await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
        load.catchUp()
        await waitFor(() => expect(mockEditorCalls).toContain('unlock'))
        elapse(6_000)
        load.controller.abort()
        load.render()
        await flush()

        expect(captureInitiativeMessage).not.toHaveBeenCalled()
      })
    })

    test('reports no load time for a document in the trash, which opens no session', async () => {
      const load = startLoad({ readHierarchy: async () => hierarchy('Admin', { trashTime: new Date() }) })

      await load.done

      expect(reportLoadTime).not.toHaveBeenCalled()
    })

    test("a new run measures afresh, so that the time line holds the latest run's steps only", async () => {
      const first = await startRevealed()
      first.controller.abort()

      const second = startLoad()
      await waitFor(() => expect(second.fake.mocks.connect).toHaveBeenCalled())

      expect(
        performance
          .getEntriesByType('measure')
          .map(({ name }) => name)
          .filter((name) => name.startsWith('docs-loader:')),
      ).toEqual([
        'docs-loader:invite',
        'docs-loader:node',
        'docs-loader:bootstrap',
        'docs-loader:frame',
        'docs-loader:baseState',
      ])
    })

    test('a rebootstrap that catches up again marks nothing', async () => {
      const load = await startRevealed()
      const marks = performance.getEntriesByType('mark')

      load.fake.setSnapshot({ status: { name: 'opening' } })
      load.fake.setSnapshot({ status: { name: 'connected' } })
      await flush()

      expect(performance.getEntriesByType('mark')).toEqual(marks)
    })
  })

  test('opens in a browser that places no marks', async () => {
    const spy = vi.spyOn(globalThis, 'performance', 'get').mockReturnValue(undefined as unknown as Performance)

    const load = await startRevealed()

    expect(load.latest().name).toBe('revealed')
    spy.mockRestore()
  })

  test('sends each base state update once the editor has answered the one before', async () => {
    let answerFirst: () => void = () => {}
    mockEditor.receiveMessage.mockImplementationOnce(() => new Promise<void>((resolve) => (answerFirst = resolve)))
    const load = startLoad()
    await waitFor(() => expect(mockEditor.receiveMessage).toHaveBeenCalledTimes(1))
    await flush()

    expect(mockEditor.receiveMessage).toHaveBeenCalledTimes(1)

    answerFirst()

    await waitFor(() => expect(mockEditor.receiveMessage).toHaveBeenCalledTimes(BASE_UPDATES.length))
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
  })

  test("initializes the editor for the user's address, role and app version, not in public mode", async () => {
    const load = await startRevealed({ role: 'Viewer' })

    expect(mockEditor.initializeEditor).toHaveBeenCalledWith(
      expect.any(String),
      'member@example.com',
      'Viewer',
      false,
      '1.2.3',
    )
    expect(load.latest().name).toBe('revealed')
  })

  describe('updates', () => {
    test('reach the editor after the base state, in order, and keep coming after the reveal', async () => {
      const load = await startRevealed()

      load.fake.emit('update', update(4))
      load.fake.emit('baseStateReplaced', { base: { commitId: 'commit-2', updates: [update(5), update(6)] } })
      load.fake.emit('update', update(7))

      expect(mockEditorCalls).toEqual([
        'receiveMessage:4',
        'receiveMessage:5:base',
        'receiveMessage:6:base',
        'receiveMessage:7',
      ])
    })

    test("the user's edits go to the session", async () => {
      const load = await startRevealed()
      const edit = new Uint8Array([9])

      await mockClientHandler.editorRequestsPropagationOfUpdate(
        { type: { wrapper: 'du' }, content: edit },
        BroadcastSource.DocumentBufferFlush,
      )

      expect(load.fake.mocks.sendUpdate).toHaveBeenCalledWith(edit)
    })

    test('an update the editor fails to take fails the editor, and clears the user from peers', async () => {
      const load = await startRevealed()
      mockEditor.receiveMessage.mockRejectedValueOnce(new Error('No answer'))

      load.fake.emit('update', update(4))

      await waitFor(() =>
        expect(load.latest()).toEqual({ name: 'failed', reason: 'editorFailed', session: load.fake.session }),
      )
      expect(load.fake.mocks.setPresence).toHaveBeenCalledWith(null)
      expect(mockDestroyBridge).toHaveBeenCalled()
      expect(load.fake.listenerCount()).toBe(0)
      expect(load.fake.mocks.disconnect).not.toHaveBeenCalled()
      await expect(load.done).resolves.toBeUndefined()
    })
  })

  describe('the lock', () => {
    test('reaches the editor only once it is shown', async () => {
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      load.fake.setSnapshot({ editing: { allowed: false, reason: 'sizeLocked' } })
      load.fake.setSnapshot({ editing: { allowed: true } })
      await flush()

      expect(mockEditor.changeLockedState).not.toHaveBeenCalled()

      load.catchUp()
      await waitFor(() => expect(mockEditorCalls.slice(-2)).toEqual(['showEditor', 'unlock']))
    })

    test.each<[string, Partial<SessionSnapshot>]>([
      ['stopped', { status: { name: 'stopped', condition: 'transient', retryable: true } }],
      [
        'stopped for an outdated app',
        {
          status: { name: 'stopped', condition: 'clientOutdated', retryable: false },
          editing: { allowed: false, reason: 'stopped' },
        },
      ],
      ['delivery failed', { delivery: 'failed' }],
      ['editing not allowed', { editing: { allowed: false, reason: 'sizeLocked' } }],
      ['an incomplete base state', { editing: { allowed: false, reason: 'incompleteBaseState' } }],
      ['the participant limit', { participants: users(20) }],
    ])('locks an open editor while %s, and unlocks it once that clears', async (_, cause) => {
      const load = await startRevealed()
      const clear = Object.fromEntries(
        Object.keys(cause).map((key) => [key, load.fake.session.getSnapshot()[key as keyof SessionSnapshot]]),
      )

      load.fake.setSnapshot(cause)
      await flush()
      load.fake.setSnapshot(clear)
      await flush()

      expect(mockEditorCalls).toEqual(['lock', 'unlock'])
    })

    test('lets an admin edit at the participant limit', async () => {
      const load = await startRevealed({ role: 'Admin' })

      load.fake.setSnapshot({ participants: users(20) })
      await flush()

      expect(mockEditorCalls).toEqual([])
    })

    test('keeps a viewer locked, whatever the session does', async () => {
      const load = await startRevealed({ role: 'Viewer' })

      load.fake.setSnapshot({ delivery: 'pending' })
      load.fake.setSnapshot({ participants: users(2) })
      await flush()

      expect(mockEditorCalls).toEqual([])
    })

    test('stays locked for good after the SDK refused an edit', async () => {
      const load = await startRevealed()

      load.fake.emit('refusal', { reason: 'updateTooLarge', attemptedBytes: 2, limitBytes: 1 })
      load.fake.setSnapshot({
        status: { name: 'reconnecting', condition: 'transient', nextAttemptAt: 0, budgetExpiresAt: 0 },
      })
      load.fake.setSnapshot({ status: { name: 'connected' } })
      await flush()

      expect(mockEditorCalls).toEqual(['lock'])
      // The page reads it too: the history's restore follows the same lock
      expect(load.latest()).toMatchObject({ name: 'revealed', editRefused: true })
    })

    test('stays editable while paused or reconnecting', async () => {
      const load = await startRevealed()

      load.fake.setSnapshot({ status: { name: 'paused' }, delivery: 'pending' })
      load.fake.setSnapshot({
        status: { name: 'reconnecting', condition: 'transient', nextAttemptAt: 0, budgetExpiresAt: 0 },
      })
      load.fake.setSnapshot({ delivery: 'degraded' })
      await flush()

      expect(mockEditorCalls).toEqual([])
    })

    test('a lock call the editor fails fails the editor', async () => {
      const load = await startRevealed()
      mockEditor.changeLockedState.mockRejectedValueOnce(new Error('No answer'))

      load.fake.setSnapshot({ delivery: 'failed' })

      await waitFor(() => expect(load.latest()).toMatchObject({ name: 'failed', reason: 'editorFailed' }))
    })
  })

  describe('after a rebootstrap', () => {
    const rebootstrap = (load: ReturnType<typeof startLoad>) => {
      load.fake.setSnapshot({ status: { name: 'opening' } })
      load.fake.setSnapshot({ status: { name: 'connected' } })
    }

    test('reads the role again, re-locks the editor for it, and hands the page the new role', async () => {
      const load = await startRevealed()
      load.drive.getNodeHierarchy.mockResolvedValue(hierarchy('Viewer'))

      rebootstrap(load)

      await waitFor(() => expect(load.latest()).toMatchObject({ name: 'revealed', role: 'Viewer' }))
      expect(mockEditorCalls).toEqual(['lock'])
      expect(load.drive.getNodeHierarchy).toHaveBeenLastCalledWith(NODE_UID)
      expect(mockEditor.initializeEditor).toHaveBeenCalledTimes(1)
      expect(mockBridgeBuilt).toHaveBeenCalledTimes(1)
    })

    test('applies the lock again for an unchanged role', async () => {
      const load = await startRevealed()

      rebootstrap(load)

      await waitFor(() => expect(mockEditorCalls).toEqual(['unlock']))
    })

    test('reads no role on status changes that skip opening', async () => {
      const load = await startRevealed()

      load.fake.setSnapshot({ status: { name: 'connecting' } })
      load.fake.setSnapshot({ status: { name: 'connected' } })
      await flush()

      expect(load.drive.getNodeHierarchy).toHaveBeenCalledTimes(1)
    })

    test('applies only the latest of two overlapping reads', async () => {
      const load = await startRevealed()
      let resolveFirst: (hierarchy: unknown) => void = () => {}
      load.drive.getNodeHierarchy
        .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
        .mockResolvedValueOnce(hierarchy('Admin'))

      rebootstrap(load)
      rebootstrap(load)
      await waitFor(() => expect(load.latest()).toMatchObject({ role: 'Admin' }))
      resolveFirst(hierarchy('Viewer'))
      await flush()

      expect(load.latest()).toMatchObject({ role: 'Admin' })
    })

    test('keeps the role when the read fails', async () => {
      const load = await startRevealed()
      load.drive.getNodeHierarchy.mockRejectedValue(new Error('Drive failed'))

      rebootstrap(load)
      await flush()

      expect(load.latest()).toMatchObject({ name: 'revealed', role: 'Editor' })
      expect(load.logger.warn).toHaveBeenCalledWith(
        'Failed to read the role again after a rebootstrap',
        expect.any(Error),
      )
    })

    test('a read before the editor is shown changes the role it is initialized with, and sends no lock', async () => {
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      load.drive.getNodeHierarchy.mockResolvedValue(hierarchy('Viewer'))

      rebootstrap(load)
      await waitFor(() => expect(load.latest()).toMatchObject({ role: 'Viewer' }))
      expect(mockEditor.changeLockedState).not.toHaveBeenCalled()
      load.catchUp()

      await waitFor(() => expect(mockEditorCalls.slice(-3)).toEqual(['initializeEditor:Viewer', 'showEditor', 'lock']))
    })
  })

  describe('a session stopped before the Reveal Point', () => {
    test.each([true, false])(
      'says so, retryable %s, in its step, and goes back to loading once it leaves',
      async (retryable) => {
        const load = startLoad()
        await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

        load.fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable } })

        expect(load.latest()).toMatchObject({ name: 'stopped', step: 'catchUp', retryable, session: load.fake.session })

        load.fake.setSnapshot({ status: { name: 'connecting' } })

        expect(load.latest()).toMatchObject({ name: 'loading', step: 'catchUp' })
      },
    )

    test('reveals only once the editor answers the unlock after a retry, not the lock it answered while stopped', async () => {
      const answers = holdLockAnswers()
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      load.catchUp()
      await waitFor(() => expect(answers).toHaveLength(1))
      load.render()

      load.fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } })
      answers[0]()
      await waitFor(() => expect(answers).toHaveLength(2))
      answers[1]()
      await flush()

      expect(mockEditorCalls.slice(-2)).toEqual(['unlock', 'lock'])
      expect(load.latest()).toMatchObject({ name: 'stopped', step: 'settle' })

      load.fake.setSnapshot({ status: { name: 'connected' } })
      await waitFor(() => expect(answers).toHaveLength(3))

      expect(load.latest()).toMatchObject({ name: 'loading', step: 'settle' })

      answers[2]()
      await waitFor(() => expect(load.latest().name).toBe('revealed'))
    })

    test('after the reveal, a stop keeps the document revealed', async () => {
      const load = await startRevealed()
      const dispatched = load.statuses.length

      load.fake.setSnapshot({ status: { name: 'stopped', condition: 'transient', retryable: true } })
      load.fake.setSnapshot({ status: { name: 'connected' } })
      await flush()

      expect(load.statuses).toHaveLength(dispatched)
    })

    test('a connect that rejects with a stop is logged as a warning, and the run waits', async () => {
      const load = startLoad()
      load.fake.mocks.connect.mockImplementationOnce(async () => {
        load.fake.setSnapshot({ status: { name: 'stopped', condition: 'clientRejected', retryable: false } })
        throw new Error('Client rejected')
      })

      await waitFor(() =>
        expect(load.logger.warn).toHaveBeenCalledWith('Failed to connect the document session', expect.any(Error)),
      )
      expect(load.logger.error).not.toHaveBeenCalledWith('Failed to connect the document session', expect.any(Error))
      expect(load.latest()).toMatchObject({ name: 'stopped', step: 'catchUp' })
    })

    test('a connect that rejects without a stop is logged as an error', async () => {
      const load = startLoad()
      load.fake.mocks.connect.mockRejectedValueOnce(new Error('Not valid from this status'))

      await waitFor(() =>
        expect(load.logger.error).toHaveBeenCalledWith('Failed to connect the document session', expect.any(Error)),
      )
      expect(load.latest()).toMatchObject({ name: 'loading', step: 'catchUp' })
    })
  })

  describe('outcomes', () => {
    test('a spreadsheet goes to /sheet, opening no session', async () => {
      const load = startLoad({
        readHierarchy: async () => hierarchy('Editor', { mediaType: 'application/vnd.proton.sheet' }),
      })

      await load.done

      expect(load.latest()).toEqual({ name: 'failed', reason: 'spreadsheet', session: undefined })
      expect(load.client.createSession).not.toHaveBeenCalled()
    })

    test('a node that is not a text document is unsupported, and opens no session', async () => {
      const load = startLoad({ readHierarchy: async () => hierarchy('Editor', { mediaType: 'application/pdf' }) })

      await load.done

      expect(load.latest()).toEqual({ name: 'failed', reason: 'unsupported', session: undefined })
      expect(load.client.createSession).not.toHaveBeenCalled()
    })

    test('a document in the trash is trashed, with its node and role, and opens no session', async () => {
      const load = startLoad({ readHierarchy: async () => hierarchy('Admin', { trashTime: new Date() }) })

      await load.done

      expect(load.latest()).toEqual({
        name: 'trashed',
        node: expect.objectContaining({ uid: NODE_UID }),
        role: 'Admin',
      })
      expect(load.client.createSession).not.toHaveBeenCalled()
    })

    test('a hierarchy that does not end with the document fails, and opens no session', async () => {
      const load = startLoad({ readHierarchy: async () => hierarchy('Editor').slice(0, 1) })

      await load.done

      expect(load.latest()).toMatchObject({ name: 'failed', reason: 'clientFailed' })
      expect(load.client.createSession).not.toHaveBeenCalled()
    })

    test.each<[string, unknown, string]>([
      ['a node Drive does not find for the user', new ValidationError('Item not found', 2501), 'noAccess'],
      ['no access', new DocsApiError('getDocumentMeta', 403), 'noAccess'],
      ['no access', new DocsApiError('getDocumentMeta', 422, DocsApiErrorCode.InsufficientPermissions), 'noAccess'],
      ['not found', new DocsApiError('getDocumentMeta', 404), 'notFound'],
      ['an unreachable Docs API', new DocsApiError('getCommitData'), 'unreachable'],
      ['any other Docs API failure', new DocsApiError('getCommitData', 500), 'bootstrapFailed'],
      ["an exception of the app's own", new Error('Boom'), 'clientFailed'],
    ])('%s fails the load by its cause', async (_, cause, reason) => {
      const fromDrive = cause instanceof ValidationError
      const load = startLoad(fromDrive ? { readHierarchy: () => Promise.reject(cause) } : {})
      if (!fromDrive) {
        load.fake.mocks.bootstrap.mockRejectedValueOnce(cause as Error)
      }

      await load.done

      expect(load.latest()).toEqual({ name: 'failed', reason, session: undefined })
      expect(load.logger.error).toHaveBeenCalledWith('Document load step failed', expect.any(Object), cause)
    })

    test('a base state with an unreadable update fails, and disconnects the session', async () => {
      const load = startLoad()
      load.fake.mocks.bootstrap.mockImplementationOnce(async () => {
        load.fake.emit('updateUnreadable', { uuid: 'update-1', origin: 'baseState' })
        return load.fake.session
      })

      await load.done

      expect(load.latest()).toEqual({ name: 'failed', reason: 'unreadableUpdate', session: undefined })
      // A static message, so that Sentry groups these in one issue rather than one per update
      expect(load.logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Base state DU could not be read' }),
        { origin: 'baseState' },
      )
      expect(load.fake.mocks.disconnect).toHaveBeenCalledTimes(1)
      expect(load.fake.listenerCount()).toBe(0)
      // The page's session telemetry gets the session only after bootstrap, so the Loader counts these
      expect(vi.mocked(countUnreadableUpdate).mock.calls).toEqual([['baseState', 'private']])
    })

    test('a live update that cannot be read is only logged', async () => {
      const load = await startRevealed()

      load.fake.emit('updateUnreadable', { uuid: 'update-2', origin: 'live' })

      expect(load.logger.warn).toHaveBeenCalledWith('Live DU could not be read', { uuid: 'update-2', origin: 'live' })
      expect(load.latest().name).toBe('revealed')
      expect(countUnreadableUpdate).not.toHaveBeenCalled()
    })

    test.each(['initializeEditor', 'showEditor'] as const)(
      'an editor that fails %s fails the editor',
      async (method) => {
        const load = startLoad()
        mockEditor[method].mockRejectedValueOnce(new Error('No answer'))
        await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
        load.catchUp()

        await load.done

        expect(load.latest()).toMatchObject({ name: 'failed', reason: 'editorFailed' })
      },
    )

    test("an editor reporting an error fails it, whatever step it's in", async () => {
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

      void mockClientHandler.reportUserInterfaceError(new Error('Crashed') as never)
      await load.done

      expect(load.latest()).toMatchObject({ name: 'failed', reason: 'editorFailed' })
    })
  })

  describe('the invite steps', () => {
    test('after a public link accepted an invite and redirected here, skips them and opens the document', async () => {
      const invites = fakeInvites({ find: async () => ['INVITATION'] })
      const load = startLoad({ invites, inviteJustAccepted: true })
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

      expect(invites.find).not.toHaveBeenCalled()
      expect(invites.accept).not.toHaveBeenCalled()
      expect(load.steps()[0]).toBe('node')
      expect(load.logger.info).toHaveBeenCalledWith(
        'An invite to the document was accepted before the redirect here, not checking again',
      )
    })

    test("check, then accept a pending invite first: nothing of the document is read, prefetched or opened until they're done", async () => {
      let found: (uids: string[]) => void = () => {}
      let accepted: () => void = () => {}
      const invites = fakeInvites({
        find: () => new Promise<string[]>((resolve) => (found = resolve)),
        accept: () => new Promise<void>((resolve) => (accepted = resolve)),
      })
      const load = startLoad({ invites })
      await waitFor(() => expect(invites.find).toHaveBeenCalled())
      await flush()
      expect(load.steps()).toEqual(['invite'])

      found(['INVITATION'])
      await waitFor(() => expect(invites.accept).toHaveBeenCalledWith('INVITATION'))
      await flush()
      expect(load.steps()).toEqual(['invite', 'acceptInvite'])
      expect(load.client.prefetchBootstrap).not.toHaveBeenCalled()
      expect(load.drive.getNodeHierarchy).not.toHaveBeenCalled()
      expect(load.client.createSession).not.toHaveBeenCalled()

      accepted()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      expect(invites.find).toHaveBeenCalledTimes(1)
      expect(invites.find).toHaveBeenCalledWith({ volumeId: 'VOLUME', linkId: 'LINK' }, expect.any(AbortSignal))
      expect(invites.accept).toHaveBeenCalledTimes(1)
      expect([...new Set(load.steps())].slice(0, 4)).toEqual(['invite', 'acceptInvite', 'node', 'bootstrap'])
      expect(load.logger.info).toHaveBeenCalledWith('Accepted a pending invite to the document', { accepted: 1 })
    })

    test("accepts several one at a time, the document's own first, and a later one failing doesn't undo the first", async () => {
      const invites = fakeInvites({ find: async () => ['DOCUMENT_INVITATION', 'FOLDER_INVITATION'] })
      invites.accept.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Refused'))
      const load = startLoad({ invites })
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

      expect(invites.accept.mock.calls).toEqual([['DOCUMENT_INVITATION'], ['FOLDER_INVITATION']])
      expect(load.logger.warn).toHaveBeenCalledWith(
        'Failed to accept a pending invite to the document',
        new Error('Refused'),
      )
      expect(load.logger.info).toHaveBeenCalledWith('Accepted a pending invite to the document', { accepted: 1 })
    })

    test('with no pending invite, checks once, accepts nothing, then opens the document as usual', async () => {
      const load = startLoad()
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

      expect(load.deps.invitations.find).toHaveBeenCalledTimes(1)
      expect(load.deps.invitations.accept).not.toHaveBeenCalled()
      expect([...new Set(load.steps())].slice(0, 2)).toEqual(['invite', 'node'])
      expect(load.logger.info).toHaveBeenCalledWith('No pending invite to accept')
    })

    test.each([
      {
        failure: 'check',
        invites: () => fakeInvites({ find: () => Promise.reject(new Error('Refused')) }),
        warning: 'Failed to check for a pending invite to the document',
        accepts: 0,
      },
      {
        failure: 'acceptance',
        invites: () =>
          fakeInvites({ find: async () => ['INVITATION'], accept: () => Promise.reject(new Error('Refused')) }),
        warning: 'Failed to accept a pending invite to the document',
        accepts: 1,
      },
    ])(
      'a failed $failure, tried once, leaves the no-access page to the node step',
      async ({ invites, warning, accepts }) => {
        const load = startLoad({
          invites: invites(),
          readHierarchy: () => Promise.reject(new ValidationError('Item not found', 2501)),
        })
        await load.done

        expect(load.deps.invitations.find).toHaveBeenCalledTimes(1)
        expect(load.deps.invitations.accept).toHaveBeenCalledTimes(accepts)
        expect(load.logger.warn).toHaveBeenCalledWith(warning, new Error('Refused'))
        expect(load.logger.info).not.toHaveBeenCalledWith('No pending invite to accept')
        expect(load.logger.info).not.toHaveBeenCalledWith('No pending invite to accept')
        expect(load.latest()).toEqual({ name: 'failed', reason: 'noAccess', session: undefined })
        expect(load.drive.getNodeHierarchy).toHaveBeenCalledTimes(1)
      },
    )
  })

  describe('abort', () => {
    test.each([...STEPS, 'acceptInvite' as const])(
      'in the %s step removes every listener, destroys the bridge, disconnects the session, and dispatches nothing more',
      async (step) => {
        const answers = holdLockAnswers()
        let bootstrap: () => void = () => {}
        const load = startLoad({
          frameReady: step !== 'frame',
          ...(step === 'invite' && { invites: fakeInvites({ find: () => new Promise(() => {}) }) }),
          ...(step === 'acceptInvite' && {
            invites: fakeInvites({ find: async () => ['INVITATION'], accept: () => new Promise(() => {}) }),
          }),
          ...(step === 'node' && { readHierarchy: () => new Promise(() => {}) }),
        })
        load.fake.mocks.bootstrap.mockReturnValueOnce(
          new Promise((resolve) => (bootstrap = () => resolve(load.fake.session))),
        )
        if (step === 'initialize') {
          mockEditor.initializeEditor.mockImplementationOnce(() => new Promise(() => {}))
        }
        if (step === 'show') {
          mockEditor.showEditor.mockImplementationOnce(() => new Promise(() => {}))
        }
        if (step === 'baseState') {
          mockEditor.receiveMessage.mockImplementationOnce(() => new Promise(() => {}))
        }
        if (step !== 'bootstrap') {
          bootstrap()
        }
        if (['initialize', 'show', 'settle'].includes(step)) {
          await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
          load.catchUp()
        }
        await waitFor(() => expect(load.latest()).toMatchObject({ step }))
        await flush()
        const dispatched = load.statuses.length

        load.controller.abort()
        bootstrap()
        answers.forEach((answer) => answer())
        load.giveFrame()
        await load.done
        await flush()

        expect(load.statuses).toHaveLength(dispatched)
        expect(load.fake.listenerCount()).toBe(0)
        const bootstrapped = !['invite', 'acceptInvite', 'node'].includes(step)
        expect(load.fake.mocks.disconnect).toHaveBeenCalledTimes(bootstrapped ? 1 : 0)
        expect(mockDestroyBridge).toHaveBeenCalledTimes(mockBridgeBuilt.mock.calls.length)
        expect(load.logger.error).not.toHaveBeenCalled()
      },
    )

    test('after the reveal ends the run, and nothing marks or dispatches afterwards', async () => {
      const load = await startRevealed()
      const dispatched = load.statuses.length

      load.controller.abort()
      await load.done
      load.fake.setSnapshot({ status: { name: 'opening' } })
      load.fake.setSnapshot({ status: { name: 'connected' }, delivery: 'failed' })
      await flush()

      expect(load.statuses).toHaveLength(dispatched)
      expect(mockEditorCalls).toEqual([])
      expect(mockDestroyBridge).toHaveBeenCalledTimes(1)
      expect(load.fake.mocks.disconnect).toHaveBeenCalledTimes(1)
      expect(load.drive.getNodeHierarchy).toHaveBeenCalledTimes(1)
    })
  })
})

/**
 * Starts a load through a share link with fakes, as `startLoad` does: a public session that catches up only when told,
 * the share-URL client's node, and the visitor's access of their own
 */
function startPublicLoad({
  isEditorLink = true,
  publicEditing = true,
  accessOfOwn = false,
  userOwnAddress,
  mediaType = PROTON_DOCS_DOCUMENT_MIMETYPE,
  invites,
}: {
  isEditorLink?: boolean
  publicEditing?: boolean
  accessOfOwn?: boolean
  userOwnAddress?: string
  mediaType?: string
  /** A signed-in visitor's pending invitations */
  invites?: ReturnType<typeof fakeInvites>
} = {}) {
  const fake = createFakePublicSession({}, { userOwnAddress })
  fake.mocks.getBaseState.mockReturnValue({ commitId: 'commit-1', updates: BASE_UPDATES.map(update) })
  const publicLink = {
    client: { createSession: vi.fn((_config: unknown) => fake.session) },
    nodeMeta: { token: 'TOKEN', linkId: 'LINK' },
    getNode: vi.fn(async () => ({ uid: NODE_UID, mediaType })),
    getDocumentName: () => 'Plans',
    isEditorLink,
    publicEditing,
    hasAccessOfOwn: vi.fn(async () => accessOfOwn),
    openPrivately: vi.fn(),
    signedIn: invites && { nodeMeta: { volumeId: 'VOLUME', linkId: 'LINK' }, invitations: invites },
  }
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
  const deps = {
    publicLink,
    logger,
    appVersion: '1.2.3',
    sendEditorBasics: vi.fn(),
    bridgeHandlers: {
      isFlagEnabled: () => false,
      onWordCount: vi.fn(),
      showModal: vi.fn(),
      onFileMenuAction: vi.fn(),
      onPresenceUpdate: vi.fn(),
      fetchExternalImageAsBase64: vi.fn(),
      logger,
    },
  } as unknown as LoaderDeps
  const frame = Promise.resolve(document.createElement('iframe'))
  const statuses: LoaderStatus[] = []
  const controller = new AbortController()
  const done = loadDocument(deps, {
    frame,
    frameLoads: createFrameLoads(),
    dispatch: (status) => statuses.push(status),
    signal: controller.signal,
  })

  return {
    fake,
    publicLink,
    deps,
    statuses,
    controller,
    done,
    latest: () => statuses.at(-1)!,
    steps: () => statuses.flatMap((status) => ('step' in status ? [status.step] : [])),
    catchUp: () => fake.setSnapshot({ status: { name: 'connected' }, caughtUp: true }),
    render: () => mockClientHandler.updateFrameSize(480),
  }
}

describe('loadDocument through a share link', () => {
  afterEach(() => {
    mockEditorCalls.length = 0
    vi.clearAllMocks()
  })

  describe('with public editing on', () => {
    test.each([
      { link: 'an editor link', isEditorLink: true, role: 'Editor', lock: 'unlock' },
      { link: 'a viewer link', isEditorLink: false, role: 'Viewer', lock: 'lock' },
    ])('$link opens live for a $role, on a public session with no prefetch', async ({ isEditorLink, role, lock }) => {
      const load = startPublicLoad({ isEditorLink })
      await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
      load.catchUp()
      await waitFor(() => expect(mockEditorCalls).toContain(lock))
      load.render()
      await waitFor(() => expect(load.latest().name).toBe('revealed'))

      expect([...new Set(load.steps())]).toEqual(PUBLIC_STEPS)
      // Comments for a public editor, as /doc loads them; none for a viewer, as for a member viewer
      expect(load.publicLink.client.createSession).toHaveBeenCalledWith({
        documentType: 'doc',
        nodeMeta: { token: 'TOKEN', linkId: 'LINK' },
        ...(role === 'Editor' && { comments: { getDocumentNameForEmails: load.publicLink.getDocumentName } }),
      })
      expect(mockEditorCalls).toContain(`initializeEditor:${role}`)
      expect(load.latest()).toMatchObject({ name: 'revealed', role, node: { uid: NODE_UID } })
      if (role === 'Editor') {
        // So the page offers a public editor Suggesting, on the session's comments
        expect(load.deps.sendEditorBasics).toHaveBeenCalledWith(expect.anything(), { hasComments: true })
      }
      expect(load.publicLink.openPrivately).not.toHaveBeenCalled()
      // As v0's PublicDocLoader, which sends no load time
      expect(reportLoadTime).not.toHaveBeenCalled()
    })
  })

  describe('with public editing off', () => {
    test.each([
      { link: 'an editor link', isEditorLink: true },
      { link: 'a viewer link', isEditorLink: false },
    ])('$link shows the latest commit read-only and never connects', async ({ isEditorLink }) => {
      const load = startPublicLoad({ isEditorLink, publicEditing: false })
      await waitFor(() => expect(mockEditorCalls).toContain('lock'))
      load.render()
      await waitFor(() => expect(load.latest().name).toBe('revealed'))

      expect([...new Set(load.steps())]).toEqual(PUBLIC_STEPS)
      expect(load.fake.mocks.connect).not.toHaveBeenCalled()
      expect(mockEditorCalls).toEqual([
        'receiveMessage:1:base',
        'receiveMessage:2:base',
        'initializeEditor:Viewer',
        'showEditor',
        'lock',
      ])
      expect(load.latest()).toMatchObject({ name: 'revealed', role: 'Viewer' })
    })
  })

  test.each([
    { visitor: 'an anonymous visitor', userOwnAddress: undefined, address: AnonymousUserEmail },
    { visitor: 'a signed-in visitor', userOwnAddress: 'visitor@example.com', address: 'visitor@example.com' },
  ])('initializes the editor in public mode, under $address for $visitor', async ({ userOwnAddress, address }) => {
    const load = startPublicLoad({ userOwnAddress })
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
    load.catchUp()

    await waitFor(() =>
      expect(mockEditor.initializeEditor).toHaveBeenCalledWith(expect.any(String), address, 'Editor', true, '1.2.3'),
    )
  })

  test('sends a visitor with access of their own to the private document before any session opens', async () => {
    const load = startPublicLoad({ accessOfOwn: true })
    await load.done

    expect(load.publicLink.hasAccessOfOwn).toHaveBeenCalledWith({
      uid: NODE_UID,
      mediaType: PROTON_DOCS_DOCUMENT_MIMETYPE,
    })
    expect(load.publicLink.openPrivately).toHaveBeenCalledWith({ volumeId: 'VOLUME', linkId: 'LINK' })
    expect(load.publicLink.client.createSession).not.toHaveBeenCalled()
    expect(load.latest()).toEqual({ name: 'redirecting' })
    expect(mockBridgeBuilt).not.toHaveBeenCalled()
  })

  test('a signed-in viewer accepts a pending invite once the node is read, then goes to the private document', async () => {
    const load = startPublicLoad({ isEditorLink: false, invites: fakeInvites({ find: async () => ['INVITATION'] }) })
    await load.done

    expect(load.steps()).toEqual(['node', 'invite', 'acceptInvite'])
    expect(load.publicLink.signedIn!.invitations.accept).toHaveBeenCalledTimes(1)
    expect(load.publicLink.getNode).toHaveBeenCalledTimes(1)
    expect(load.publicLink.openPrivately).toHaveBeenCalledWith(
      { volumeId: 'VOLUME', linkId: 'LINK' },
      { inviteAccepted: true },
    )
    expect(load.publicLink.client.createSession).not.toHaveBeenCalled()
    // No Redirecting…: the screen stays on Accepting invitation… until the private page
    expect(load.latest()).toMatchObject({ name: 'loading', step: 'acceptInvite' })
  })

  test.each([
    { outcome: 'none', invites: () => fakeInvites() },
    { outcome: 'a failure', invites: () => fakeInvites({ find: () => Promise.reject(new Error('Refused')) }) },
  ])('a signed-in visitor with $outcome for an invite opens the public link after one check', async ({ invites }) => {
    const load = startPublicLoad({ isEditorLink: false, invites: invites() })
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

    expect([...new Set(load.steps())].slice(0, 3)).toEqual(['node', 'invite', 'bootstrap'])
    expect(load.publicLink.signedIn!.invitations.find).toHaveBeenCalledTimes(1)
    expect(load.publicLink.signedIn!.invitations.accept).not.toHaveBeenCalled()
    expect(load.publicLink.openPrivately).not.toHaveBeenCalled()
  })

  test("a signed-in visitor of an editor link, who edits already, isn't checked for an invite", async () => {
    const load = startPublicLoad({ isEditorLink: true, invites: fakeInvites({ find: async () => ['INVITATION'] }) })
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())

    expect(load.steps()).not.toContain('invite')
    expect(load.publicLink.signedIn!.invitations.find).not.toHaveBeenCalled()
    expect(load.publicLink.openPrivately).not.toHaveBeenCalled()
  })

  test.each([
    { visitor: 'a link to anything but a text document', options: { mediaType: 'application/pdf' } },
    { visitor: 'a viewer with access of their own', options: { accessOfOwn: true } },
  ])("doesn't check for an invite for $visitor", async ({ options }) => {
    const invites = fakeInvites({ find: async () => ['INVITATION'] })
    const load = startPublicLoad({ isEditorLink: false, invites, ...options })
    await load.done

    expect(load.steps()).not.toContain('invite')
    expect(invites.find).not.toHaveBeenCalled()
  })

  test('sends a link to a spreadsheet to /sheet, opening no session', async () => {
    const load = startPublicLoad({ mediaType: 'application/vnd.proton.sheet' })
    await load.done

    expect(load.latest()).toMatchObject({ name: 'failed', reason: 'spreadsheet' })
    expect(load.publicLink.client.createSession).not.toHaveBeenCalled()
  })

  test('fails a link to anything but a text document as unsupported, opening no session', async () => {
    const load = startPublicLoad({ mediaType: 'application/pdf' })
    await load.done

    expect(load.latest()).toMatchObject({ name: 'failed', reason: 'unsupported' })
    expect(load.publicLink.client.createSession).not.toHaveBeenCalled()
  })

  test("keeps the link's role after a rebootstrap, reading the node only once", async () => {
    const load = startPublicLoad()
    await waitFor(() => expect(load.fake.mocks.connect).toHaveBeenCalled())
    load.catchUp()
    load.render()
    await waitFor(() => expect(load.latest().name).toBe('revealed'))

    load.fake.setSnapshot({ status: { name: 'opening' } })
    load.fake.setSnapshot({ status: { name: 'connected' } })
    await flush()

    expect(load.publicLink.getNode).toHaveBeenCalledTimes(1)
    expect(load.latest()).toMatchObject({ name: 'revealed', role: 'Editor' })
  })
})
