import type { DocumentType } from '@proton/docs-shared/BasicTypes'
import { MimeProtonDoc } from '@proton/file-icons/icons/MimeProtonDoc'
import { MimeProtonSheet } from '@proton/file-icons/icons/MimeProtonSheet'
import { IcExclamationCircle } from '@proton/icons/icons/IcExclamationCircle'
import { IcLockFilled } from '@proton/icons/icons/IcLockFilled'
import { DOCS_APP_NAME, SHEETS_APP_NAME } from '@proton/shared/lib/constants'
import clsx from '@proton/utils/clsx'
import type { ReactNode, SyntheticEvent } from 'react'
import { c } from 'ttag'

import { syncAnimationsToClock } from '../__utils/animationClock'
import type { LoadingScreenStatus } from '../__utils/loadingScreen'

export type LoadingScreenViewProps = {
  status: LoadingScreenStatus
  /** The type of the document being opened, whose product the screen shows */
  documentType: DocumentType
  /** Under the status, such as the Loading Screen's Try again */
  action?: ReactNode
}

const TRACK_CLASS = 'bg-strong h-[0.1875rem] w-72 rounded-lg'
// Under reduced motion, from the system or the app's own setting, the bar stops sliding and a partial bar pulses in
// place. `!`: app.scss's `.animate-loading-bar-*` rules come after Tailwind's utilities.
const REDUCED_MOTION_STILL = 'motion-reduce:!animate-none [.feature-animations-off_&]:!animate-none'
const REDUCED_MOTION_PULSE =
  'motion-reduce:!animate-pulse motion-reduce:scale-x-[0.4] [.feature-animations-off_&]:!animate-pulse [.feature-animations-off_&]:scale-x-[0.4]'

/** Each document type's product, as /doc's Loader shows it: a new type needs its entry here */
const products: Record<DocumentType, { Icon: typeof MimeProtonDoc; name: string }> = {
  doc: { Icon: MimeProtonDoc, name: DOCS_APP_NAME },
  sheet: { Icon: MimeProtonSheet, name: SHEETS_APP_NAME },
}

/** Every document type the Loading Screen shows a product for: the build renders a boot screen for each */
export const LOADING_SCREEN_TYPES = Object.keys(products) as DocumentType[]

/** Whether `type`, read from storage, is a document type the Loading Screen shows */
export function isLoadingScreenType(type: unknown): type is DocumentType {
  return typeof type === 'string' && Object.hasOwn(products, type)
}

const statusMessages: Record<LoadingScreenStatus, () => string> = {
  initializing: () => c('Info').t`Initializing…`,
  checkingInvitations: () => c('Info').t`Checking invitations…`,
  acceptingInvitation: () => c('Info').t`Accepting invitation…`,
  opening: () => c('Info').t`Opening document…`,
  decrypting: () => c('Info').t`Decrypting document…`,
  syncing: () => c('Info').t`Syncing latest changes…`,
  preparingEditor: () => c('Info').t`Preparing editor…`,
  cantConnect: () => c('Info').t`Can't connect`,
  appOutdated: () => c('Info').t`A new version of ${DOCS_APP_NAME} is available.`,
  creating: () => c('Info').t`Creating new document…`,
  converting: () => c('Info').t`Converting document…`,
  redirecting: () => c('Info').t`Redirecting…`,
}

/**
 * The Loading Screen as it paints, its action aside: the build renders app.ejs's static boot screens from it, so it
 * imports no stylesheet, which the build's template compilation can't load. Adapted from
 * `applications/docs/src/app/components/document/DocumentViewer/DocumentViewer.tsx`, its `Loader` and `LoadingBar`.
 * Covers the whole viewport, over the page that loads under it and under modals, on the page's background, until the
 * page lifts it. Takes no focus. Its status is a polite live region, and its bar an indeterminate progress bar, which
 * pulses in place under reduced motion. A stopped load shows no bar.
 */
export function LoadingScreenView({ status, documentType, action }: LoadingScreenViewProps) {
  const stopped = status === 'cantConnect' || status === 'appOutdated'
  const product = products[documentType]
  const StatusIcon = stopped ? IcExclamationCircle : IcLockFilled

  return (
    <div
      // z-[899]: the modals' z-index − 1, so the screen covers the page, header and drawer included, and modals stay
      // above it
      className="ui-standard bg-norm fixed inset-0 z-[899] flex flex-col items-center justify-center"
      data-testid="loading-screen"
      // As LoaderPage: a file dropped while the app boots would otherwise replace the page
      onDragOver={preventDefault}
      onDragEnter={preventDefault}
      onDragEnd={preventDefault}
      onDrop={preventDefault}
    >
      <product.Icon size={9} className="shrink-0" data-testid={`loading-screen-icon-${documentType}`} />
      <div className="mb-4 mt-12">{stopped ? <div className={TRACK_CLASS} /> : <LoadingBar />}</div>
      <span className="mb-2 text-center text-xl font-bold">{product.name}</span>
      <span className="flex items-center gap-1.5">
        <StatusIcon />
        <output className="text-center text-sm font-semibold">{statusMessages[status]()}</output>
      </span>
      {action}
    </div>
  )
}

function preventDefault(event: SyntheticEvent) {
  event.preventDefault()
}

/**
 * In step with the clock from its mount, so a bar that replaces another, the static boot screen's or the previous page's,
 * goes on where that one was instead of starting over
 */
function syncBarToClock(bar: HTMLDivElement | null) {
  if (bar) {
    syncAnimationsToClock(bar)
  }
}

function LoadingBar() {
  return (
    <div
      // A stable callback, so React calls it at mount only
      ref={syncBarToClock}
      // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- a <progress> draws no children, and they are the bar
      role="progressbar"
      aria-label={c('Label').t`Loading`}
      className={clsx('overflow-hidden', TRACK_CLASS)}
    >
      <div className={clsx('animate-loading-bar-move h-full w-full', REDUCED_MOTION_STILL)}>
        {/* keep-motion: the shared reduce-motion rule would freeze it full width, so under reduced motion it pulses instead */}
        <div
          className={clsx(
            'animate-loading-bar-stretch keep-motion bg-primary h-full w-full rounded-lg',
            REDUCED_MOTION_PULSE,
          )}
        />
      </div>
    </div>
  )
}
