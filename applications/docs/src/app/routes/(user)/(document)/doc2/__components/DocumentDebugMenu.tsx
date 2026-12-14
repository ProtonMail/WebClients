import { type ReactNode, Suspense, lazy, useEffect, useState } from 'react'

import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner'
import { Button } from '@proton/atoms/Button/Button'
import { Badge } from '@proton/components/components/badge/Badge'
import Details from '@proton/components/components/container/Details'
import Summary from '@proton/components/components/container/Summary'
import { IcCogWheel } from '@proton/icons/icons/IcCogWheel'
import { IcCross } from '@proton/icons/icons/IcCross'
import { IcMinus } from '@proton/icons/icons/IcMinus'
import downloadFile from '@proton/shared/lib/helpers/downloadFile'
import humanSize from '@proton/shared/lib/helpers/humanSize'
import { DocsApiError, SeedError, SquashError, version } from '@proton-docs/realtime-sdk'
import type { Session, SessionDiagnostics, SessionSnapshot } from '@proton-docs/realtime-sdk'

import { EngineSetting } from '~/components/document/EngineSetting'
import { useApplication } from '~/utils/application-context'

import type { EditorInvoker } from '../__utils/EditorInvoker'
import { ALREADY_HAS_A_COMMIT } from '../__utils/convertFile'
import { downloadLogs, getAllUpdatesZip, getBaseCommitZip, getObfuscatedUpdatesZip } from '../__utils/debugDownloads'
import type { SeedingClient } from '../__utils/documentFileActions'
import { getUpdateTimeline } from '../__utils/updateTimeline'

const UpdateReplayTool = lazy(() => import('./UpdateReplayTool'))

export type DocumentDebugMenuProps = {
  session: Pick<
    Session,
    | 'config'
    | 'squash'
    | 'collapseBaseCommit'
    | 'exportDebugArtifacts'
    | 'getBaseState'
    | 'getHistory'
    | 'getDiagnostics'
    | 'getNodeMeta'
    | 'sendUpdate'
    | 'debug'
  >
  snapshot: SessionSnapshot
  editorInvoker: Pick<
    EditorInvoker,
    | 'getClientId'
    | 'getYDocAsJSON'
    | 'getCurrentEditorState'
    | 'getDocumentState'
    | 'toggleDebugTreeView'
    | 'receiveMessage'
  >
  client: SeedingClient
}

type SquashState = 'squashing' | 'squashed' | { nothingToMerge: number } | { failed: string }
type CollapseState = 'collapsing' | 'collapsed' | 'unchanged' | { failed: string }
type SeedState = 'seeding' | { seeded: string } | 'alreadyHasCommit' | 'noResponse' | { failed: string }
type CloseState = { closed: number } | 'notConnected'

/** /doc's default close code: a normal closure */
const DEFAULT_CLOSE_CODE = 1000

/** The tracked size that size-locks a session, as the SDK's `Editability` documents it */
const SIZE_LOCK_BYTES = 24_000_000

/** As `Session.squash` documents it: it keeps the oldest half, rounded down, merges the rest, and skips merging one */
function isWorthSquashing(updateCount: number) {
  return updateCount - Math.floor(updateCount * 0.5) >= 2
}

/**
 * /doc's debug menu for doc2, on the realtime SDK. Adapted from
 * `applications/docs/src/app/components/document/DocumentViewer/DebugMenu.tsx`. Like /doc's, it is in English only, for
 * the engineers who turn debug mode on. It reads the document only on a click, and logs none of it.
 */
