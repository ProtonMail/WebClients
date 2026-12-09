import { Button } from '@proton/atoms/Button/Button'
import { DocsApiErrorCode } from '@proton/docs-shared/DocsApiErrorCode'
import { DOCS_APP_NAME } from '@proton/shared/lib/constants'
import { c } from 'ttag'

import { useDocsSession } from '~/session/docsSession'

import { type BootstrapFailure, isRetryableBootstrapFailure } from '../__utils/classifyBootstrapError'
import { type DocumentError, DocumentErrorFallback } from './DocumentErrorFallback'
import { DocumentShell } from './DocumentShell'
import { ErrorHeader } from './ErrorHeader'

export type BootstrapErrorPageProps = {
  failure: BootstrapFailure
  onRetry: () => void
  /** A share link's page: no user menu, banners or drawer, which need a signed-in user */
  isPublic?: boolean
}

/**
 * A document that could not be opened, on /doc's error card: no access as /doc shows it, and the rest as /doc's
 * "Something went wrong", with Reload where a retry can help. Reload opens the document again. An outdated app says so,
 * as the app's banner does, which a share link's page lacks, and refreshes the page: the app's API refuses every
 * call until then. The app's API status tells it whatever failed: the first call it refused may be Drive's, whose SDK
 * hands back an error of its own.
 */
export function BootstrapErrorPage({ failure: classified, onRetry, isPublic }: BootstrapErrorPageProps) {
  const isAppOutdated = useDocsSession().useIsAppOutdated()
  const failure = isAppOutdated ? 'appOutdated' : classified
  let actionButton = null
  if (failure === 'appOutdated') {
    actionButton = (
      <Button color="norm" shape="outline" onClick={() => window.location.reload()}>
        {c('Action').t`Refresh the page`}
      </Button>
    )
  } else if (isRetryableBootstrapFailure(failure)) {
    actionButton = (
      <Button color="norm" shape="outline" onClick={onRetry}>
        {c('Action').t`Reload`}
      </Button>
    )
  }

  const errors: Record<BootstrapFailure, DocumentError> = {
    noAccess: { message: '', userUnderstandableMessage: false, code: DocsApiErrorCode.InsufficientPermissions },
    notFound: {
      message: c('Info').t`This document does not exist, or it was deleted.`,
      userUnderstandableMessage: true,
    },
    appOutdated: {
      message: c('Info').t`A new version of ${DOCS_APP_NAME} is available. Refresh the page to open the document.`,
      userUnderstandableMessage: true,
    },
    unreachable: { title: c('Title').t`Offline`, message: '', userUnderstandableMessage: false },
    bootstrapFailed: { message: '', userUnderstandableMessage: false },
    clientFailed: { message: '', userUnderstandableMessage: false },
  }

  return (
    <DocumentShell header={<ErrorHeader isPublic={isPublic} />} isPublic={isPublic}>
      <DocumentErrorFallback error={errors[failure]} actionButton={actionButton} />
    </DocumentShell>
  )
}
