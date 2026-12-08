import { runInNewContext } from 'node:vm'

import type { Logger as LoggerClass } from './logs'

vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    getIsIframe: vi.fn(() => true),
  }
})

vi.mock('./Bridge/BridgeOriginProvider', () => ({
  BridgeOriginProvider: {
    GetClientOrigin: () => 'https://docs.proton.me/',
    GetEditorOrigin: () => 'https://docs-editor.proton.me/',
  },
}))

vi.mock('@proton/shared/lib/helpers/sentry', () => ({
  traceError: vi.fn(),
}))

vi.resetModules()

const { traceError } = await import('@proton/shared/lib/helpers/sentry')
const { Logger, reportError } = await import('./logs')

describe('Logger Iframe', () => {
  let logger: InstanceType<typeof LoggerClass>

  beforeEach(() => {
    logger = new Logger('test-logger-iframe')
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should post message to parent frame on Ctrl+Shift+H in child frame', () => {
    const spyPostMessage = vi.spyOn(window.parent, 'postMessage')
    logger.debug('test')
    const event = new KeyboardEvent('keydown', {
      key: 'H',
      ctrlKey: true,
      shiftKey: true,
    })
    window.dispatchEvent(event)
    expect(spyPostMessage).toHaveBeenCalledWith({ type: '@proton/utils/logs:downloadLogs' }, '*')
  })

  it('should post an error report to the client on .error() within child frame', () => {
    const spyPostMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    const err = new Error('test')
    logger.error('Context', { functionName: 'getAllThreads' }, err)
    expect(spyPostMessage).toHaveBeenCalledWith(
      {
        type: '@proton/docs-shared/logs:frameReport',
        error: { name: 'Error', message: 'test', stack: err.stack },
        tags: { tag: 'test-logger-iframe' },
        extra: { args: ['Context', { functionName: 'getAllThreads' }] },
      },
      'https://docs.proton.me/',
    )
    expect(traceError).not.toHaveBeenCalled()
  })

  it('posts what the parent can clone: an Error as its name, message and stack, anything else as its type', () => {
    const spyPostMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    const cause = new RangeError('Out of range')
    reportError(new TypeError('x is undefined'), {
      tags: { editor: true },
      extra: { cause, onDone: () => {}, nested: { at: [1, new Map()] }, errorInfo: { componentStack: 'at App' } },
    })

    const [message] = spyPostMessage.mock.calls[0]
    expect(message).toEqual({
      type: '@proton/docs-shared/logs:frameReport',
      error: expect.objectContaining({ name: 'TypeError', message: 'x is undefined', stack: expect.any(String) }),
      tags: { editor: true },
      extra: {
        cause: { name: 'RangeError', message: 'Out of range', stack: cause.stack },
        onDone: '[object Function]',
        nested: { at: [1, '[object Map]'] },
        errorInfo: { componentStack: 'at App' },
      },
    })
    // Plain data only, which the parent can clone
    expect(JSON.parse(JSON.stringify(message))).toEqual(message)
  })

  it('posts a value that is not an Error as an Error with its type only, never its text', () => {
    const spyPostMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    reportError('Text the user typed')
    reportError(42)
    reportError(new Event('error'))

    expect(spyPostMessage.mock.calls.map(([message]) => message.error)).toEqual([
      { name: 'Error', message: 'Non-Error reported: [object String]' },
      { name: 'Error', message: 'Non-Error reported: [object Number]' },
      { name: 'Error', message: 'Non-Error reported: [object Event]' },
    ])
    expect(JSON.stringify(spyPostMessage.mock.calls)).not.toContain('Text the user typed')
  })

  it("never reads a plain object's own constructor name, which parsed JSON can set to any text", () => {
    const spyPostMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    reportError(JSON.parse('{"constructor":{"name":"Text the user typed"}}'))

    expect(spyPostMessage.mock.calls[0][0].error).toEqual({
      name: 'Error',
      message: 'Non-Error reported: [object Object]',
    })
  })

  it('posts an Error made in another frame with its message', () => {
    const spyPostMessage = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {})
    // Another realm, as another frame is: its Error isn't this realm's `instanceof Error`
    const error = runInNewContext("new Error('From another frame')") as Error
    expect(error instanceof Error).toBe(false)

    reportError(error)

    expect(spyPostMessage.mock.calls[0][0].error).toEqual({
      name: 'Error',
      message: 'From another frame',
      stack: error.stack,
    })
  })
})