export function DocumentDebugMenu({ session, snapshot, editorInvoker, client }: DocumentDebugMenuProps) {
  const { logger } = useApplication()
  const [isOpen, setIsOpen] = useState(false)
  const [editorClientId, setEditorClientId] = useState<number>()
  const [squashState, setSquashState] = useState<SquashState>()
  const [collapseState, setCollapseState] = useState<CollapseState>()
  const [seedState, setSeedState] = useState<SeedState>()
  const [commitRequested, setCommitRequested] = useState<boolean>()
  const [closeCode, setCloseCode] = useState(String(DEFAULT_CLOSE_CODE))
  const [closeState, setCloseState] = useState<CloseState>()
  const [showUpdateReplayTool, setShowUpdateReplayTool] = useState(false)
  const [diagnostics, setDiagnostics] = useState<SessionDiagnostics>()

  useEffect(() => {
    if (!isOpen) {
      return
    }
    editorInvoker.getClientId().then(setEditorClientId, (error) => logger.error('Debug menu action failed', error))
  }, [editorInvoker, isOpen, logger])

  // Read once per opening: reopen the menu for newer values
  useEffect(() => {
    setDiagnostics(isOpen ? session.getDiagnostics() : undefined)
  }, [isOpen, session])

  const logFailure = (action: () => Promise<void>) => () => {
    action().catch((error) => logger.error('Debug menu action failed', error))
  }

  const copyAsJSON = (read: () => Promise<unknown>) =>
    logFailure(async () => navigator.clipboard.writeText(JSON.stringify(await read())))

  const squash = async () => {
    setSquashState('squashing')
    const updateCount = session.getBaseState().updates.length
    try {
      await session.squash()
      setSquashState(isWorthSquashing(updateCount) ? 'squashed' : { nothingToMerge: updateCount })
    } catch (error) {
      if (error instanceof SquashError) {
        setSquashState({ failed: error.reason })
        return
      }
      logger.error('Debug menu squash failed', error as Error)
      setSquashState({ failed: 'unexpected error, see the logs' })
    }
  }

  // Delete older revisions without its lock, its confirmation or its reload: the page goes on with the session it has
  const collapse = async () => {
    setCollapseState('collapsing')
    try {
      const result = await session.collapseBaseCommit()
      logger.info('Debug menu collapse done', { result })
      setCollapseState(result)
    } catch (error) {
      if (error instanceof SquashError) {
        logger.warn('Debug menu collapse failed', { reason: error.reason })
        setCollapseState({ failed: error.reason })
        return
      }
      logger.error('Debug menu collapse failed', error as Error)
      setCollapseState({ failed: 'unexpected error, see the logs' })
    }
  }

  // Seeds the editor's whole state as the document's first commit, as /doc's Create Initial Commit does. The Docs API
  // refuses it for a document that has a commit, and keeps that one. The open session doesn't take the new commit.
  const createInitialCommit = async () => {
    setSeedState('seeding')
    try {
      const { volumeId, linkId } = session.getNodeMeta()
      const state = await editorInvoker.getDocumentState()
      const { commitId } = await client.seedInitialCommit({ nodeMeta: { volumeId, linkId }, state })
      logger.info('Debug menu seeded an initial commit', { commitId })
      setSeedState({ seeded: commitId })
    } catch (error) {
      if (error instanceof DocsApiError && error.code === ALREADY_HAS_A_COMMIT) {
        setSeedState('alreadyHasCommit')
        return
      }
      // The commit may have been written: seeding again is safe, and answers that it has one if it was
      if (error instanceof DocsApiError && error.status === undefined) {
        setSeedState('noResponse')
        return
      }
      if (error instanceof SeedError) {
        setSeedState({ failed: error.reason })
        return
      }
      logger.error('Debug menu seed failed', error as Error)
      setSeedState({ failed: 'unexpected error, see the logs' })
    }
  }

  // RTS acts on it only where it runs as internal, and says nothing either way
  const requestServerCommit = () => {
    const sent = session.debug.requestServerCommit()
    logger.info('Debug menu requested a commit from RTS', { sent })
    setCommitRequested(sent)
  }

  // The session recovers as from RTS's own close with that code: /doc's Close Connection, for any code on any env
  const closeConnection = () => {
    const code = Number(closeCode)
    const closed = session.debug.closeConnection(code)
    logger.info('Debug menu closed the connection', { code, closed })
    setCloseState(closed ? { closed: code } : 'notConnected')
  }

  const containerClassName = 'fixed bottom-2 left-2 z-20 flex flex-row-reverse items-end gap-2'

  const updateReplayTool = showUpdateReplayTool && (
    <Suspense fallback={<div>Loading...</div>}>
      <UpdateReplayTool
        onClose={() => setShowUpdateReplayTool(false)}
        editorInvoker={editorInvoker}
        persistUpdate={(update) => session.sendUpdate(update)}
      />
    </Suspense>
  )

  if (!isOpen) {
    return (
      <div className={containerClassName}>
        {updateReplayTool}
        <button
          className="flex items-center justify-center rounded-full border border-[--border-weak] bg-[--background-weak] p-2 hover:bg-[--background-strong]"
          onClick={() => setIsOpen(true)}
          data-testid="debug-menu-button"
        >
          <div className="sr-only">Debug menu</div>
          <IcCogWheel className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <div className={containerClassName}>
      {updateReplayTool}
      <div
        className="flex w-[22rem] max-w-[calc(100vw-1rem)] flex-col flex-nowrap gap-2 rounded border border-[--border-weak] bg-[--background-weak] px-1 py-1 [&_button]:flex [&_button]:items-center [&_button]:justify-between [&_button]:gap-3 [&_button]:text-left"
        data-testid="debug-menu"
      >
        <div className="mt-1 flex items-center justify-between gap-2 px-2 font-semibold">
          <div>Debug menu</div>
          <div className="flex gap-1">
            {showUpdateReplayTool && (
              <button
                className="flex items-center justify-center rounded-full border border-[--border-weak] bg-[--background-weak] p-1 hover:bg-[--background-strong]"
                onClick={() => setIsOpen(false)}
                title="Minimize, keeping the Update Replay Tool open"
              >
                <div className="sr-only">Minimize menu</div>
                <IcMinus className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              className="flex items-center justify-center rounded-full border border-[--border-weak] bg-[--background-weak] p-1 hover:bg-[--background-strong]"
              onClick={() => {
                setIsOpen(false)
                setShowUpdateReplayTool(false)
              }}
            >
              <div className="sr-only">Close menu</div>
              <IcCross className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <div className="mb-1 flex max-h-[min(42rem,calc(100vh-2rem))] flex-col flex-nowrap gap-2 overflow-y-auto px-1 *:flex-shrink-0">
          <EngineSetting />
          <div className="flex flex-col gap-0.5 px-1" data-testid="debug-diagnostics">
            <div className="font-semibold">Diagnostics</div>
            <div className="color-weak text-sm">
              These actions do not modify the open document. Downloads and copied data may contain document content.
            </div>
            <Diagnostic label="Session client ID">{session.config.clientId}</Diagnostic>
            <Diagnostic label="Editor client ID">{editorClientId ?? '…'}</Diagnostic>
            <Diagnostic label="Base commit">{snapshot.baseCommitId ?? 'none'}</Diagnostic>
            <Diagnostic label="Document size">{formatDocumentSize(diagnostics?.documentSize)}</Diagnostic>
            <Diagnostic label="Document updates">{diagnostics?.documentUpdateCount ?? '…'}</Diagnostic>
            <Diagnostic label="Status">{snapshot.status.name}</Diagnostic>
            <Diagnostic label="Delivery">{snapshot.delivery}</Diagnostic>
            <Diagnostic label="SDK version">{version}</Diagnostic>
          </div>

          <Button size="small" onClick={copyAsJSON(() => editorInvoker.getYDocAsJSON())}>
            Copy Y.Doc as JSON
          </Button>
          <Button size="small" onClick={copyAsJSON(() => editorInvoker.getCurrentEditorState())}>
            Copy Editor State as JSON
          </Button>
          <Button size="small" onClick={logFailure(() => editorInvoker.toggleDebugTreeView())}>
            Toggle Tree View
          </Button>
          <Button size="small" onClick={logFailure(() => downloadLogs(editorInvoker))}>
            Download Current State as ZIP
          </Button>
          <Button
            size="small"
            onClick={logFailure(async () =>
              downloadFile(
                new Blob([await editorInvoker.getDocumentState()], { type: 'application/octet-stream' }),
                'yjs-state-as-update.bin',
              ),
            )}
          >
            Download YJS State as One Update
          </Button>
          <Button
            size="small"
            onClick={logFailure(async () =>
              downloadFile(
                await getBaseCommitZip(session.exportDebugArtifacts().baseCommit),
                'document-all-updates-in-base-commit.zip',
              ),
            )}
          >
            Download Base Commit Updates
          </Button>
          <Button
            size="small"
            onClick={logFailure(async () =>
              downloadFile(
                await getAllUpdatesZip(session.getHistory(), session.exportDebugArtifacts().buffer),
                'document-all-updates.zip',
              ),
            )}
          >
            Download All Updates as ZIP
          </Button>
          <Button
            size="small"
            onClick={logFailure(async () =>
              downloadFile(await getUpdateTimeline(session.getHistory()), 'update-timeline.json'),
            )}
          >
            Download Update Metadata
          </Button>
          <Button
            size="small"
            onClick={logFailure(async () =>
              downloadFile(
                await getObfuscatedUpdatesZip(session.getHistory(), session.exportDebugArtifacts().buffer),
                'document-all-updates-obfuscated.zip',
              ),
            )}
          >
            Download Obfuscated Updates
          </Button>

          <Details className="rounded border border-[--signal-danger] bg-[--background-norm]">
            <Summary className="px-2 py-2" classNameChildren="flex items-center justify-between gap-2 font-semibold">
              <span>State-changing actions</span>
              <Badge type="error" className="m-0">
                DANGEROUS
              </Badge>
            </Summary>
            <div className="flex flex-col gap-2 border-t border-[--signal-danger] p-2">
              <Banner variant={BannerVariants.DANGER}>
                <div className="flex flex-col gap-1">
                  <div>
                    Use these actions only when Proton Support or a developer instructs you. They can change the
                    document, discard recovery data, or interrupt syncing. You may not be able to undo the result.
                  </div>
                  <div className="font-semibold">
                    To protect the original, make a copy of the document and run these actions on the copy whenever
                    possible.
                  </div>
                </div>
              </Banner>
              <Button size="small" color="danger" onClick={requestServerCommit} data-testid="commit-with-rts">
                Commit Document with RTS
              </Button>
              {commitRequested !== undefined && (
                <div className="px-1 text-sm" data-testid="commit-with-rts-result">
                  {commitRequested
                    ? 'Commit requested: RTS acts on it only on internal environments, within minutes'
                    : 'Not sent: the session is not connected'}
                </div>
              )}
              <Button size="small" color="danger" onClick={squash} disabled={squashState === 'squashing'}>
                Squash now
              </Button>
              {squashState && (
                <div className="px-1 text-sm" data-testid="squash-result">
                  {squashState === 'squashing' && 'Squashing…'}
                  {squashState === 'squashed' && 'Squashed'}
                  {typeof squashState === 'object' &&
                    ('failed' in squashState
                      ? `Squash failed: ${squashState.failed}`
                      : `Nothing to squash: the base commit has ${squashState.nothingToMerge} updates`)}
                </div>
              )}
              <Button size="small" color="danger" onClick={collapse} disabled={collapseState === 'collapsing'}>
                Collapse base commit
              </Button>
              {collapseState && (
                <div className="px-1 text-sm" data-testid="collapse-result">
                  {collapseState === 'collapsing' && 'Collapsing…'}
                  {collapseState === 'collapsed' && 'Collapsed: reload to open the collapsed commit'}
                  {collapseState === 'unchanged' && 'Unchanged: the collapsed commit would be no smaller'}
                  {typeof collapseState === 'object' && `Collapse failed: ${collapseState.failed}`}
                </div>
              )}
              <Button
                size="small"
                color="danger"
                onClick={createInitialCommit}
                disabled={seedState === 'seeding'}
                data-testid="create-initial-commit"
              >
                Create Initial Commit
              </Button>
              {seedState && (
                <div className="px-1 text-sm" data-testid="seed-result">
                  {seedState === 'seeding' && 'Creating the initial commit…'}
                  {seedState === 'alreadyHasCommit' && 'Not created: the document already has a commit'}
                  {seedState === 'noResponse' && 'No response: the commit may have been created, reload or try again'}
                  {typeof seedState === 'object' &&
                    ('seeded' in seedState
                      ? `Created commit ${seedState.seeded}: reload to open it`
                      : `Create Initial Commit failed: ${seedState.failed}`)}
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="flex shrink-0 items-center gap-1 text-sm">
                  Close code
                  <input
                    type="number"
                    className="w-20 rounded border border-[--border-weak] bg-[--background-norm] px-1"
                    value={closeCode}
                    onChange={(event) => setCloseCode(event.target.value)}
                    data-testid="close-code"
                  />
                </label>
                <Button
                  size="small"
                  color="danger"
                  className="grow"
                  onClick={closeConnection}
                  disabled={!Number.isInteger(Number(closeCode)) || closeCode.trim() === ''}
                  data-testid="close-connection"
                >
                  Close Connection
                </Button>
              </div>
              {closeState && (
                <div className="px-1 text-sm" data-testid="close-connection-result">
                  {closeState === 'notConnected'
                    ? 'Not closed: the session is not connected'
                    : `Closed as if RTS closed it with ${closeState.closed}`}
                </div>
              )}
              <Button size="small" color="danger" onClick={() => setShowUpdateReplayTool(true)}>
                Open Update Replay Tool
              </Button>
            </div>
          </Details>
        </div>
      </div>
    </div>
  )
}

function formatDocumentSize(bytes: number | undefined) {
  if (bytes === undefined) {
    return '…'
  }
  return `${humanSize({ bytes })} (${((bytes / SIZE_LOCK_BYTES) * 100).toFixed(1)}% of the size lock)`
}

type DiagnosticProps = { label: string; children: ReactNode }

function Diagnostic({ label, children }: DiagnosticProps) {
  return (
    <div className="text-sm">
      {label}: <span className="text-monospace">{children}</span>
    </div>
  )
}
