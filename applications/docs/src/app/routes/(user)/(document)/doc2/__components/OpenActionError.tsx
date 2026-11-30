import { Button } from '@proton/atoms/Button/Button'
import { getAppHref } from '@proton/shared/lib/apps/helper'
import { APPS, DOCS_SHORT_APP_NAME, DRIVE_APP_NAME } from '@proton/shared/lib/constants'
import { assignUrl } from '@proton/shared/lib/helpers/location'
import { useNavigate } from 'react-router-dom-v5-compat'
import { c } from 'ttag'

import { HOMEPAGE_RECENTS_PATH } from '../../../__utils/homepage-paths'
import { getCopyFailedMessage } from '../__utils/publicDocumentCopying'
import type { ConversionFailureReason } from '../__utils/convertFile'
import type { OpenResolution } from '../__utils/resolveOpenAction'
import { DocumentShell } from './DocumentShell'
import { ErrorHeader } from './ErrorHeader'

export type OpenActionErrorReason =
  | Extract<OpenResolution, { kind: 'error' }>['reason']
  | 'unsupported'
  | ConversionFailureReason
  | 'creationFailed'
  | 'bootstrapFailed'
  | 'unreadableUpdate'
  | 'editorFailed'
  | 'copyFailed'

// Copied from `applications/docs/src/app/routes/(user)/(document)/doc/page.tsx`, its `invalid_open_action` branch: the
// invalid URL and Slack messages, and the test id.
const messages: Record<OpenActionErrorReason, () => string> = {
  invalidUrl: () => c('Info').t`No document supplied in URL. Return to ${DRIVE_APP_NAME} and select a document.`,
  slackTruncated: () =>
    c('Info')
      .t`The URL you entered seems to have been copied from Slack incorrectly. When copying long links from Slack, right click the link, then choose "Copy link" rather than copying the truncated URL text directly.`,
  unsupported: () => c('Info').t`This link is not supported on this page.`,
  creationFailed: () => c('Info').t`The document could not be created.`,
  bootstrapFailed: () => c('Info').t`The document could not be loaded.`,
  unreadableUpdate: () => c('Info').t`Some of the document's content could not be read.`,
  editorFailed: () => c('Info').t`The editor could not be loaded.`,
  copyFailed: getCopyFailedMessage,
  sourceLoadFailed: () => c('Info').t`The file could not be loaded.`,
  // Copied from `applications/docs-editor/src/app/Containers/App.tsx`, its unsupported conversion format
  unsupportedFormat: () => c('Error').t`Failed to import document due to unsupported file format.`,
  conversionFailed: getConversionFailedMessage,
  // Copied from `packages/docs-core/lib/AuthenticatedDocController/AuthenticatedDocController.ts`, its conversion errors
  convertTooLarge: () =>
    c('Error')
      .t`The document you are trying to convert is too large. This may occur if the document has a large number of images or other media. Please try again with a smaller document.`,
  seedFailed: getConversionFailedMessage,
}

function getConversionFailedMessage() {
  return c('Error').t`An error occurred while attempting to convert the document. Please try again.`
}

export type OpenActionErrorProps = {
  reason: OpenActionErrorReason
  onRetry?: () => void
  /** A share link's page, in the public app, which has no home route of its own */
  isPublic?: boolean
  /** Shown instead of the reason's own words, such as the editor's for a file it couldn't import */
  message?: string
}

export function OpenActionError({ reason, onRetry, isPublic, message }: OpenActionErrorProps) {
  const navigate = useNavigate()
  const goHome = () =>
    isPublic ? assignUrl(getAppHref(HOMEPAGE_RECENTS_PATH, APPS.PROTONDOCS)) : navigate(HOMEPAGE_RECENTS_PATH)

  return (
    <DocumentShell header={<ErrorHeader isPublic={isPublic} />} isPublic={isPublic}>
      <div className="flex h-full w-full flex-col items-center justify-center gap-4">
        <div className="max-w-prose text-center" data-testid="invalid-openaction-error">
          {message ?? messages[reason]()}
        </div>
        <div className="flex gap-2">
          {onRetry && <Button onClick={onRetry}>{c('Action').t`Try again`}</Button>}
          <Button color="norm" onClick={goHome}>
            {c('Action').t`Go to ${DOCS_SHORT_APP_NAME} home`}
          </Button>
        </div>
      </div>
    </DocumentShell>
  )
}
