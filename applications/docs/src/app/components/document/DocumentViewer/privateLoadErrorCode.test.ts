import { DocsApiErrorCode } from '@proton/docs-shared/DocsApiErrorCode'

import { getPrivateLoadErrorCode } from './privateLoadErrorCode'

describe('getPrivateLoadErrorCode', () => {
  it('treats a deleted document as one the user has no access to', () => {
    expect(getPrivateLoadErrorCode(2501)).toBe(DocsApiErrorCode.InsufficientPermissions)
  })

  it('keeps every other code', () => {
    expect(getPrivateLoadErrorCode(DocsApiErrorCode.InsufficientPermissions)).toBe(
      DocsApiErrorCode.InsufficientPermissions,
    )
    expect(getPrivateLoadErrorCode(DocsApiErrorCode.Unknown)).toBe(DocsApiErrorCode.Unknown)
    expect(getPrivateLoadErrorCode(undefined)).toBeUndefined()
  })
})
