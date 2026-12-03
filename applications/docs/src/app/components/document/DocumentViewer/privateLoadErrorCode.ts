import { DocsApiErrorCode } from '@proton/docs-shared/DocsApiErrorCode'

// Drive's NOT_EXISTS: the document meta's answer for a document that was deleted
const NOT_EXISTS = 2501

/**
 * A deleted private document gets the same "You don't have access" screen as one the user can't access, as it did
 * when the member address lookup ran first and the Drive SDK failed both with a ValidationError.
 */
export function getPrivateLoadErrorCode(code: number | undefined): DocsApiErrorCode | undefined {
  return code === NOT_EXISTS ? DocsApiErrorCode.InsufficientPermissions : code
}
