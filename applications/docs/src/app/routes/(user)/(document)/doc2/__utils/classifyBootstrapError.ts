import { ValidationError } from '@proton/drive/sdk'
import { DocsApiError, DocsApiErrorCode } from '@proton-docs/realtime-sdk'

/** Why a document could not be opened, by the Docs API's answer */
export type BootstrapFailure = 'noAccess' | 'notFound' | 'appOutdated' | 'unreachable' | 'bootstrapFailed'

/**
 * Classifies what opening the document rejected with: a `DocsApiError` by its code and status, the code first, since
 * the Docs API answers most failures with a 422 and puts the reason in the code: a 422 with any other code, such as
 * `CommitIdOutOfSync`, is generic and can be retried. Drive's node is read first, and for a user without access
 * it fails with a `ValidationError` ("Item not found", the same answer as for a deleted node), which is no access, as
 * /doc reads it in `~/components/document/DocumentViewer/DocumentViewer.tsx`. An app version the API refuses, code
 * 5003, is `appOutdated`, from the Docs API or from Drive's read, which the app's API rejects with its own error. Anything
 * else is `bootstrapFailed`.
 */
export function classifyBootstrapError(error: unknown): BootstrapFailure {
  if (error instanceof ValidationError) {
    return 'noAccess'
  }
  if (error instanceof Error && error.name === 'AppVersionBadError') {
    return 'appOutdated'
  }
  if (!(error instanceof DocsApiError)) {
    return 'bootstrapFailed'
  }
  if (error.code === DocsApiErrorCode.InsufficientPermissions || error.status === 403) {
    return 'noAccess'
  }
  if (error.code === DocsApiErrorCode.AppVersionBad) {
    return 'appOutdated'
  }
  if (error.code === DocsApiErrorCode.InvalidID || error.status === 404) {
    return 'notFound'
  }
  if (error.status === undefined) {
    return 'unreachable'
  }
  return 'bootstrapFailed'
}

/**
 * A retry can help only when the failure may pass: no access and not found stay as they are, and an outdated app
 * takes a reload of the page.
 */
export function isRetryableBootstrapFailure(failure: BootstrapFailure): boolean {
  return failure === 'unreachable' || failure === 'bootstrapFailed'
}
