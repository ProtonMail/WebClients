import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

import * as homepagePackage from '@proton-docs/homepage'
import { useFlag } from '@proton/unleash/useFlag'

import * as localHomepage from '~/homepage'
import { HomepageModuleProvider, useHomepageModule } from './useHomepageModule'

// The package's build imports @protontech/drive-sdk, which Node can't load.
vi.mock('@proton-docs/homepage', () => ({ HomepageContent: () => 'Package homepage' }))
vi.mock('~/homepage', () => ({ HomepageContent: () => 'Local homepage' }))

function wrapper({ children }: { children: ReactNode }) {
  return <HomepageModuleProvider>{children}</HomepageModuleProvider>
}

function withHomepageModuleFlag(enabled: boolean) {
  vi.mocked(useFlag).mockImplementation((name) => name === 'DocsHomepageModule' && enabled)
}

describe('useHomepageModule', () => {
  test('is the local homepage while DocsHomepageModule is off', () => {
    withHomepageModuleFlag(false)

    const { result } = renderHook(() => useHomepageModule(), { wrapper })

    expect(result.current.HomepageContent).toBe(localHomepage.HomepageContent)
  })

  test('is @proton-docs/homepage while DocsHomepageModule is on', () => {
    withHomepageModuleFlag(true)

    const { result } = renderHook(() => useHomepageModule(), { wrapper })

    expect(result.current.HomepageContent).toBe(homepagePackage.HomepageContent)
  })

  test('keeps the module it started with when the flag changes', () => {
    withHomepageModuleFlag(false)
    const { result, rerender } = renderHook(() => useHomepageModule(), { wrapper })

    withHomepageModuleFlag(true)
    rerender()

    expect(result.current.HomepageContent).toBe(localHomepage.HomepageContent)
  })

  test('throws outside HomepageModuleProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(() => renderHook(() => useHomepageModule())).toThrow('Missing HomepageModuleProvider')
  })
})
