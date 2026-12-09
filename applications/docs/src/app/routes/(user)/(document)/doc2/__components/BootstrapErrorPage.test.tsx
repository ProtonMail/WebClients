import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'

import type { BootstrapFailure } from '../__utils/classifyBootstrapError'
import type { UserModel } from '@proton/shared/lib/interfaces/User'

import { createTestDocsSession, withDocsSession } from '~/session/testing'

import { BootstrapErrorPage } from './BootstrapErrorPage'

const mockApiStatus = { appVersionBad: false }
const wrapper = withDocsSession(
  createTestDocsSession({
    localId: 1,
    uid: 'uid',
    useUser: () => ({ Name: 'user', Email: 'user@example.com' }) as UserModel,
    useIsAppOutdated: () => mockApiStatus.appVersionBad,
  }),
)

vi.mock('./DocumentShell', () => ({
  DocumentShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('./ErrorHeader', () => ({ ErrorHeader: () => null }))

const buttons = () => screen.getAllByRole('button').map((button) => button.textContent)

describe('BootstrapErrorPage', () => {
  test.each<[BootstrapFailure, string, string, string[]]>([
    [
      'noAccess',
      "You don't have access",
      'Try a different account or contact the owner for access.',
      ['Switch accounts', 'Open Proton Drive'],
    ],
    ['notFound', 'Something went wrong', 'This document does not exist, or it was deleted.', ['Open Proton Drive']],
    [
      'appOutdated',
      'Something went wrong',
      'A new version of Proton Docs is available. Refresh the page to open the document.',
      ['Refresh the page', 'Open Proton Drive'],
    ],
    [
      'unreachable',
      'Offline',
      'This document may not exist, or we are having issues loading it.',
      ['Reload', 'Open Proton Drive'],
    ],
    [
      'bootstrapFailed',
      'Something went wrong',
      'This document may not exist, or we are having issues loading it.',
      ['Reload', 'Open Proton Drive'],
    ],
  ])('%s shows /doc\'s card titled "%s"', (failure, title, message, expectedButtons) => {
    render(<BootstrapErrorPage failure={failure} onRetry={vi.fn()} />, { wrapper })

    expect(screen.getByTestId('document-load-error')).toHaveTextContent(title)
    expect(screen.getByText(message, { exact: false })).toBeInTheDocument()
    expect(buttons()).toEqual(expectedButtons)
  })

  test('no access shows who the user is signed in as, as /doc does', () => {
    render(<BootstrapErrorPage failure="noAccess" onRetry={vi.fn()} />, { wrapper })

    expect(screen.getByText('user@example.com')).toBeInTheDocument()
  })

  test.each<BootstrapFailure>(['bootstrapFailed', 'unreachable', 'noAccess', 'notFound'])(
    "says the app is outdated for %s once the app's API refused its version, which refuses every later call",
    (failure) => {
      mockApiStatus.appVersionBad = true
      try {
        render(<BootstrapErrorPage failure={failure} onRetry={vi.fn()} />, { wrapper })
      } finally {
        mockApiStatus.appVersionBad = false
      }

      expect(
        screen.getByText('A new version of Proton Docs is available. Refresh the page to open the document.'),
      ).toBeInTheDocument()
      expect(buttons()).toEqual(['Refresh the page', 'Open Proton Drive'])
    },
  )

  test('Refresh the page after appOutdated reloads the page, not only the document', async () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    const onRetry = vi.fn()
    render(<BootstrapErrorPage failure="appOutdated" onRetry={onRetry} />, { wrapper })

    await userEvent.click(screen.getByRole('button', { name: 'Refresh the page' }))

    expect(reload).toHaveBeenCalledTimes(1)
    expect(onRetry).not.toHaveBeenCalled()
  })

  test.each<BootstrapFailure>(['unreachable', 'bootstrapFailed'])(
    'Reload after %s opens the document again',
    async (failure) => {
      const onRetry = vi.fn()
      render(<BootstrapErrorPage failure={failure} onRetry={onRetry} />, { wrapper })

      await userEvent.click(screen.getByRole('button', { name: 'Reload' }))

      expect(onRetry).toHaveBeenCalledTimes(1)
    },
  )
})
