import { useEffect } from 'react'

import { replaceLastPathSegment } from '~/utils/docs-url-bar'

import { LoadingScreen } from './LoadingScreen'

/**
 * A link on `/doc` that names a spreadsheet: the page goes to `/sheet` with the same `/u/<n>`, query and hash, which
 * holds a public link's url password, as `PublicAppRootV2` does for a public link and legacy `/doc` for any. Proton
 * Sheets' Loading Screen shows meanwhile.
 */
export function SheetRedirect() {
  useEffect(() => {
    const { pathname, search, hash } = window.location
    window.location.replace(`${replaceLastPathSegment(pathname, 'sheet')}${search}${hash}`)
  }, [])
  return <LoadingScreen status="opening" documentType="sheet" />
}
