import { useMemo } from 'react'

import { useConfig } from '@proton/app-context/useConfig'
import { getAppVersion } from '@proton/components/helpers/appVersion'
import { versionCookieAtLoad } from '@proton/account/earlyAccess/versionCookie'

import type { HomepageAppVersion } from '~/homepage'

// The marks of Proton's `AppVersion` (packages/components/components/version/AppVersion.tsx).
const EARLY_ACCESS_MARKS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  relaunch: 'δ',
}

/**
 * The version that Proton's `AppVersion` showed beside the storage, as the homepage's sidebar now shows it. Its early
 * access mark comes from the `Tag` cookie as the page loaded, which is what `useEarlyAccess().currentEnvironment` reads.
 */
export function useHomepageAppVersion(): HomepageAppVersion {
  const { APP_VERSION } = useConfig()

  return useMemo(() => {
    const fullVersion = getAppVersion(APP_VERSION)
    return {
      version: fullVersion.split('+')[0],
      fullVersion,
      earlyAccessMark: versionCookieAtLoad ? EARLY_ACCESS_MARKS[versionCookieAtLoad] : undefined,
    }
  }, [APP_VERSION])
}
