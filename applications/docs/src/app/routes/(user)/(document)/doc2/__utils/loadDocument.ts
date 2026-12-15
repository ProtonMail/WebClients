import { AnonymousUserEmail } from '@proton/docs-shared/AnonymousUser'
import { DocUpdateOrigin } from '@proton/docs-shared/Doc/DocState'
import { GenerateUUID } from '@proton/docs-shared/GenerateUuid'
import { type NodeEntity, generateNodeUid, splitNodeUid } from '@proton/drive/sdk'
import type { getDrive } from '~/drive-sdk/drive'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { isProtonDocsDocument, isProtonDocsSpreadsheet } from '@proton/shared/lib/helpers/mimetype'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import type {
  PendingPublicSession,
  PendingSession,
  PrivateNodeMeta,
  PublicNodeMeta,
  PublicRealtimeClient,
  RecoveryCondition,
} from '@proton-docs/realtime-sdk'

import type { FallbackFrameWait } from '~/utils/engineFallback'

import { ClientEditorBridge } from './ClientEditorBridge'
import type { EditorInvoker } from './EditorInvoker'
import { type BootstrapFailure, classifyBootstrapError } from './classifyBootstrapError'
import { pushCommentsToEditor } from './comments/pushCommentsToEditor'
import { type ClientHandlerDependencies, createClientHandler } from './createClientHandler'
import { type DocumentSession, commentsOf } from './documentSession'
import { type DocumentRole, getDocumentRole } from './getDocumentRole'
import { DocsLoadMark, type DocsLoadMarkName, markDocsLoad } from './loadMarks'
import { type StepDurations, addLoadStepBreadcrumb, reportSlowLoad } from './loadStepTelemetry'
import { type LockCall, isLocked, isRevealPoint } from './loadingScreen'
import { LOADER_DOCUMENT_TYPE } from './loaderDocumentType'
import { getPublicDocumentRole } from './publicLink'
import { reportLoadTime } from './reportLoadTime'
import type { useRealtimeClient } from './useRealtimeClient'
import { countUnreadableUpdate } from './useSessionTelemetry'

/** How long the frame step waits for the editor frame to say it's ready, whatever the frame does */
export const EDITOR_FRAME_READY_TIMEOUT_MS = 30_000

/**
 * How long the editor frame gets to say it's ready after its page loaded (its iframe's `load`). By then its scripts ran,
 * and nothing it awaits before saying it goes over the network, so a working frame says it within milliseconds (6 ms to
 * 0.73 s measured, with a CPU up to 20x slower, hidden or frozen tabs and Slow 3G, R-647), and one whose HTML or a
 * script failed, or that crashed, never does. Only the page's main thread, which the frame shares, blocked from its
 * `load` past this limit could make a working frame miss it. It was 5 s, until a slow but working load missed it in
 * production (Sentry WEB-DOCS-GT0, R-647). A frame that hasn't loaded yet, on a slow network, gets
 * EDITOR_FRAME_READY_TIMEOUT_MS.
 */
export const EDITOR_FRAME_LOADED_READY_TIMEOUT_MS = 10_000

/** The prefix of each step's measure on the page's time line, `docs-loader:<step>` */
const LOADER_MEASURE_PREFIX = 'docs-loader:'

/** The Loader's steps, in the order it runs them */
export type LoaderStep =
  | 'invite'
  | 'acceptInvite'
  | 'node'
  | 'bootstrap'
  | 'frame'
  | 'baseState'
  | 'catchUp'
  | 'initialize'
  | 'show'
  | 'settle'

/**
 * Why a load stopped. `spreadsheet` is no failure of the document: the link names a spreadsheet, which only `/sheet`
 * opens, so the page goes there, as legacy `/doc` does (a `/doc` link to a spreadsheet: an old bookmark, or one built
 * with the default type).
 */
export type LoaderFailure = 'unsupported' | 'spreadsheet' | 'unreadableUpdate' | 'editorFailed' | BootstrapFailure

export { type DocumentSession, commentsOf } from './documentSession'

/** What the page has of the document so far, for the header and the hooks that follow the session and the editor */
type Opened = {
  node?: NodeEntity
  role?: DocumentRole
  session?: DocumentSession
  /** Once the editor holds the base state */
  editorInvoker?: EditorInvoker
}

export type LoaderStatus =
  | ({ name: 'loading'; step: LoaderStep } & Opened)
  /** The session stopped before the Reveal Point; the run waits in its step for a retry */
  | ({ name: 'stopped'; step: LoaderStep; condition: RecoveryCondition; retryable: boolean } & Opened)
  | {
      name: 'revealed'
      node: NodeEntity
      role: DocumentRole
      session: DocumentSession
      editorInvoker: EditorInvoker
      /** The SDK refused an edit, a lock cause the session's snapshot doesn't hold */
      editRefused: boolean
    }
  /** In the trash: RTS refuses a trashed document a token, so no session opens until it is restored */
  | { name: 'trashed'; node: NodeEntity; role: DocumentRole }
  /** A visitor with access of their own, sent to the document's private URL: no session opens */
  | { name: 'redirecting' }
  /**
   * A failed editor leaves its session open, so the edits it sent are still delivered. `frameWait` says how the frame
   * step gave up on the editor frame, when it did.
   */
  | { name: 'failed'; reason: LoaderFailure; session?: DocumentSession; frameWait?: FallbackFrameWait }

