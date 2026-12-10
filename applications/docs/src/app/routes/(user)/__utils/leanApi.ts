import { createApiError } from '@proton/shared/lib/fetch/ApiError'
import { createUrl } from '@proton/shared/lib/fetch/helpers'
import { serializeData } from '@proton/shared/lib/fetch/serialize'
import type { Api } from '@proton/shared/lib/interfaces/Api'

/**
 * `@proton/shared`'s `Api` (`api(config)`, as the app calls it) on the session's `ProtonFetch`, which sends its UID
 * and refreshes it. Without `createApi`'s handlers (human verification, missing scopes, offline...).
 */
export function createLeanApi(fetch: typeof globalThis.fetch): Api {
  return async ({ url, params, data, input = 'json', output = 'json', headers, ...init }: any) => {
    const { headers: dataHeaders, body } = serializeData(data, input)
    // The `@proton/shared` configs' URLs are relative to the API, such as `core/v4/users`
    const response = await fetch(createUrl(`/api/${url}`, params, window.location.origin), {
      ...init,
      method: init.method?.toUpperCase(),
      headers: { ...headers, ...dataHeaders },
      body,
    })
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw createApiError('StatusCodeError', response, { url, params, ...init }, errorData)
    }
    if (output === 'stream') {
      return response.body
    }
    if (output === 'raw') {
      return response
    }
    return response[output as 'json']()
  }
}
