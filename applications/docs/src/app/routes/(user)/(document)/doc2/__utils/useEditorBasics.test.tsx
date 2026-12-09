import type { Mock } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings'
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import type { UserModel } from '@proton/shared/lib/interfaces/User'

import { createTestDocsSession, withDocsSession } from '~/session/testing'
import { ApplicationProvider, type ApplicationProviderProps } from '~/utils/application-context'
import type { ThemeChoice } from '~/utils/editorTheme'
import { sendEditorBasics, useEditorBasicsInSync, useUserName } from './useEditorBasics'

const BOB = { ID: 'CONTACT_BOB', Email: 'bob@example.com', Name: 'Bob B.' } as ContactEmail
const CAROL = { ID: 'CONTACT_CAROL', Email: 'carol@example.com', Name: 'Carol C.' } as ContactEmail

const USER_SETTINGS = { Locale: 'fr_FR' } as UserSettings
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as LoggerInterface & {
  warn: Mock
}

function createInvoker() {
  return {
    setTheme: vi.fn(async () => {}),
    loadUserSettings: vi.fn(async () => {}),
    syncProperty: vi.fn(async (_property: string, _value: unknown) => {}),
  }
}

function wrapperFor() {
  const application = { logger } as unknown as ApplicationProviderProps['application']
  return ({ children }: { children: ReactNode }) => (
    <ApplicationProvider application={application}>{children}</ApplicationProvider>
  )
}

describe('sendEditorBasics', () => {
  afterEach(() => vi.clearAllMocks())

  test.each([true, false])(
    "gives the editor its theme, the user's settings and name, and Suggesting %s",
    async (suggestionsEnabled) => {
      const invoker = createInvoker()

      sendEditorBasics(
        invoker,
        { theme: 'dark' as const, userName: 'Alice', suggestionsEnabled, getUserSettings: async () => USER_SETTINGS },
        logger,
      )

      expect(invoker.setTheme).toHaveBeenCalledWith('dark')
      expect(invoker.syncProperty).toHaveBeenCalledWith('suggestionsEnabled', suggestionsEnabled)
      expect(invoker.syncProperty).toHaveBeenCalledWith('userName', 'Alice')
      await waitFor(() => expect(invoker.loadUserSettings).toHaveBeenCalledWith(USER_SETTINGS))
    },
  )

  test("gives the editor the user's contacts once they have loaded, and none before", () => {
    const loaded = createInvoker()
    const loading = createInvoker()

    sendEditorBasics(
      loaded,
      { theme: 'dark' as const, userName: 'Alice', suggestionsEnabled: false, contactEmails: [BOB] },
      logger,
    )
    sendEditorBasics(loading, { theme: 'dark' as const, userName: 'Alice', suggestionsEnabled: false }, logger)

    expect(loaded.syncProperty).toHaveBeenCalledWith('contactEmails', [BOB])
    expect(loading.syncProperty).not.toHaveBeenCalledWith('contactEmails', expect.anything())
  })

  test('gives the editor no user settings in a public-link session, which has none', async () => {
    const invoker = createInvoker()

    sendEditorBasics(invoker, { theme: 'light' as const, userName: 'Alice', suggestionsEnabled: false }, logger)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(invoker.loadUserSettings).not.toHaveBeenCalled()
  })

  test('only logs a call the editor fails', async () => {
    const invoker = createInvoker()
    invoker.setTheme.mockRejectedValue(new Error('No answer'))

    sendEditorBasics(invoker, { theme: 'dark' as const, userName: 'Alice', suggestionsEnabled: false }, logger)

    await waitFor(() => expect(logger.warn).toHaveBeenCalledWith('Failed to set the editor theme', expect.any(Error)))
  })
})

describe('useUserName', () => {
  test.each([
    [{ DisplayName: 'Alice A.', Name: 'alice', Email: 'alice@example.com' }, 'Alice A.'],
    [{ DisplayName: '', Name: 'alice', Email: 'alice@example.com' }, 'alice'],
    [{ DisplayName: '', Name: '', Email: 'alice@example.com' }, 'alice@example.com'],
  ])("is the user's name for presence from %j: %s", (user, userName) => {
    const { result } = renderHook(() => useUserName(), {
      wrapper: withDocsSession(createTestDocsSession({ useUser: () => user as UserModel })),
    })

    expect(result.current).toBe(userName)
  })
})

describe('useEditorBasicsInSync', () => {
  test('does nothing before the editor is open', () => {
    expect(() =>
      renderHook(
        () =>
          useEditorBasicsInSync(undefined, {
            theme: 'dark' as const,
            userName: 'Alice',
            suggestionsEnabled: true,
            wordCountEnabled: true,
          }),
        {
          wrapper: wrapperFor(),
        },
      ),
    ).not.toThrow()
  })

  test('gives an open editor the theme, the user name, Suggesting and the word count pill each time they change', () => {
    const invoker = createInvoker()
    const { rerender } = renderHook((basics) => useEditorBasicsInSync(invoker, basics), {
      wrapper: wrapperFor(),
      initialProps: {
        theme: 'light' as ThemeChoice,
        userName: 'Alice',
        suggestionsEnabled: true,
        wordCountEnabled: false,
      },
    })

    rerender({ theme: 'dark' as const, userName: 'Alice', suggestionsEnabled: true, wordCountEnabled: false })
    rerender({ theme: 'dark' as const, userName: 'Alice B.', suggestionsEnabled: true, wordCountEnabled: false })
    rerender({ theme: 'dark' as const, userName: 'Alice B.', suggestionsEnabled: false, wordCountEnabled: false })
    rerender({ theme: 'dark' as const, userName: 'Alice B.', suggestionsEnabled: false, wordCountEnabled: true })

    expect(invoker.setTheme.mock.calls).toEqual([['light'], ['dark']])
    expect(invoker.syncProperty.mock.calls).toEqual([
      ['userName', 'Alice'],
      ['suggestionsEnabled', true],
      ['wordCountEnabled', false],
      ['userName', 'Alice B.'],
      ['suggestionsEnabled', false],
      ['wordCountEnabled', true],
    ])
  })

  test("gives an open editor the user's contacts once they load, and each time they change", () => {
    const invoker = createInvoker()
    const basics = { theme: 'dark' as const, userName: 'Alice', suggestionsEnabled: true, wordCountEnabled: false }
    const { rerender } = renderHook(
      (contactEmails: ContactEmail[] | undefined) => useEditorBasicsInSync(invoker, { ...basics, contactEmails }),
      { wrapper: wrapperFor(), initialProps: undefined },
    )
    const contactEmailsCalls = () =>
      invoker.syncProperty.mock.calls.filter(([property]) => property === 'contactEmails')

    expect(contactEmailsCalls()).toEqual([])

    rerender([BOB])
    rerender([BOB, CAROL])

    expect(contactEmailsCalls()).toEqual([
      ['contactEmails', [BOB]],
      ['contactEmails', [BOB, CAROL]],
    ])
  })
})