/** A document the user reaches as a member */
export type PrivateLoaderDeps = LoaderCommonDeps & {
  client: Pick<ReturnType<typeof useRealtimeClient>, 'createSession' | 'prefetchBootstrap'>
  drive: Pick<ReturnType<typeof getDrive>, 'getNodeHierarchy'>
  nodeMeta: PrivateNodeMeta
  /** The document's name as it is now, for the comment notification emails */
  getDocumentName: () => string | undefined
  invitations: Invitations
  /**
   * Whether a public link accepted an invite to the document and redirected here, so there is none left to check.
   * Takes a one-shot marker, so the run asks, not the render: a render React discards would use it up.
   */
  takeInviteJustAccepted?: () => boolean
  /** The same, leaving the marker for the run: the Loading Screen's first status reads it */
  inviteJustAccepted?: () => boolean
  publicLink?: undefined
}

/**
 * The user's pending invitations to a document: the UIDs to accept, in order, found when they have no access yet,
 * none otherwise, then each one's acceptance
 */
export type Invitations = {
  find: (nodeMeta: PrivateNodeMeta, signal: AbortSignal) => Promise<string[]>
  accept: (invitationUid: string) => Promise<void>
}

/** A document a visitor reaches through a share link, signed in or not (`documentation/specs/doc2-public-links.md`) */
export type PublicLinkLoaderDeps = {
  client: Pick<PublicRealtimeClient, 'createSession'>
  nodeMeta: PublicNodeMeta
  /** The share-URL client's node of the document */
  getNode: () => Promise<NodeEntity>
  /** Whether the link lets its visitors edit */
  isEditorLink: boolean
  /** `DocsPublicEditing`, read once Unleash is ready: off, the visitor views the latest commit and nothing connects */
  publicEditing: boolean
  /** The document's name as it is now, for the comment notification emails */
  getDocumentName: () => string | undefined
  /** Whether a signed-in visitor can reach the document as a member; always false for an anonymous one */
  hasAccessOfOwn: (node: NodeEntity) => Promise<boolean>
  /** Leaves for the document's private URL, `/doc?mode=open`, saying whether the visitor just accepted an invite */
  openPrivately: (nodeMeta: PrivateNodeMeta, options?: { inviteAccepted: true }) => void
  /** A signed-in visitor's: the document's private address, and their invitations, a pending one of which they accept */
  signedIn?: { nodeMeta: PrivateNodeMeta; invitations: Invitations }
}

export type LoaderDeps = PrivateLoaderDeps | (LoaderCommonDeps & { publicLink: PublicLinkLoaderDeps })

type LoaderCommonDeps = {
  logger: LoggerInterface
  appVersion: string
  /**
   * Gives the editor the theme, the user's settings and name, and whether it offers Suggesting, which needs the
   * session's comments; sent before it is initialized; never throws
   */
  sendEditorBasics: (editorInvoker: EditorInvoker, session: { hasComments: boolean }) => void
  /** Stable, so that the bridge built with them is built once */
  bridgeHandlers: Omit<
    ClientHandlerDependencies,
    'editorFrame' | 'sendUpdate' | 'onEditorError' | 'onEditorRendered' | 'comments'
  >
}

/** The editor frame's `load` events: its iframe fires one for each page the frame loads */
export type FrameLoads = {
  /** `performance.now()` at the latest, or undefined before the first */
  latestAt: () => number | undefined
  subscribe: (listener: () => void) => () => void
}

export type LoaderIO = {
  /** The editor frame, booting since the route mounted */
  frame: Promise<HTMLIFrameElement>
  frameLoads: FrameLoads
  dispatch: (status: LoaderStatus) => void
  signal: AbortSignal
  /** Whether the page holds the editor locked for Delete older revisions, a lock cause the session doesn't hold */
  collapseLock?: LockHold
}

/** A lock the page holds on the editor, which the Loader follows from `settle` on */
export type LockHold = {
  held: () => boolean
  /** Calls `listener` whenever `held` changes; returns its removal */
  subscribe: (listener: () => void) => () => void
}

/**
 * Opens the text document `deps.nodeMeta`, one step after the other, each awaiting the one before
 * (`documentation/specs/doc2-loader.md` in the realtime repo). After the Reveal Point it keeps the editor in sync with
 * the session until `io.signal` aborts or the editor fails. Never rejects: a step that throws ends the run as `failed`.
 */
export async function loadDocument(deps: LoaderDeps, io: LoaderIO): Promise<void> {
  clearLoaderMeasures()
  const run = new LoaderRun(deps, io)
  // From the run's start, as the frame boots from the route's mount: its `load` may come before the frame step
  const hidden = watchHidden()
  const hiddenUntilReveal = watchHidden()
  try {
    const opened = await run.open()
    if (!opened) {
      return
    }
    const editorInvoker = await run.step('frame', () => run.buildBridge(hidden))
    hidden.stop()
    await run.step('baseState', () => run.sendBaseState(editorInvoker))
    await run.step('catchUp', () => run.catchUp())
    await run.step('initialize', () => run.initializeEditor())
    await run.step('show', () => run.showEditor())
    await run.step('settle', () => run.settle())
    run.reveal(hiddenUntilReveal.seen())
    hiddenUntilReveal.stop()
    await run.keepInSync()
  } catch (error) {
    run.fail(error)
  } finally {
    hidden.stop()
    hiddenUntilReveal.stop()
  }
}

