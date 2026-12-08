import type * as Logs from '@proton/docs-shared/logs'
import { reportError } from '@proton/docs-shared/logs'

import { reportErrorToSentry, reportUncaughtToSentry } from './errorMessage'

vi.mock('@proton/docs-shared/logs', async (importOriginal) => ({
  ...(await importOriginal<typeof Logs>()),
  reportError: vi.fn(),
}))

describe('reportErrorToSentry', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  test('reports the error through the client, tagged as the editor, with its extra and React error info', () => {
    const error = new Error('Lexical failed')

    reportErrorToSentry(error, { componentStack: '\n    at App' }, { documentType: 'doc' })

    expect(reportError).toHaveBeenCalledWith(error, {
      tags: { editor: true },
      extra: { documentType: 'doc', errorInfo: { componentStack: '\n    at App' } },
    })
  })

  test('reports an uncaught Error or rejection with its message', () => {
    const error = new TypeError('x is undefined')

    reportUncaughtToSentry(error, 'unhandledrejection')

    expect(reportError).toHaveBeenCalledWith(error, {
      tags: { editor: true },
      extra: { source: 'unhandledrejection', errorInfo: {} },
    })
  })

  test.each([
    ['unhandledrejection', 'Text the user typed', 'Non-Error promise rejection', '[object String]'],
    ['error', 'Text the user typed', 'Non-Error uncaught error', '[object String]'],
    ['error', null, 'Non-Error uncaught error', '[object Null]'],
  ] as const)(
    'reports a %s whose value is not an Error with a fixed message and its type, never its text',
    (source, value, message, valueType) => {
      reportUncaughtToSentry(value, source)

      expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message }), {
        tags: { editor: true },
        extra: { source, valueType, errorInfo: {} },
      })
      expect(JSON.stringify(vi.mocked(reportError).mock.calls)).not.toContain('Text the user typed')
    },
  )
})
