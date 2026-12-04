import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { Refusal } from '@proton-docs/realtime-sdk'

import { createFakeSession } from '../__utils/createFakeSession'
import type { CollapseBaseCommit, CollapseOutcome } from '../__utils/useCollapseBaseCommit'
import { DocumentSizeLimitModal, type DocumentSizeLimitModalProps } from './DocumentSizeLimitModal'

const mockCreateNotification = vi.fn()
vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: mockCreateNotification }),
}))

const sizeLimitReached: Refusal = { reason: 'documentSizeLimitReached', attemptedBytes: 26, limitBytes: 25 }
const REACHED = 'Document Size Limit Reached'
const EXCEEDED = 'Document Size Limit Exceeded'
const REACHED_TEXT = 'This document has grown too large to edit. You can remove older revisions to continue editing.'
const EXCEEDED_TEXT =
  'This document has grown too large, and your latest changes couldn’t be saved. Download a copy to keep your work.'
const EXCEEDED_TEXT_NO_DOWNLOAD =
  'This document has grown too large, and your latest changes couldn’t be saved. Copy any work you need to keep it.'
const STAYS_OVER_LIMIT_TEXT =
  'Removing older revisions wouldn’t make this document small enough to edit. Download a copy to keep your work.'
const STAYS_OVER_LIMIT_TEXT_NO_DOWNLOAD =
  'Removing older revisions wouldn’t make this document small enough to edit. Copy any work you need to keep it.'
const ATTRIBUTION = 'Everyone’s earlier edits will be saved as yours.'

/** Whether the modal is shown and not closing. jsdom plays no animation, so a closed modal stays in the DOM. */
const isShown = () => {
  const modal = document.querySelector('.modal-two')
  return modal !== null && !modal.classList.contains('modal-two--out')
}

const buttonNames = () => screen.getAllByRole('button', { hidden: true }).map((button) => button.textContent)
const button = (name: string) => screen.getByRole('button', { name, hidden: true })

/** The page's Delete older revisions, its collapse resolving `outcome` */
function fakeCollapse(outcome?: CollapseOutcome): CollapseBaseCommit {
  return { collapsing: false, collapse: vi.fn(async () => outcome) }
}

function renderModal(props: Partial<DocumentSizeLimitModalProps> = {}) {
  const fake = createFakeSession()
  const allProps: DocumentSizeLimitModalProps = {
    session: fake.session,
    canEdit: true,
    onDownloadCopy: vi.fn(),
    removeOlderRevisions: fakeCollapse(),
    ...props,
  }
  const rendered = render(<DocumentSizeLimitModal {...allProps} />)
  return {
    fake,
    props: allProps,
    rerender: (change: Partial<DocumentSizeLimitModalProps>) =>
      rendered.rerender(<DocumentSizeLimitModal {...allProps} {...change} />),
    unmount: rendered.unmount,
  }
}

function sizeLock(fake: ReturnType<typeof createFakeSession>) {
  act(() => fake.setSnapshot({ editing: { allowed: false, reason: 'sizeLocked' } }))
}