/** A failure the Loader names itself, rather than reading it from where it was thrown */
class LoaderFailureError extends Error {
  constructor(readonly reason: LoaderFailure) {
    super(`Document load failed: ${reason}`)
  }
}

const STEP_MARKS: Partial<Record<LoaderStep, DocsLoadMarkName>> = {
  bootstrap: DocsLoadMark.DocumentLoaded,
  baseState: DocsLoadMark.BaseStateSent,
  catchUp: DocsLoadMark.CaughtUp,
  show: DocsLoadMark.EditorShown,
}

/** Before these steps' ends a thrown error is Drive's or the Docs API's; from `frame` on it is the editor's */
const OPENING_STEPS: LoaderStep[] = ['invite', 'acceptInvite', 'node', 'bootstrap']

class LoaderRun {
  private currentStep: LoaderStep = 'invite'
  private node?: NodeEntity
  private role?: DocumentRole
  private session?: DocumentSession
  private editorInvoker?: EditorInvoker
  private editorShown = false
  private editorRendered = false
  private editRefused = false
  private revealed = false
  /** Set by `settle`: no lock call reaches the editor before it is shown */
  private lockStarted = false
  /** Set by a failure: the run dispatches nothing more, and calls the editor no more */
  private failed = false
  /** The latest lock call, from `settle` on */
  private lockCall?: LockCall
  private lastDispatched?: LoaderStatus
  /** Removed when the run ends, by an abort or a failure */
  private listeners: (() => void)[] = []
  private waiters = new Set<() => void>()
  /** Rejects when the signal aborts or the editor fails, ending whatever step awaits it */
  private readonly ended: Promise<never>
  private endRun: (reason: unknown) => void = () => {}
  private readonly startedAt = now()
  private readonly stepDurations: StepDurations = {}
  private stoppedBeforeReveal = false

  constructor(
    private readonly deps: LoaderDeps,
    private readonly io: LoaderIO,
  ) {
    this.ended = new Promise<never>((_, reject) => (this.endRun = reject))
    this.ended.catch(() => {})
    if (io.collapseLock) {
      this.listen(io.collapseLock.subscribe(() => this.syncLock()))
    }
    this.whenAborted(() => {
      this.endRun(io.signal.reason)
      this.removeListeners()
    })
  }

  /**
   * Runs one step: dispatches it, awaits `fn` or the run's end, then measures it as `docs-loader:<name>`, places its
   * mark and logs it. After an abort it does none of these.
   */
  async step<T>(name: LoaderStep, fn: () => Promise<T>): Promise<T> {
    this.io.signal.throwIfAborted()
    this.currentStep = name
    this.publish()
    const start = now()
    try {
      const result = await Promise.race([fn(), this.ended])
      this.io.signal.throwIfAborted()
      const mark = STEP_MARKS[name]
      if (mark) {
        markDocsLoad(mark)
      }
      const durationMs = measureStep(name, start)
      this.recordStep(name, durationMs, false)
      this.deps.logger.info('Document load step done', { step: name, durationMs })
      return result
    } catch (error) {
      if (error instanceof LoaderFailureError && error.reason === 'spreadsheet') {
        // No failure: the page goes to /sheet
        this.deps.logger.info('Document load step ended on a spreadsheet', { step: name })
      } else if (!this.io.signal.aborted) {
        const durationMs = measureStep(name, start)
        this.recordStep(name, durationMs, true)
        this.deps.logger.error('Document load step failed', { step: name, durationMs }, error as Error)
      }
      throw error
    }
  }

  /**
   * The `invite`, `acceptInvite` when an invite is found, `node` and `bootstrap` steps, in that order. The invite steps
   * come first, so that every read of the document has the access an accepted invite gives. Then an Early Start: the SDK prefetches the bootstrap's Docs API
   * reads beside the node step, which they don't need, and the session's bootstrap takes them. Confirmed at once, so
   * the realtime token is fetched beside the node step too: a document in the trash then gets one refused token
   * request, which costs less than waiting for the node step on every open. Ended here too, for a run that opens no
   * session. Resolves `false` for a document in the trash, or a visitor sent to its private URL.
   */
  async open(): Promise<boolean> {
    const { deps } = this
    if (deps.publicLink) {
      return this.openPublicLink(deps.publicLink)
    }
    if (deps.takeInviteJustAccepted?.()) {
      deps.logger.info('An invite to the document was accepted before the redirect here, not checking again')
    } else {
      await this.checkAndAcceptInvite(deps.invitations, deps.nodeMeta)
    }
    const prefetch = deps.client.prefetchBootstrap(deps.nodeMeta)
    prefetch.confirm()
    const loadStart = now()
    try {
      const { node, role } = await this.step('node', () => this.readNode(deps))
      if (node.trashTime) {
        this.openTrashed(node, role)
        return false
      }
      await this.step('bootstrap', () =>
        this.bootstrap(
          () =>
            deps.client.createSession({
              documentType: LOADER_DOCUMENT_TYPE,
              nodeMeta: deps.nodeMeta,
              prefetch,
              // Comments are on for admins and editors only. As on /doc, a viewer gets none: no button, panel or marks.
              ...((this.role === 'Admin' || this.role === 'Editor') && {
                comments: { getDocumentNameForEmails: deps.getDocumentName },
              }),
              // As /doc squashes on dev and black. Mirrors `packages/docs-core/lib/Types/SquashingConstants.ts`, its
              // `GetCommitDULimit`.
              ...(isDevOrBlack() && { commitDuLimit: 50 }),
            }),
          async () => getDocumentRole(await deps.drive.getNodeHierarchy(nodeUid(deps.nodeMeta))),
        ),
      )
      this.reportLoadTime(loadStart)
      return true
    } finally {
      prefetch.end()
    }
  }

