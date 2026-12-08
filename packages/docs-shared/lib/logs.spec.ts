/* eslint-disable no-console */
import type { Logger as LoggerClass } from './logs'

vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    getIsIframe: vi.fn(() => false),
  }
})

// Fixed, as a test that downloads logs navigates jsdom away from its origin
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
const { Logger } = await import('./logs')
const editorOrigin = 'https://docs-editor.proton.me'

const postFromFrame = (data: unknown, origin = editorOrigin) =>
  window.dispatchEvent(new MessageEvent('message', { data, origin }))

const frameReport = {
  type: '@proton/docs-shared/logs:frameReport',
  error: {
    name: 'TypeError',
    message: 'x is undefined',
    stack: 'TypeError: x is undefined\n    at onEditorError (App.tsx:1:2)',
  },
  tags: { editor: true },
  extra: { errorInfo: { componentStack: 'at App' } },
}

const mockTraceError = vi.mocked(traceError)

describe('Logger', () => {
  let logger: InstanceType<typeof LoggerClass>

  beforeEach(() => {
    logger = new Logger('test-logger')
    console.log = vi.fn()
    console.warn = vi.fn()
    console.error = vi.fn()
  })

  afterEach(() => {
    vi.clearAllMocks()
    localStorage.removeItem('test-logger-debug')
  })

  it('should log debug messages if verbose is true', () => {
    localStorage.setItem('test-logger-debug', 'true')
    logger = new Logger('test-logger', 'test-logger-debug')
    logger.debug('This is a debug message')

    expect(console.log).toHaveBeenCalledTimes(1)
    expect(logger.getLogs()).toContain('This is a debug message')
  })

  it('should not log debug messages if verbose is false', () => {
    localStorage.setItem('test-logger-debug', 'false')
    logger = new Logger('test-logger', 'test-logger-debug')
    logger.debug('This is a debug message')

    expect(console.log).toHaveBeenCalledTimes(0)
    expect(logger.getLogs()).not.toContain('This is a debug message')
  })

  it('should log info messages', () => {
    logger.info('This is an info message')

    expect(console.log).toHaveBeenCalledTimes(1)
    expect(logger.getLogs()).toContain('This is an info message')
  })

  it('should log warn messages', () => {
    logger.warn('This is a warn message')

    expect(console.warn).toHaveBeenCalledWith('This is a warn message')
    expect(logger.getLogs()).toContain('This is a warn message')
  })

  it('should log error messages', () => {
    const error = new Error('This is an error message')
    logger.error(error)

    expect(console.error).toHaveBeenCalledWith(error)
    expect(logger.getLogs()).toContain('This is an error message')
  })

  it('should log error messages with no Error object', () => {
    logger.error('This is an error message')

    expect(console.error).toHaveBeenCalledWith('This is an error message')
    expect(logger.getLogs()).toContain('This is an error message')
    expect(mockTraceError).toHaveBeenCalledWith(expect.any(Error), {
      tags: {
        tag: 'test-logger',
      },
    })
  })

  it('should log error messages with Error and extras', () => {
    const error = new Error('This is an error message')
    logger.error(error, 'extra', 123)

    expect(console.error).toHaveBeenCalledWith(error, 'extra', 123)
    expect(logger.getLogs()).toContain('This is an error message')
    expect(mockTraceError).toHaveBeenCalledWith(expect.any(Error), {
      tags: {
        tag: 'test-logger',
      },
      extra: {
        args: ['extra', 123],
      },
    })
  })

  it('should not log if enabled is false', () => {
    logger.setEnabled(false)
    logger.info('This is an info message')

    expect(console.log).not.toHaveBeenCalled()
    expect(logger.getLogs()).not.toContain('This is an info message')
  })

  it('should not warn if enabled is false', () => {
    logger.setEnabled(false)
    logger.warn('This is a warn message')

    expect(console.warn).not.toHaveBeenCalled()
    expect(logger.getLogs()).not.toContain('This is a warn message')
  })

  it('should not error if enabled is false', () => {
    logger.setEnabled(false)
    logger.error('This is an error message')

    expect(console.error).not.toHaveBeenCalled()
    expect(logger.getLogs()).not.toContain('This is an error message')
  })

  it('should save logs', () => {
    logger.info('First message')
    logger.info('Second message')

    const logs = logger.getLogs()
    expect(logs).toContain('First message')
    expect(logs).toContain('Second message')
  })

  it('should save logs until limit is reached', () => {
    logger = new Logger('test-logger', undefined, 2)
    logger.info('First message')
    logger.info('Second message')
    logger.info('Third message')

    const logs = logger.getLogs()
    expect(logs).not.toContain('First message')
    expect(logs).toContain('Second message')
    expect(logs).toContain('Third message')
  })

  it('should save logs with objects', () => {
    const obj = { hello: 'world', test: true, docs: 123 }
    logger.info('First message')
    logger.info('Second message', obj)

    const logs = logger.getLogs()
    expect(logs).toContain('First message')
    expect(logs).toContain(`Second message hello:world test:true docs:123`)
  })

  it('should clear logs', () => {
    logger.info('First message')
    logger.clearLogs()

    expect(logger.getLogs()).toBe('')
  })

  it('should not add duplicate messages but increase times', () => {
    logger.info('Repeated message')
    logger.info('Repeated message')

    const logs = logger.getLogs()
    expect(logs).toContain('Repeated message')
    expect(
      logs.indexOf(new Date().getFullYear().toString()) !== logs.lastIndexOf(new Date().getFullYear().toString()),
    ).toEqual(true)
  })

  it('should download logs', () => {
    const createElementSpy = vi.spyOn(document, 'createElement')

    logger.info('Message to download')
    logger.downloadLogs()

    expect(createElementSpy).toHaveBeenCalled()
    createElementSpy.mockRestore()
  })

  it('should not download logs if not logs', () => {
    const createElementSpy = vi.spyOn(document, 'createElement')

    logger.downloadLogs()

    expect(createElementSpy).not.toHaveBeenCalled()
    createElementSpy.mockRestore()
  })

  it('should call downloadLogs on Ctrl+Shift+H in main frame', () => {
    const createElementSpy = vi.spyOn(document, 'createElement')
    const event = new KeyboardEvent('keydown', {
      key: 'H',
      ctrlKey: true,
      shiftKey: true,
    })
    window.dispatchEvent(event)

    expect(createElementSpy).toHaveBeenCalled()
  })

  describe('editor frame reports', () => {
    it('sends a report from the editor frame once, with its Error, tags and extra, however many loggers listen', () => {
      new Logger('another-logger')
      postFromFrame(frameReport)

      expect(mockTraceError).toHaveBeenCalledTimes(1)
      const [error, context] = mockTraceError.mock.calls[0]
      expect(error).toBeInstanceOf(Error)
      expect(error).toMatchObject({ name: 'TypeError', message: 'x is undefined', stack: frameReport.error.stack })
      expect(context).toEqual({ tags: { editor: true }, extra: { errorInfo: { componentStack: 'at App' } } })
    })

    it("tags an editor Logger's report as the editor's", () => {
      postFromFrame({ ...frameReport, tags: { tag: 'docs-editor' } })

      expect(mockTraceError).toHaveBeenCalledWith(expect.any(Error), {
        tags: { tag: 'docs-editor', editor: true },
        extra: frameReport.extra,
      })
    })

    it('ignores a report from another origin', () => {
      postFromFrame(frameReport, 'https://attacker.example')
      postFromFrame({ type: '@proton/utils/logs:report', tag: 'x', args: ['y'] }, 'https://attacker.example')

      expect(mockTraceError).not.toHaveBeenCalled()
    })

    it('reports a malformed report as such, not its content', () => {
      postFromFrame({ ...frameReport, tags: { editor: { nested: true } } })

      expect(mockTraceError).toHaveBeenCalledTimes(1)
      expect(mockTraceError.mock.calls[0][0]).toMatchObject({
        message: '@proton/docs-shared/logs:frameReport message is malformed',
      })
    })

    it("sends an older editor's Logger report once, its extra an object", () => {
      const error = new Error('Older editor error')
      postFromFrame({ type: '@proton/utils/logs:report', tag: 'EditorIframe', args: ['Context', error] })

      expect(mockTraceError).toHaveBeenCalledTimes(1)
      expect(mockTraceError).toHaveBeenCalledWith(error, {
        tags: { tag: 'EditorIframe' },
        extra: { args: ['Context'] },
      })
    })

    it("reports an older editor's Logger report in the wrong format as such", () => {
      postFromFrame({ type: '@proton/utils/logs:report', not: 'good format', args: [new Error('test')] })

      expect(mockTraceError).toHaveBeenCalledWith(
        new Error('@proton/utils/logs:report message does not contain args or is not spreadable'),
        { tags: { tag: 'docs-shared' }, extra: {} },
      )
    })

    it('downloads logs only when the editor frame asks', () => {
      logger.info('Message to download')
      const createElementSpy = vi.spyOn(document, 'createElement')

      postFromFrame({ type: '@proton/utils/logs:downloadLogs' }, 'https://attacker.example')
      expect(createElementSpy).not.toHaveBeenCalled()

      postFromFrame({ type: '@proton/utils/logs:downloadLogs' })
      expect(createElementSpy).toHaveBeenCalled()
      createElementSpy.mockRestore()
    })

    // Last: the page's reports are spent after it
    it('sends at most 50 reports a page, so that an editor failing in a loop cannot flood Sentry', () => {
      for (let i = 0; i < 60; i++) {
        postFromFrame(frameReport)
      }

      // The tests before this one sent a few already
      expect(mockTraceError.mock.calls.length).toBeLessThanOrEqual(50)
      mockTraceError.mockClear()
      postFromFrame(frameReport)
      expect(mockTraceError).not.toHaveBeenCalled()
    })
  })
})