describe('DocumentSizeLimitModal', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('Reached: the session size-locked', () => {
    test('offers Delete older revisions and View only, with the line on who becomes the author, and no close button', async () => {
      const { fake } = renderModal()
      expect(isShown()).toBe(false)

      sizeLock(fake)

      expect(await screen.findByText(REACHED)).toBeInTheDocument()
      expect(isShown()).toBe(true)
      expect(screen.getByText(REACHED_TEXT)).toBeInTheDocument()
      expect(screen.getByText(ATTRIBUTION)).toBeInTheDocument()
      expect(buttonNames()).toEqual(['Delete older revisions', 'View only'])
    })

    test('opens at once for a session already size-locked, as for a document over the threshold at its bootstrap', async () => {
      const fake = createFakeSession({ editing: { allowed: false, reason: 'sizeLocked' } })
      render(
        <DocumentSizeLimitModal
          session={fake.session}
          canEdit
          onDownloadCopy={undefined}
          removeOlderRevisions={fakeCollapse()}
        />,
      )

      expect(await screen.findByText(REACHED)).toBeInTheDocument()
    })

    test('View only closes it', async () => {
      const { fake } = renderModal()
      sizeLock(fake)

      await userEvent.click(button('View only'))

      expect(isShown()).toBe(false)
    })

    test('without Delete older revisions, as on a share link, keeps /doc’s text and View only, without the line', async () => {
      const { fake } = renderModal({ removeOlderRevisions: undefined })

      sizeLock(fake)

      expect(await screen.findByText(REACHED_TEXT)).toBeInTheDocument()
      expect(screen.queryByText(ATTRIBUTION)).not.toBeInTheDocument()
      expect(buttonNames()).toEqual(['View only'])
    })
  })

  describe('Exceeded: the SDK refused an edit for the size limit', () => {
    test('offers Download a copy first, then Delete older revisions and Okay, with the line', async () => {
      const { fake, props } = renderModal()

      act(() => fake.emit('refusal', sizeLimitReached))

      expect(await screen.findByText(EXCEEDED)).toBeInTheDocument()
      expect(screen.getByText(EXCEEDED_TEXT)).toBeInTheDocument()
      expect(screen.getByText(ATTRIBUTION)).toBeInTheDocument()
      expect(buttonNames()).toEqual(['Download a copy (as docx)', 'Delete older revisions', 'Okay'])
      await userEvent.click(button('Download a copy (as docx)'))
      expect(props.onDownloadCopy).toHaveBeenCalledTimes(1)
    })

    test('turns a Reached modal into Exceeded', async () => {
      const { fake } = renderModal()
      sizeLock(fake)
      await screen.findByText(REACHED)

      act(() => fake.emit('refusal', sizeLimitReached))

      expect(await screen.findByText(EXCEEDED)).toBeInTheDocument()
    })

    test('without Delete older revisions, is /doc’s: Download a copy and Okay, without the line', async () => {
      const { fake } = renderModal({ removeOlderRevisions: undefined })

      act(() => fake.emit('refusal', sizeLimitReached))

      expect(await screen.findByText(EXCEEDED_TEXT)).toBeInTheDocument()
      expect(screen.queryByText(ATTRIBUTION)).not.toBeInTheDocument()
      expect(buttonNames()).toEqual(['Download a copy (as docx)', 'Okay'])
    })

    test('before the editor can export, says to copy the work instead, with no download', async () => {
      const { fake } = renderModal({ onDownloadCopy: undefined, removeOlderRevisions: undefined })

      act(() => fake.emit('refusal', sizeLimitReached))

      expect(await screen.findByText(EXCEEDED_TEXT_NO_DOWNLOAD)).toBeInTheDocument()
      expect(buttonNames()).toEqual(['Okay'])
    })

    test('Okay closes it', async () => {
      const { fake } = renderModal()
      act(() => fake.emit('refusal', sizeLimitReached))

      await userEvent.click(button('Okay'))

      expect(isShown()).toBe(false)
    })
  })

  describe('Delete older revisions', () => {
    test('collapses from the size-limit modal, spinning with the other buttons disabled while it runs', async () => {
      const { fake, props, rerender } = renderModal()
      act(() => fake.emit('refusal', sizeLimitReached))

      await userEvent.click(button('Delete older revisions'))
      expect(props.removeOlderRevisions?.collapse).toHaveBeenCalledWith('sizeLimit')
      rerender({ removeOlderRevisions: { ...props.removeOlderRevisions!, collapsing: true } })

      expect(screen.getByTestId('delete-older-revisions')).toHaveAttribute('aria-busy', 'true')
      expect(button('Download a copy (as docx)')).toBeDisabled()
      expect(button('Okay')).toBeDisabled()
    })

    test('a collapse that would leave the document too large says so, with Download a copy and Okay', async () => {
      const { fake } = renderModal({
        removeOlderRevisions: fakeCollapse({ name: 'failed', reason: 'wouldStayOverLimit' }),
      })
      sizeLock(fake)

      await userEvent.click(button('Delete older revisions'))

      expect(await screen.findByText(STAYS_OVER_LIMIT_TEXT)).toBeInTheDocument()
      expect(screen.getByText(EXCEEDED)).toBeInTheDocument()
      expect(screen.queryByText(ATTRIBUTION)).not.toBeInTheDocument()
      expect(buttonNames()).toEqual(['Download a copy (as docx)', 'Okay'])
      expect(mockCreateNotification).not.toHaveBeenCalled()
    })

    test('without Download a copy, a collapse that would leave the document too large asks to copy the work, with Okay alone', async () => {
      const { fake } = renderModal({
        onDownloadCopy: undefined,
        removeOlderRevisions: fakeCollapse({ name: 'failed', reason: 'wouldStayOverLimit' }),
      })
      sizeLock(fake)

      await userEvent.click(button('Delete older revisions'))

      expect(await screen.findByText(STAYS_OVER_LIMIT_TEXT_NO_DOWNLOAD)).toBeInTheDocument()
      expect(screen.queryByText(STAYS_OVER_LIMIT_TEXT)).not.toBeInTheDocument()
      expect(buttonNames()).toEqual(['Okay'])
    })

    test.each<CollapseOutcome>([
      { name: 'failed', reason: 'lockUnavailable' },
      { name: 'failed', reason: 'signatureCheckDeclined' },
      { name: 'failed', reason: undefined },
    ])('any other failure ($reason) gives /doc’s toast, and the modal stays as it was', async (outcome) => {
      const { fake } = renderModal({ removeOlderRevisions: fakeCollapse(outcome) })
      sizeLock(fake)

      await userEvent.click(button('Delete older revisions'))

      await waitFor(() =>
        expect(mockCreateNotification).toHaveBeenCalledWith({
          type: 'error',
          text: 'Failed to remove older revisions',
        }),
      )
      expect(isShown()).toBe(true)
      expect(buttonNames()).toEqual(['Delete older revisions', 'View only'])
    })
  })

  test('opens once per session: a later size lock or refusal does not reopen it', async () => {
    const { fake } = renderModal()
    sizeLock(fake)
    await screen.findByText(REACHED)
    await userEvent.click(button('View only'))

    act(() => fake.setSnapshot({ delivery: 'pending' }))
    act(() => fake.emit('refusal', sizeLimitReached))

    expect(isShown()).toBe(false)
  })

  test('a user who can’t edit gets no modal', async () => {
    const { fake } = renderModal({ canEdit: false })

    sizeLock(fake)
    act(() => fake.emit('refusal', sizeLimitReached))

    expect(screen.queryByText(REACHED)).not.toBeInTheDocument()
    expect(screen.queryByText(EXCEEDED)).not.toBeInTheDocument()
  })

  test.each<Refusal>([
    { reason: 'updateTooLarge', attemptedBytes: 2, limitBytes: 1 },
    { reason: 'incompleteBaseState' },
  ])('stays closed on a $reason refusal', (refusal) => {
    const { fake } = renderModal()

    act(() => fake.emit('refusal', refusal))

    expect(isShown()).toBe(false)
  })

  test('leaves no listener once unmounted, and listens to nothing without a session', () => {
    const { fake, unmount } = renderModal()
    expect(fake.listenerCount()).toBe(1)

    unmount()
    renderModal({ session: undefined })

    expect(fake.listenerCount()).toBe(0)
  })
})