  /**
   * The `node` and `bootstrap` steps through a share link. No Early Start: every public read needs the share-URL
   * session first. Adapted from `packages/docs-core/lib/Services/DocumentLoader/PublicDocLoader.ts`, its redirect for
   * access of one's own, before any session opens.
   */
  async openPublicLink(link: PublicLinkLoaderDeps): Promise<boolean> {
    const { redirect } = await this.step('node', () => this.readPublicNode(link))
    if (redirect) {
      this.deps.logger.info('Visitor has access of their own, redirecting to the private document')
      this.dispatch({ name: 'redirecting' })
      link.openPrivately(redirect)
      return false
    }
    // Once the share link's node is known to be a text document the visitor can't reach as a member, and only for a
    // viewer, as on /doc: an editor link's visitor edits already. Nothing of the document is read privately before it.
    const { signedIn } = link
    if (
      signedIn &&
      this.role === 'Viewer' &&
      (await this.checkAndAcceptInvite(signedIn.invitations, signedIn.nodeMeta))
    ) {
      // No Redirecting…: the screen stays on Accepting invitation… until the private page loads
      this.deps.logger.info('Visitor accepted an invite, redirecting to the private document')
      link.openPrivately(signedIn.nodeMeta, { inviteAccepted: true })
      return false
    }
    // The link's role is read once, from the share-URL sign-in, so a rebootstrap doesn't read it again
    await this.step('bootstrap', () =>
      this.bootstrap(() =>
        link.client.createSession({
          documentType: LOADER_DOCUMENT_TYPE,
          nodeMeta: link.nodeMeta,
          // Comments for a public editor, as /doc loads them behind `DocsPublicEditing`, which an editor needs. A
          // viewer gets none, as a member viewer: /doc fetches a public viewer's and never shows them.
          ...(this.role === 'Editor' && { comments: { getDocumentNameForEmails: link.getDocumentName } }),
        }),
      ),
    )
    return true
  }

  /**
   * The `invite` step, then `acceptInvite` when it finds one: accepts the user's pending invite to the document before
   * anything of it is read. No invite, or a check or an acceptance that fails, leaves the open as it was: a user without
   * access then gets the no-access page from the node step.
   * `/doc` (`applications/docs/src/app/components/document/DocumentViewer/DocumentViewer.tsx`) runs its gate only
   * behind a flag, and otherwise accepts after a refused load, then reloads the page; here it runs first, alone.
   */
  async checkAndAcceptInvite(invitations: Invitations, nodeMeta: PrivateNodeMeta): Promise<boolean> {
    const { logger } = this.deps
    const invitationUids = await this.step('invite', async () => {
      try {
        const found = await invitations.find(nodeMeta, this.io.signal)
        if (found.length === 0) {
          logger.info('No pending invite to accept')
        }
        return found
      } catch (error) {
        this.io.signal.throwIfAborted()
        logger.warn('Failed to check for a pending invite to the document', error as Error)
        return []
      }
    })
    if (invitationUids.length === 0) {
      return false
    }
    // One at a time, the document's own first, so a folder's failing never keeps the user out of the document
    return this.step('acceptInvite', async () => {
      let accepted = 0
      try {
        for (const invitationUid of invitationUids) {
          await invitations.accept(invitationUid)
          accepted++
        }
      } catch (error) {
        this.io.signal.throwIfAborted()
        logger.warn('Failed to accept a pending invite to the document', error as Error)
      }
      if (accepted > 0) {
        logger.info('Accepted a pending invite to the document', { accepted })
      }
      return accepted > 0
    })
  }

  /** v0's load-time metric for a member's open, once its session has opened: skipped without a clock */
  private reportLoadTime(start: number | undefined) {
    const end = now()
    if (start !== undefined && end !== undefined && this.session) {
      reportLoadTime(start, end, this.session.getBaseState().updates.length)
    }
  }

  /** The node is the last item of its hierarchy, so one read gives both it and the user's role */
  async readNode(deps: PrivateLoaderDeps): Promise<{ node: NodeEntity; role: DocumentRole }> {
    const uid = nodeUid(deps.nodeMeta)
    const hierarchy = await deps.drive.getNodeHierarchy(uid)
    const node = hierarchy.at(-1)
    if (node?.uid !== uid) {
      throw new Error('The node hierarchy does not end with the document')
    }
    this.requireTextDocument(node)
    this.node = node
    this.role = getDocumentRole(hierarchy)
    return { node, role: this.role }
  }

