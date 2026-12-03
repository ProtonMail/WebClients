import LoaderPage from '@proton/components/containers/app/LoaderPage'
import { getForkStateData } from '@proton/shared/lib/authentication/fork/forkState'
import { getConsumeForkParameters } from '@proton/shared/lib/authentication/fork/getConsumeForkParameters'

import { PrivateBootScreen } from '../(document)/doc2/__components/BootScreen'
import { isDocumentPagePath } from '../(document)/doc2/__utils/documentPaths'

/**
 * The user app's loader while it boots: on a text document's page, /doc or /new, whichever engine the load then picks,
 * doc2's boot screen, which names no product, as the boot curtain before it and account's loader during a fork, or,
 * after a public link accepted an invite and redirected here, that type's Loading Screen. A fork's return boots on the
 * fork's path, so it goes by the page the fork goes back to, as its consumer reads it.
 */
export function BootLoader({
  location = window.location,
}: {
  location?: Pick<Location, 'pathname' | 'search' | 'hash'>
}) {
  return isDocumentPagePath(getBootPathname(location)) ? <PrivateBootScreen search={location.search} /> : <LoaderPage />
}

function getBootPathname({ pathname, hash }: Pick<Location, 'pathname' | 'hash'>): string {
  const fork = getConsumeForkParameters(new URLSearchParams(hash.slice(1)))
  if (!fork) {
    return pathname
  }
  try {
    return new URL(getForkStateData(fork.state, fork).url, window.location.origin).pathname
  } catch {
    return pathname
  }
}
