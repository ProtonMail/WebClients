import { useCallback, useMemo } from 'react'
import { matchPath, useHistory, useLocation } from 'react-router'

import type { HomepageNavigation, HomepageRoute, formatHomepageParams as formatParams } from '~/homepage'
import { HOMEPAGE_RECENTS_PATH, HOMEPAGE_TRASH_PATH } from '../../__utils/homepage-paths'
import { useHomepageModule } from './useHomepageModule'

function toLocation({ view, params }: HomepageRoute, formatHomepageParams: typeof formatParams) {
  const search = formatHomepageParams(params)
  return { pathname: view === 'trash' ? HOMEPAGE_TRASH_PATH : HOMEPAGE_RECENTS_PATH, search: search && `?${search}` }
}

/** The homepage's navigation on the app's router: its paths, its history, and the `/u/N` basename in addresses. */
export function useHomepageNavigation(): HomepageNavigation {
  const { formatHomepageParams, parseHomepageParams } = useHomepageModule()
  const history = useHistory()
  const { pathname, search } = useLocation()
  const route = useMemo(
    (): HomepageRoute => ({
      view: matchPath(pathname, HOMEPAGE_TRASH_PATH) ? 'trash' : 'recents',
      params: parseHomepageParams(search),
    }),
    [pathname, search, parseHomepageParams],
  )
  const navigate = useCallback<HomepageNavigation['navigate']>(
    (to, { replace = false } = {}) => {
      const location = toLocation(to, formatHomepageParams)
      return replace ? history.replace(location) : history.push(location)
    },
    [history, formatHomepageParams],
  )
  const getHref = useCallback<HomepageNavigation['getHref']>(
    (to) => history.createHref(toLocation(to, formatHomepageParams)),
    [history, formatHomepageParams],
  )
  return { route, navigate, getHref }
}