  /** The share-URL client's node, and where a visitor with access of their own goes instead */
  async readPublicNode(link: PublicLinkLoaderDeps): Promise<{ redirect?: PrivateNodeMeta }> {
    const node = await link.getNode()
    this.requireTextDocument(node)
    if (await link.hasAccessOfOwn(node)) {
      const { volumeId, nodeId } = splitNodeUid(node.uid)
      return { redirect: { volumeId, linkId: nodeId } }
    }
    this.node = node
    this.role = getPublicDocumentRole(link)
    return {}
  }

  openTrashed(node: NodeEntity, role: DocumentRole) {
    this.deps.logger.info('Document is in trash, opening no session')
    this.dispatch({ name: 'trashed', node, role })
  }

  /**
   * A base state with an unreadable update fails, since showing the rest would pass an incomplete document as whole.
   * The session is disconnected when the run is aborted, once bootstrapped if it was still bootstrapping. `readRole`,
   * when given, reads the role again after each rebootstrap.
   */
  async bootstrap(
    createSession: () => PendingSession | PendingPublicSession,
    readRole?: () => Promise<DocumentRole>,
  ): Promise<void> {
    const { logger } = this.deps
    const pending = createSession()
    const unreadableBaseStateUuids: string[] = []
    this.listen(
      pending.on('updateUnreadable', ({ uuid, origin }) => {
        if (!this.session) {
          countUnreadableUpdate(origin, this.deps.publicLink ? 'public' : 'private')
        }
        if (origin === 'baseState') {
          // A static message, without the uuid, so that Sentry groups these in one issue rather than one per update
          logger.error(new Error('Base state DU could not be read'), { origin })
          unreadableBaseStateUuids.push(uuid)
          return
        }
        logger.warn('Live DU could not be read', { uuid, origin })
      }),
    )

    const session = await pending.bootstrap()
    if (this.io.signal.aborted || unreadableBaseStateUuids.length > 0) {
      this.disconnect(session)
      this.io.signal.throwIfAborted()
      throw new LoaderFailureError('unreadableUpdate')
    }
    this.whenAborted(() => this.disconnect(session))
    this.session = session
    this.listen(session.subscribe(() => this.onSessionChange()))
    this.listen(
      session.on('refusal', () => {
        this.editRefused = true
        this.syncLock()
        this.publish()
      }),
    )
    if (readRole) {
      this.listen(this.rereadRoleAfterRebootstraps(session, readRole))
    }
  }

  async buildBridge(hidden: HiddenWatch): Promise<EditorInvoker> {
    const editorFrame = await frameReadyInTime(this.io, hidden)
    const session = this.requireSession()
    const bridge = new ClientEditorBridge(
      editorFrame,
      createClientHandler({
        ...this.deps.bridgeHandlers,
        editorFrame,
        comments: commentsOf(session),
        sendUpdate: (update) => session.sendUpdate(update),
        onEditorError: (error) => this.failEditor(error),
        onEditorRendered: () => {
          this.editorRendered = true
          this.markIfEditable()
          this.notify()
        },
      }),
      this.deps.logger,
    )
    this.listen(() => bridge.destroy())
    return bridge.editorInvoker
  }

  /** Sends the base state, then forwards what the session receives, so the editor gets updates after it, in order */
  async sendBaseState(editorInvoker: EditorInvoker): Promise<void> {
    const session = this.requireSession()
    // One at a time, so each update gets the invoker's whole timeout rather than sharing it with the rest
    for (const { content } of session.getBaseState().updates) {
      await editorInvoker.receiveMessage({ type: { wrapper: 'du' }, content, origin: DocUpdateOrigin.BaseCommit })
    }
    this.io.signal.throwIfAborted()

    const sendToEditor = (content: Uint8Array<ArrayBuffer>, origin?: DocUpdateOrigin) => {
      editorInvoker
        .receiveMessage({ type: { wrapper: 'du' }, content, origin })
        .catch((error) => this.failEditor(error))
    }
    this.listen(session.on('update', ({ content }) => sendToEditor(content)))
    this.listen(
      session.on('baseStateReplaced', ({ base }) => {
        this.deps.logger.info('Merging a replaced base state into the editor', { updates: base.updates.length })
        base.updates.forEach(({ content }) => sendToEditor(content, DocUpdateOrigin.BaseCommit))
      }),
    )
    this.editorInvoker = editorInvoker
  }

  /**
   * As docs-core's EditorController, waits for RTS to replay the edits it has not committed yet: before that the
   * editor may hold nothing. A connect that rejects has stopped the session, which the status shows. A share link's
   * session with `DocsPublicEditing` off never connects: the base state is all there is.
   */
  async catchUp(): Promise<void> {
    const session = this.requireSession()
    if (this.deps.publicLink && !this.deps.publicLink.publicEditing) {
      this.deps.logger.info('Public editing is off, viewing the latest commit without connecting')
      return
    }
    session.connect().catch((error) => {
      if (this.io.signal.aborted) {
        return
      }
      // A stop is useSessionTelemetry's to report to Sentry, with its condition; any other rejection is a bug
      if (session.getSnapshot().status.name === 'stopped') {
        this.deps.logger.warn('Failed to connect the document session', error)
      } else {
        this.deps.logger.error('Failed to connect the document session', error)
      }
    })
    await this.until(() => session.getSnapshot().caughtUp)
  }

