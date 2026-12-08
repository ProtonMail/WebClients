import { useEffect } from 'react'

import { useUser } from '@proton/account/user/hooks'
import type { LoggerInterface } from '@proton/docs-shared/logs'
import type { UserModel } from '@proton/shared/lib/interfaces/User'
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact'
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings'

import { useApplication } from '~/utils/application-context'
import type { ThemeChoice } from '~/utils/editorTheme'
import type { EditorInvoker } from './EditorInvoker'

/**
 * The name the editor's presence carries. Adapted from
 * `applications/docs/src/app/routes/(user)/(document)/doc/__components/PrivateHookChangesToEvents.tsx`
 */
export function useUserName(): string {
  const [user] = useUser()
  return getUserName(user)
}

export function getUserName(user: Pick<UserModel, 'DisplayName' | 'Name' | 'Email'>): string {
  return user.DisplayName || user.Name || user.Email
}

export type EditorBasics = {
  theme: ThemeChoice
  userName: string
  /** Whether the editor offers Suggesting: on with `useSuggestionsAllowed` (`flags.ts`) and the session's comments */
  suggestionsEnabled: boolean
  /** Undefined in a public-link session, which has no user settings */
  getUserSettings?: () => Promise<UserSettings>
  /**
   * The user's contacts, by which the editor names comment and suggestion authors. Undefined while they load, and in a
   * public-link session, which has none
   */
  contactEmails?: ContactEmail[]
}

type BasicsEditor = Pick<EditorInvoker, 'setTheme' | 'loadUserSettings' | 'syncProperty'>

/**
 * Gives the editor what /doc gives it before it is initialized: its theme, the user's settings, whether it offers
 * Suggesting, the user's name, which its presence carries, and the user's contacts once they have loaded. Sent, not
 * awaited: the bridge delivers them before a later `initializeEditor`. A failure is only logged. Adapted from
 * `applications/docs/src/app/components/document/DocumentViewer/DocumentViewer.tsx`.
 */
export function sendEditorBasics(
  editorInvoker: BasicsEditor,
  { theme, userName, suggestionsEnabled, getUserSettings, contactEmails }: EditorBasics,
  logger: LoggerInterface,
): void {
  const warnOnFailure = (call: Promise<void>, failure: string) => {
    call.catch((error) => logger.warn(failure, error))
  }
  warnOnFailure(editorInvoker.setTheme(theme), 'Failed to set the editor theme')
  if (getUserSettings) {
    warnOnFailure(
      getUserSettings().then((settings) => editorInvoker.loadUserSettings(settings)),
      'Failed to give the editor the user settings',
    )
  }
  warnOnFailure(
    editorInvoker.syncProperty('suggestionsEnabled', suggestionsEnabled),
    'Failed to give the editor the suggestions setting',
  )
  warnOnFailure(editorInvoker.syncProperty('userName', userName), 'Failed to give the editor the user name')
  if (contactEmails) {
    warnOnFailure(
      editorInvoker.syncProperty('contactEmails', contactEmails),
      'Failed to give the editor the contact emails',
    )
  }
}

/**
 * Keeps an open editor's theme, the user's name and contacts, whether it offers Suggesting and whether it draws its word
 * count pill in sync with the app's, once the Loader has given it them. Its first run repeats them, which changes nothing.
 */
export function useEditorBasicsInSync(
  editorInvoker: BasicsEditor | undefined,
  {
    theme,
    userName,
    suggestionsEnabled,
    wordCountEnabled,
    contactEmails,
  }: Pick<EditorBasics, 'theme' | 'userName' | 'suggestionsEnabled' | 'contactEmails'> & { wordCountEnabled: boolean },
) {
  const { logger } = useApplication()

  useEffect(() => {
    editorInvoker?.setTheme(theme).catch((error) => logger.warn('Failed to set the editor theme', error))
  }, [editorInvoker, theme, logger])

  useEffect(() => {
    editorInvoker
      ?.syncProperty('userName', userName)
      .catch((error) => logger.warn('Failed to give the editor the user name', error))
  }, [editorInvoker, logger, userName])

  useEffect(() => {
    editorInvoker
      ?.syncProperty('suggestionsEnabled', suggestionsEnabled)
      .catch((error) => logger.warn('Failed to give the editor the suggestions setting', error))
  }, [editorInvoker, logger, suggestionsEnabled])

  useEffect(() => {
    editorInvoker
      ?.syncProperty('wordCountEnabled', wordCountEnabled)
      .catch((error) => logger.warn('Failed to give the editor the word count setting', error))
  }, [editorInvoker, logger, wordCountEnabled])

  useEffect(() => {
    if (contactEmails) {
      editorInvoker
        ?.syncProperty('contactEmails', contactEmails)
        .catch((error) => logger.warn('Failed to give the editor the contact emails', error))
    }
  }, [editorInvoker, logger, contactEmails])
}
