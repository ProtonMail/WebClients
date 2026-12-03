import { ProtonDriveError, ValidationError } from '@proton/drive/sdk'
import { DocsApiError, DocsApiErrorCode } from '@proton-docs/realtime-sdk'

/** Why a document could not be opened, by the Docs API's answer */
export type BootstrapFailure =
  | 'noAccess'
  | 'notFound'
  | 'appOutdated'
  | 'unreachable'
  | 'bootstrapFailed'
  /** Thrown by the app's own code, not by a server or the network: a v1 crash, which falls back to v0 */
  | 'clientFailed'

/** What the app's API names a request that got no answer, or one it cut short */
const NO_ANSWER_ERRORS: ReadonlySet<string> = new Set(['OfflineError', 'TimeoutError', 'AbortError', 'InactiveSession'])

/**
 * Classifies what opening the document rejected with: a `DocsApiError` by its code and status, the code first, since
 * the Docs API answers most failures with a 422 and puts the reason in the code: a 422 with any other code, such as
 * `CommitIdOutOfSync`, is generic and can be retried. Drive's node is read first, and for a user without access
 * it fails with a `ValidationError` ("Item not found", the same answer as for a deleted node), which is no access, as
 * /doc reads it in `~/components/document/DocumentViewer/DocumentViewer.tsx`. An app version the API refuses, code
 * 5003, is `appOutdated`, from the Docs API or from Drive's read, which the app's API rejects with its own error. Any
 * other answer, or Drive's own error, is `bootstrapFailed`; what no server or network answered, a plain exception, is
 * `clientFailed`.
 */
export function classifyBootstrapError(error: unknown): BootstrapFailure {
  if (error instanceof ValidationError) {
    return 'noAccess'
  }
  if (error instanceof Error && error.name === 'AppVersionBadError') {
    return 'appOutdated'
  }
  if (!(error instanceof DocsApiError)) {
    return isAnswerOrNetwork(error) ? 'bootstrapFailed' : 'clientFailed'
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

/** Drive's errors, and the app's API's (an `ApiError`, with the answer's status, or no answer), are a server's or the network's */
function isAnswerOrNetwork(error: unknown): boolean {
  if (error instanceof ProtonDriveError) {
    return true
  }
  if (typeof error !== 'object' || error === null) {
    return false
  }
  const { name, status } = error as { name?: unknown; status?: unknown }
  return typeof status === 'number' || (typeof name === 'string' && NO_ANSWER_ERRORS.has(name))
}

/**
 * A retry can help only when the failure may pass: no access and not found stay as they are, and an outdated app
 * takes a reload of the page.
 */
export function isRetryableBootstrapFailure(failure: BootstrapFailure): boolean {
  return failure === 'unreachable' || failure === 'bootstrapFailed' || failure === 'clientFailed'
}