  /**
   * Initializes the editor for the user's role with the updates it holds. A viewer's read-only preview copies the
   * editor's content as it initializes and throws on an empty one (Lexical #38), so only once it holds the whole
   * document. An anonymous visitor has no address: the editor gets /doc's anonymous one. Mirrors
   * `packages/docs-core/lib/Services/Orchestrator/EditorOrchestrator.ts`, its `userAddress`.
   */
  async initializeEditor(): Promise<void> {
    const editorInvoker = this.requireEditorInvoker()
    this.deps.sendEditorBasics(editorInvoker, { hasComments: commentsOf(this.requireSession()) !== undefined })
    const { userOwnAddress } = this.requireSession().getNodeMeta()
    await editorInvoker.initializeEditor(
      GenerateUUID(),
      userOwnAddress ?? AnonymousUserEmail,
      this.requireRole(),
      Boolean(this.deps.publicLink),
      this.deps.appVersion,
    )
    // Not before: the editor throws on a call before it is initialized, and reads the threads itself once it mounts
    const comments = commentsOf(this.requireSession())
    if (comments) {
      this.listen(pushCommentsToEditor(comments, editorInvoker, this.deps.logger))
    }
  }

  /** Shows the editor, still locked, and has it broadcast its presence so peers see the user at once */
  async showEditor(): Promise<void> {
    const editorInvoker = this.requireEditorInvoker()
    await editorInvoker.showEditor()
    this.editorShown = true
    editorInvoker.broadcastPresenceState().catch((error) => {
      if (!this.io.signal.aborted) {
        this.deps.logger.warn('Failed to have the editor broadcast its presence', error)
      }
    })
  }

  /**
   * Starts the lock, and waits until the editor rendered its Lexical editor (its first `updateFrameSize`) and answered
   * the latest lock call, a lock or an unlock, with the session not stopped
   */
  async settle(): Promise<void> {
    this.lockStarted = true
    this.syncLock(true)
    const session = this.requireSession()
    await this.until(() =>
      isRevealPoint({
        editorShown: this.editorShown,
        editorRendered: this.editorRendered,
        lockCall: this.lockCall,
        sessionStatus: session.getSnapshot().status,
      }),
    )
  }

  /**
   * The Reveal Point: the Loading Screen lifts, and stays lifted whatever the session does next. `hidden` says whether
   * the page was hidden at any time since the run started.
   */
  reveal(hidden: boolean) {
    this.revealed = true
    markDocsLoad(DocsLoadMark.Revealed)
    this.publish()
    this.reportIfSlow(hidden)
  }

  /** Keeps the editor in sync with the session, through the listeners the steps added, until the run ends */
  async keepInSync(): Promise<never> {
    return this.ended
  }

  fail(error: unknown) {
    if (this.io.signal.aborted) {
      return
    }
    const reason = this.failureReason(error)
    this.failed = true
    const session = reason === 'editorFailed' ? this.session : undefined
    this.removeListeners()
    if (this.revealed) {
      this.deps.logger.error('Failed to keep the document in the editor', error as Error)
    }
    // A failed editor is gone, so peers must stop seeing its last cursor, which the session would keep broadcasting
    session?.setPresence(null)
    const frameWait = error instanceof EditorFrameNotReadyError ? error.frameWait : undefined
    this.dispatch({ name: 'failed', reason, session, ...(frameWait && { frameWait }) })
  }

  private failureReason(error: unknown): LoaderFailure {
    if (error instanceof LoaderFailureError) {
      return error.reason
    }
    return OPENING_STEPS.includes(this.currentStep) ? classifyBootstrapError(error) : 'editorFailed'
  }

  private failEditor(error: Error) {
    this.endRun(error)
  }

  /** Before the step's log line, so a Sentry event the line causes has the step's breadcrumb */
  private recordStep(step: LoaderStep, durationMs: number | undefined, failed: boolean) {
    if (durationMs !== undefined) {
      this.stepDurations[step] = durationMs
    }
    addLoadStepBreadcrumb(step, durationMs, failed)
  }

  /** Skipped without a clock, as the load-time metric is */
  private reportIfSlow(hidden: boolean) {
    const end = now()
    const { session, role } = this
    if (this.startedAt === undefined || end === undefined || !session || !role) {
      return
    }
    const { updates } = session.getBaseState()
    reportSlowLoad({
      totalMs: end - this.startedAt,
      steps: this.stepDurations,
      visibility: this.deps.publicLink ? 'public' : 'private',
      role,
      updates: updates.length,
      baseStateBytes: updates.reduce((bytes, { content }) => bytes + content.byteLength, 0),
      hidden,
      stopped: this.stoppedBeforeReveal,
    })
  }

  private onSessionChange() {
    this.syncLock()
    this.publish()
    this.notify()
  }

