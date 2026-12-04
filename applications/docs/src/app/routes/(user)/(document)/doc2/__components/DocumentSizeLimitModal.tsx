import { type ReactNode, useEffect, useState } from 'react'

import { useNotifications } from '@proton/app-context/useNotifications'
import { Button } from '@proton/atoms/Button/Button'
import ModalTwo from '@proton/components/components/modalTwo/Modal'
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent'
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter'
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader'
import { c } from 'ttag'

import type { DocumentSession } from '../__utils/loadDocument'
import type { CollapseBaseCommit } from '../__utils/useCollapseBaseCommit'
import { getCollapseAttributionText, notifyCollapseFailed } from '../__utils/collapseTexts'

export type DocumentSizeLimitModalProps = {
  /** The session, once the editor shows the document: the modal opens no earlier */
  session: DocumentSession | undefined
  /** Whether the user's role lets them edit: a viewer gets no modal, as on `/doc` */
  canEdit: boolean
  /** Saves the document as docx, once the editor shows it */
  onDownloadCopy: (() => void) | undefined
  /**
   * The page's Delete older revisions, for a signed-in user on a document with a base commit; none on a share link,
   * where the modal is `/doc`'s
   */
  removeOlderRevisions: CollapseBaseCommit | undefined
}

/**
 * Adapted from `applications/docs/src/app/components/document/DocumentSizeLimitModal.tsx`, which imports docs-core:
 * opens, with no close button, the first time per session that the session size-locks, Reached, or Exceeded once the
 * SDK refused an edit for the size limit. A signed-in user who can edit, on a document with a base commit, gets Delete
 * older revisions, Exceeded too (the realtime SDK's escape-size-locked spec, E6), with a line saying they become the
 * author (E7); a collapse that would leave the document too large says so instead (E5).
 */
export function DocumentSizeLimitModal({
  session,
  canEdit,
  onDownloadCopy,
  removeOlderRevisions,
}: DocumentSizeLimitModalProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [exceeded, setExceeded] = useState(false)
  const [staysOverLimit, setStaysOverLimit] = useState(false)
  const { createNotification } = useNotifications()

  useEffect(() => {
    if (!session || !canEdit) {
      return
    }
    // Once per session: a size-locked session stays so, and refuses every edit still on its way, which must not reopen it
    let shown = false
    const open = () => {
      if (!shown) {
        shown = true
        setIsOpen(true)
      }
    }
    const openIfSizeLocked = () => {
      const { editing } = session.getSnapshot()
      if (!editing.allowed && editing.reason === 'sizeLocked') {
        open()
      }
    }
    const removeSnapshotListener = session.subscribe(openIfSizeLocked)
    const removeRefusalListener = session.on('refusal', ({ reason }) => {
      if (reason === 'documentSizeLimitReached') {
        setExceeded(true)
        open()
      }
    })
    // A document size-locked at its bootstrap
    openIfSizeLocked()
    return () => {
      removeSnapshotListener()
      removeRefusalListener()
    }
  }, [session, canEdit])

  if (!canEdit) {
    return null
  }

  const collapsing = removeOlderRevisions?.collapsing ?? false

  const removeOlderRevisionsAndReload = () => {
    void removeOlderRevisions?.collapse('sizeLimit').then((outcome) => {
      if (outcome?.name !== 'failed') {
        return
      }
      if (outcome.reason === 'wouldStayOverLimit') {
        setStaysOverLimit(true)
      } else {
        notifyCollapseFailed(createNotification)
      }
    })
  }

  const downloadButton = onDownloadCopy && (
    <Button color="norm" disabled={collapsing} onClick={onDownloadCopy}>
      {c('Action').t`Download a copy (as docx)`}
    </Button>
  )
  const exceededText = onDownloadCopy
    ? c('Info')
        .t`This document has grown too large, and your latest changes couldn’t be saved. Download a copy to keep your work.`
    : c('Info')
        .t`This document has grown too large, and your latest changes couldn’t be saved. Copy any work you need to keep it.`
  const reachedText = c('Info')
    .t`This document has grown too large to edit. You can remove older revisions to continue editing.`
  const close = () => setIsOpen(false)
  const deleteButton = (color: 'norm' | 'weak') =>
    removeOlderRevisions && (
      <Button
        color={color}
        loading={collapsing}
        onClick={removeOlderRevisionsAndReload}
        data-testid="delete-older-revisions"
      >
        {c('Action').t`Delete older revisions`}
      </Button>
    )

  let title: string
  let text: string
  let footer: ReactNode
  if (staysOverLimit) {
    title = c('Title').t`Document Size Limit Exceeded`
    text = onDownloadCopy
      ? c('Info')
          .t`Removing older revisions wouldn’t make this document small enough to edit. Download a copy to keep your work.`
      : c('Info')
          .t`Removing older revisions wouldn’t make this document small enough to edit. Copy any work you need to keep it.`
    footer = (
      <>
        {downloadButton}
        <Button onClick={close}>{c('Action').t`Okay`}</Button>
      </>
    )
  } else if (exceeded) {
    title = c('Title').t`Document Size Limit Exceeded`
    text = exceededText
    footer = (
      <>
        {/* One group, so the footer keeps Okay apart as with two buttons */}
        <div className="flex gap-2">
          {downloadButton}
          {deleteButton(onDownloadCopy ? 'weak' : 'norm')}
        </div>
        <Button disabled={collapsing} onClick={close}>{c('Action').t`Okay`}</Button>
      </>
    )
  } else {
    title = c('Title').t`Document Size Limit Reached`
    text = reachedText
    footer = (
      <>
        {deleteButton('norm')}
        <Button disabled={collapsing} onClick={close}>{c('Action').t`View only`}</Button>
      </>
    )
  }
  const showsCollapse = Boolean(removeOlderRevisions) && !staysOverLimit

  return (
    <ModalTwo className="!rounded-t-xl" open={isOpen} data-testid="size-limit-modal">
      <ModalTwoHeader title={title} hasClose={false} />
      <ModalTwoContent>
        <p className="m-0">{text}</p>
        {showsCollapse && <p className="mb-0 mt-2">{getCollapseAttributionText()}</p>}
      </ModalTwoContent>
      <ModalTwoFooter>{footer}</ModalTwoFooter>
    </ModalTwo>
  )
}
