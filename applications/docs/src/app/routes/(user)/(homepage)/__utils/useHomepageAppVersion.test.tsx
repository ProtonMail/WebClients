import { renderHook } from '@testing-library/react'

import { useHomepageAppVersion } from './useHomepageAppVersion'

vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_VERSION: '5.0.1+abc123' }) }))
let mockVersionCookie: string | undefined
vi.mock('@proton/account/earlyAccess/versionCookie', () => ({
  get versionCookieAtLoad() {
    return mockVersionCookie
  },
}))

describe('useHomepageAppVersion', () => {
  test('shows the version without its build, and copies it whole', () => {
    mockVersionCookie = undefined

    expect(renderHook(() => useHomepageAppVersion()).result.current).toEqual({
      version: '5.0.1',
      fullVersion: '5.0.1+abc123',
      earlyAccessMark: undefined,
    })
  })

  test("marks the early access environment as Proton's AppVersion does", () => {
    mockVersionCookie = 'beta'

    expect(renderHook(() => useHomepageAppVersion()).result.current.earlyAccessMark).toBe('β')
  })
})