  /**
   * The lock follows `isLocked` from `settle` on: a change calls the editor again, and `force` calls it with an
   * unchanged lock, as after the role is read again. Only the answer to the latest call counts.
   */
  private syncLock(force = false) {
    const { editorInvoker, session, role } = this
    if (!this.lockStarted || this.failed || !editorInvoker || !session || !role) {
      return
    }
    const locked = isLocked({
      snapshot: session.getSnapshot(),
      role,
      editRefused: this.editRefused,
      collapsing: this.io.collapseLock?.held() ?? false,
    })
    if (!force && this.lockCall?.locked === locked) {
      return
    }

    const call = { locked, answered: false }
    this.lockCall = call
    editorInvoker.changeLockedState(locked).then(
      () => {
        if (this.lockCall !== call || this.failed || this.io.signal.aborted) {
          return
        }
        call.answered = true
        this.markIfEditable()
        this.notify()
      },
      (error) => this.failEditor(error),
    )
  }

  /** `docs-load:editor-editable`: the editor shown and rendered, and its answer to the latest lock call an unlock */
  private markIfEditable() {
    if (this.editorShown && this.editorRendered && this.lockCall?.answered && !this.lockCall.locked) {
      markDocsLoad(DocsLoadMark.EditorEditable)
    }
  }

  /**
   * The SDK rebootstraps when the user's access changes, so the role is read again each time the status leaves
   * `opening`. Only the latest read counts, and one that fails keeps the role. A read applies the lock again even when
   * the role is unchanged.
   */
  private rereadRoleAfterRebootstraps(session: DocumentSession, readRole: () => Promise<DocumentRole>): () => void {
    let rebootstrapping = session.getSnapshot().status.name === 'opening'
    let latestRead = 0

    return session.subscribe(({ status }) => {
      if (status.name === 'opening') {
        rebootstrapping = true
        return
      }
      if (!rebootstrapping) {
        return
      }
      rebootstrapping = false
      const read = ++latestRead
      readRole().then(
        (role) => {
          if (this.io.signal.aborted || read !== latestRead) {
            return
          }
          this.role = role
          this.deps.logger.info('Read the role again after a rebootstrap', { role: this.role })
          this.publish()
          this.syncLock(true)
        },
        (error) => {
          if (!this.io.signal.aborted) {
            this.deps.logger.warn('Failed to read the role again after a rebootstrap', error)
          }
        },
      )
    })
  }

  private publish() {
    if (this.failed) {
      return
    }
    const status = this.status()
    this.stoppedBeforeReveal ||= status.name === 'stopped'
    const last = this.lastDispatched
    if (last && shallowEqual(last, status)) {
      return
    }
    this.dispatch(status)
  }

  private status(): LoaderStatus {
    const { node, role, session, editorInvoker, editRefused } = this
    if (this.revealed && node && role && session && editorInvoker) {
      return { name: 'revealed', node, role, session, editorInvoker, editRefused }
    }
    const opened = { node, role, session, editorInvoker }
    const status = session?.getSnapshot().status
    return status?.name === 'stopped'
      ? { name: 'stopped', step: this.currentStep, condition: status.condition, retryable: status.retryable, ...opened }
      : { name: 'loading', step: this.currentStep, ...opened }
  }

  private dispatch(status: LoaderStatus) {
    if (this.io.signal.aborted) {
      return
    }
    this.lastDispatched = status
    this.io.dispatch(status)
  }

  /** Resolves once `condition` holds, checked now and on every change the run is told of */
  private until(condition: () => boolean): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (condition()) {
          this.waiters.delete(check)
          resolve()
        }
      }
      this.waiters.add(check)
      check()
    })
  }

  private notify() {
    this.waiters.forEach((check) => check())
  }

  private listen(removeListener: () => void) {
    if (this.io.signal.aborted) {
      removeListener()
      return
    }
    this.listeners.push(removeListener)
  }

  private removeListeners() {
    this.listeners.splice(0).forEach((removeListener) => removeListener())
    this.waiters.clear()
  }

  /** Runs `fn` when the signal aborts, or at once if it has */
  private whenAborted(fn: () => void) {
    if (this.io.signal.aborted) {
      fn()
      return
    }
    this.io.signal.addEventListener('abort', fn, { once: true })
  }

  private disconnect(session: DocumentSession) {
    session.disconnect().catch((error) => this.deps.logger.warn('Failed to disconnect the document session', error))
  }

  /** Only a text document opens: a spreadsheet goes to `/sheet`, anything else is `unsupported` */
  private requireTextDocument(node: NodeEntity) {
    if (isProtonDocsSpreadsheet(node.mediaType ?? '')) {
      this.deps.logger.info('Node is a spreadsheet, which /sheet opens')
      throw new LoaderFailureError('spreadsheet')
    }
    if (!isProtonDocsDocument(node.mediaType ?? '')) {
      this.deps.logger.info('Node is not a text document', { mediaType: node.mediaType })
      throw new LoaderFailureError('unsupported')
    }
  }

  private requireSession(): DocumentSession {
    if (!this.session) {
      throw new Error('No session before the bootstrap step')
    }
    return this.session
  }

  private requireEditorInvoker(): EditorInvoker {
    if (!this.editorInvoker) {
      throw new Error('No editor before the base state step')
    }
    return this.editorInvoker
  }

  private requireRole(): DocumentRole {
    if (!this.role) {
      throw new Error('No role before the node step')
    }
    return this.role
  }
}

