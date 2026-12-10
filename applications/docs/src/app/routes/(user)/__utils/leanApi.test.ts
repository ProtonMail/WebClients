import { getUser } from '@proton/shared/lib/api/user'

import { createLeanApi } from './leanApi'

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' }, ...init })

describe('createLeanApi', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { location: { origin: 'https://docs.proton.me' } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test("sends a @proton/shared config to the API on the page's origin, and returns its JSON", async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse({ User: { ID: 'user' } }))
    const api = createLeanApi(fetch)

    await expect(api(getUser())).resolves.toEqual({ User: { ID: 'user' } })

    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('https://docs.proton.me/api/core/v4/users')
    expect(init.method).toBe('GET')
  })

  test('puts params in the URL and sends data as JSON', async () => {
    const fetch = vi.fn().mockResolvedValue(jsonResponse({}))
    const api = createLeanApi(fetch)

    await api({ url: 'core/v4/keys', method: 'post', params: { Email: 'a@proton.me' }, data: { Name: 'n' } })

    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('https://docs.proton.me/api/core/v4/keys?Email=a%40proton.me')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual(expect.objectContaining({ 'content-type': 'application/json' }))
    expect(init.body).toBe(JSON.stringify({ Name: 'n' }))
  })

  test('returns the response itself for raw output', async () => {
    const response = jsonResponse({})
    const api = createLeanApi(vi.fn().mockResolvedValue(response))

    await expect(api({ url: 'core/v4/users', output: 'raw' })).resolves.toBe(response)
  })

  test("throws an ApiError with the status and the API's error, as createApi does", async () => {
    const api = createLeanApi(
      vi.fn().mockResolvedValue(jsonResponse({ Code: 33102, Error: 'Missing' }, { status: 422 })),
    )

    await expect(api({ url: 'core/v4/keys/all' })).rejects.toMatchObject({
      name: 'StatusCodeError',
      status: 422,
      data: { Code: 33102, Error: 'Missing' },
    })
  })
})