function nodeUid({ volumeId, linkId }: PrivateNodeMeta) {
  return generateNodeUid(volumeId, linkId)
}

/**
 * Resolves with the editor frame once it's ready, or rejects first: EDITOR_FRAME_LOADED_READY_TIMEOUT_MS after its
 * latest `load` (one before the call counts from when it came), EDITOR_FRAME_READY_TIMEOUT_MS after the call, or at
 * once on abort
 */
async function frameReadyInTime(
  { frame, frameLoads, signal }: LoaderIO,
  hidden: HiddenWatch,
): Promise<HTMLIFrameElement> {
  const notReady = (message: string, rule: FallbackFrameWait['rule']) => {
    const loadedAt = frameLoads.latestAt()
    return new EditorFrameNotReadyError(message, {
      rule,
      ...(loadedAt !== undefined && { sinceLoadMs: Math.round(performance.now() - loadedAt) }),
      hidden: hidden.seen(),
    })
  }
  const silent = silentAfterLoad(frameLoads, notReady)
  try {
    return await within(Promise.race([frame, silent.promise]), EDITOR_FRAME_READY_TIMEOUT_MS, signal, (message) =>
      notReady(message, 'cap'),
    )
  } finally {
    silent.stop()
  }
}

/** The frame step's failure: the editor frame wasn't ready in time, and how the step waited for it */
export class EditorFrameNotReadyError extends Error {
  constructor(
    message: string,
    readonly frameWait: FallbackFrameWait,
  ) {
    super(message)
    this.name = 'EditorFrameNotReadyError'
  }
}

type HiddenWatch = { seen: () => boolean; stop: () => void }

/** Whether the page has been hidden since the call, where the browser throttles its timers and the frame's */
function watchHidden(): HiddenWatch {
  let hidden = document.visibilityState === 'hidden'
  const onChange = () => {
    hidden ||= document.visibilityState === 'hidden'
  }
  document.addEventListener('visibilitychange', onChange)
  return { seen: () => hidden, stop: () => document.removeEventListener('visibilitychange', onChange) }
}

/** Rejects EDITOR_FRAME_LOADED_READY_TIMEOUT_MS after the frame's latest `load`, until stopped */
function silentAfterLoad(
  frameLoads: FrameLoads,
  notReady: (message: string, rule: 'loaded') => Error,
): { promise: Promise<never>; stop: () => void } {
  let timeout: ReturnType<typeof setTimeout> | undefined
  let unsubscribe = () => {}
  const promise = new Promise<never>((_, reject) => {
    // The page the frame loaded last is the one that must answer
    const waitFromLatestLoad = () => {
      const loadedAt = frameLoads.latestAt()
      if (loadedAt === undefined) {
        return
      }
      clearTimeout(timeout)
      timeout = setTimeout(
        () =>
          reject(
            notReady(
              `Editor frame was not ready within ${EDITOR_FRAME_LOADED_READY_TIMEOUT_MS} ms of loading`,
              'loaded',
            ),
          ),
        Math.max(0, loadedAt + EDITOR_FRAME_LOADED_READY_TIMEOUT_MS - performance.now()),
      )
    }
    unsubscribe = frameLoads.subscribe(waitFromLatestLoad)
    waitFromLatestLoad()
  })
  return {
    promise,
    stop: () => {
      clearTimeout(timeout)
      unsubscribe()
    },
  }
}

/**
 * Resolves with `promise`, or rejects once `ms` pass first (with `timeoutError`'s error, if given), or at once on abort,
 * so nothing builds on a late frame
 */
export function within<T>(
  promise: Promise<T>,
  ms: number,
  signal: AbortSignal,
  timeoutError: (message: string) => Error = (message) => new Error(message),
): Promise<T> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timeout = setTimeout(() => reject(timeoutError(`Editor frame was not ready within ${ms} ms`)), ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeout)
        reject(signal.reason)
      },
      { once: true },
    )
    promise.then(
      (value) => {
        clearTimeout(timeout)
        resolve(value)
      },
      (error) => {
        clearTimeout(timeout)
        reject(error)
      },
    )
  })
}

function now(): number | undefined {
  try {
    return performance.now()
  } catch {
    return undefined
  }
}

/** One `docs-loader:<step>` measure per step on the page's time line: a retry remount's run replaces the last one's */
function clearLoaderMeasures() {
  try {
    performance
      .getEntriesByType('measure')
      .filter(({ name }) => name.startsWith(LOADER_MEASURE_PREFIX))
      .forEach(({ name }) => performance.clearMeasures(name))
  } catch {
    // No User Timing: nothing to clear
  }
}

/** Places the measure `docs-loader:<step>` from `start` to now and returns its duration; skipped, never thrown */
function measureStep(step: LoaderStep, start: number | undefined): number | undefined {
  if (start === undefined) {
    return undefined
  }
  try {
    return performance.measure(`${LOADER_MEASURE_PREFIX}${step}`, { start, end: performance.now() }).duration
  } catch {
    // No User Timing: the load goes on without the measure
    return undefined
  }
}

function shallowEqual(a: object, b: object): boolean {
  const aEntries = Object.entries(a)
  return (
    aEntries.length === Object.keys(b).length &&
    aEntries.every(([key, value]) => (b as Record<string, unknown>)[key] === value)
  )
}
