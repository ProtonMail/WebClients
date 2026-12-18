import { act, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { EditorEvent } from '@proton/docs-shared/Bridge/EditorEvent'
import { CommentsEvent } from '@proton/docs-shared/CommentsEvent'
import { DocAwarenessEvent } from '@proton/docs-shared/DocAwarenessEvent'
import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact'
import type { FeatureFlag } from '@proton/unleash/Flags'
import { isDevOrBlack } from '@proton/shared/lib/env'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'
import { getDateFnLocaleWithSettings } from '@proton/shared/lib/i18n/dateFnLocale'
import { enGBLocale, enUSLocale } from '@proton/shared/lib/i18n/dateFnLocales'
import { loadLocale } from '@proton/shared/lib/i18n/loadLocale'
import { SETTINGS_TIME_FORMAT } from '@proton/shared/lib/interfaces/UserSettings'
import {
  DocsEditorTelemetryEvents,
  useDocsDependencies,
  type DocsCommentEvent,
  type DocsDependencies,
  type SafeDocsUserState,
} from '@proton-docs/docs-editor'
import { ApplicationProvider } from '../../ApplicationProvider'
import { Application } from '../../../Lib/Application'
import { reportErrorToSentry } from '../../../Utils/errorMessage'
import { createClientInvokerFixture } from './create-client-invoker-fixture'
import { DocsAdapter } from './DocsAdapter'

const { mockCreateNotification, mockShowAlert } = vi.hoisted(() => ({
  mockCreateNotification: vi.fn(),
  mockShowAlert: vi.fn(),
}))

vi.mock('@proton/app-context/useNotifications', () => ({
  useNotifications: () => ({ createNotification: mockCreateNotification }),
}))
vi.mock('@proton/docs-shared/components/GenericAlert', () => ({
  useGenericAlertModal: () => [<div key="alert" data-testid="host-alert" />, mockShowAlert],
}))
vi.mock('../../../Utils/errorMessage', () => ({ reportErrorToSentry: vi.fn() }))
vi.mock('@proton/shared/lib/env', async (importOriginal) => ({
  ...(await importOriginal()),
  isDevOrBlack: vi.fn(() => false),
}))

function setup({
  onCursor,
  onComments,
  onAwareness,
  initialLocale,
  enabledFlags = [],
}: {
  onCursor?: (state: SafeDocsUserState) => void
  onComments?: (event: DocsCommentEvent) => void
  onAwareness?: (states: SafeDocsUserState[]) => void
  initialLocale?: string
  enabledFlags?: FeatureFlag[]
} = {}) {
  const application = new Application()
  if (initialLocale) {
    application.setLocale(initialLocale)
  }
  application.environment = undefined
  application.syncedState.setProperty('userName', 'First user')
  application.syncedState.setProperty('suggestionsEnabled', true)
  const clientInvoker = createClientInvokerFixture()
  clientInvoker.checkIfFeatureFlagIsEnabled = vi.fn(async (flag: FeatureFlag) => enabledFlags.includes(flag))
  let dependencies: DocsDependencies
  function Consumer() {
    dependencies = useDocsDependencies()
    const { subscribeToCollaboratorCursorNavigation, comments } = dependencies
    useEffect(() => {
      if (onCursor) {
        return subscribeToCollaboratorCursorNavigation(onCursor)
      }
    }, [subscribeToCollaboratorCursorNavigation])
    useEffect(() => {
      if (onComments) {
        return comments.subscribeToEvents(onComments)
      }
    }, [comments])
    useEffect(() => {
      if (onAwareness) {
        return comments.subscribeToAwarenessStates(onAwareness)
      }
    }, [comments])
    return null
  }
  function Tree({ app, client = clientInvoker }: { app: Application; client?: EditorRequiresClientMethods }) {
    return (
      <ApplicationProvider application={app}>
        <DocsAdapter clientInvoker={client}>
          <Consumer />
        </DocsAdapter>
      </ApplicationProvider>
    )
  }
  const view = render(<Tree app={application} />)
  return {
    application,
    clientInvoker,
    get dependencies() {
      return dependencies
    },
    rerender: (app = application, client = clientInvoker) => view.rerender(<Tree app={app} client={client} />),
    unmount: view.unmount,
  }
}

const cursorState: SafeDocsUserState = {
  name: 'Collaborator',
  color: '#ff0000',
  focusing: true,
  anchorPos: null,
  focusPos: null,
  awarenessData: undefined,
}

const contact: ContactEmail = {
  ID: 'contact-email',
  Email: 'friend@example.test',
  Name: 'Friend',
  Type: [],
  Defaults: 0,
  Order: 0,
  ContactID: 'contact',
  LabelIDs: [],
  LastUsedTime: 0,
}

describe('DocsAdapter runtime services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isDevOrBlack).mockReturnValue(false)
  })
  afterEach(() => vi.restoreAllMocks())

  it('updates reactive session inputs while keeping service callbacks stable', () => {
    const host = setup()
    const initial = host.dependencies
    expect(initial).toMatchObject({ userName: 'First user', suggestionsEnabled: true, isAlpha: false })
    act(() => {
      host.application.syncedState.setProperty('userName', 'Second user')
      host.application.syncedState.setProperty('suggestionsEnabled', false)
    })
    expect(host.dependencies).toMatchObject({ userName: 'Second user', suggestionsEnabled: false })
    expect(host.dependencies.reportError).toBe(initial.reportError)
    expect(host.dependencies.subscribeToCollaboratorCursorNavigation).toBe(
      initial.subscribeToCollaboratorCursorNavigation,
    )
    expect(host.dependencies.reportWordCount).toBe(initial.reportWordCount)
    expect(host.dependencies.showAlert).toBe(initial.showAlert)
    expect(host.dependencies.createInfoNotification).toBe(initial.createInfoNotification)
    expect(host.dependencies.comments).toBe(initial.comments)

    host.application.environment = 'alpha'
    host.rerender()
    expect(host.dependencies.isAlpha).toBe(true)
    host.application.environment = 'beta'
    host.rerender()
    expect(host.dependencies.isAlpha).toBe(false)
    vi.mocked(isDevOrBlack).mockReturnValue(true)
    host.rerender()
    expect(host.dependencies.isAlpha).toBe(true)
    expect(host.dependencies.isDevOrBlack()).toBe(true)
  })

  it("turns the editor's word count on and off as the host syncs it, off until then", () => {
    const host = setup()
    expect(host.dependencies.wordCountEnabled).toBe(false)

    act(() => host.application.syncedState.setProperty('wordCountEnabled', true))
    expect(host.dependencies.wordCountEnabled).toBe(true)

    act(() => host.application.syncedState.setProperty('wordCountEnabled', false))
    expect(host.dependencies.wordCountEnabled).toBe(false)
  })

  it('turns page breaks on from the DocsPageBreaksEnabled flag', async () => {
    const host = setup({ enabledFlags: ['DocsPageBreaksEnabled'] })

    await waitFor(() => expect(host.dependencies.pageBreaksEnabled).toBe(true))
    expect(host.dependencies.emojiPickerEnabled).toBe(false)
  })

  it('turns subscript and superscript on from the DocsSubscriptSuperscriptEnabled flag', async () => {
    const host = setup({ enabledFlags: ['DocsSubscriptSuperscriptEnabled'] })

    await waitFor(() => expect(host.dependencies.subscriptSuperscriptEnabled).toBe(true))
  })

  it("passes Docs' What's new dismissals from the client, null until it answers, and sends new ones", async () => {
    const host = setup()
    expect(host.dependencies.whatsNewDismissed).toBeNull()
    expect(host.clientInvoker.getWhatsNewDismissed).toHaveBeenCalledWith('docs')

    await waitFor(() => expect(host.dependencies.whatsNewDismissed).toEqual([]))
    act(() => host.dependencies.dismissWhatsNew?.(['dark-mode']))

    expect(host.dependencies.whatsNewDismissed).toEqual(['dark-mode'])
    expect(host.clientInvoker.dismissWhatsNew).toHaveBeenCalledWith('docs', ['dark-mode'])
  })

  it('updates contact display names and exposes current role and locale metadata', () => {
    const host = setup()
    expect(host.dependencies).toMatchObject({ canEdit: false, canComment: false, languageCode: 'en' })
    expect(host.dependencies.getDisplayNameForEmail(undefined)).toBe('Anonymous User')
    expect(host.dependencies.getDisplayNameForEmail(contact.Email)).toBe(contact.Email)

    act(() => host.application.syncedState.setProperty('contactEmails', [contact]))
    expect(host.dependencies.getDisplayNameForEmail(contact.Email)).toBe('Friend')
    act(() => host.application.syncedState.setProperty('contactEmails', [{ ...contact, Name: 'Updated friend' }]))
    expect(host.dependencies.getDisplayNameForEmail(contact.Email)).toBe('Updated friend')

    host.application.setRole('Commenter')
    act(() => host.application.setLocale('fr_FR'))
    host.rerender()
    expect(host.dependencies).toMatchObject({ canEdit: false, canComment: true, languageCode: 'fr' })
    host.application.setRole('Editor')
    host.rerender()
    expect(host.dependencies).toMatchObject({ canEdit: true, canComment: true })

    const replacement = new Application()
    replacement.syncedState.setProperty('contactEmails', [{ ...contact, Name: 'Replacement friend' }])
    replacement.setRole('Viewer')
    replacement.setLocale('de_DE')
    host.rerender(replacement)
    expect(host.dependencies).toMatchObject({ canEdit: false, canComment: false, languageCode: 'de' })
    expect(host.dependencies.getDisplayNameForEmail(contact.Email)).toBe('Replacement friend')
    act(() => host.application.syncedState.setProperty('contactEmails', [contact]))
    expect(host.dependencies.getDisplayNameForEmail(contact.Email)).toBe('Replacement friend')
  })

  it('updates locale without a parent render and rebinds and cleans up its locale subscription', () => {
    const subscribeToLocale = Application.prototype.subscribeToLocale
    const onCleanup = vi.fn()
    const subscriptions = vi.spyOn(Application.prototype, 'subscribeToLocale').mockImplementation(function (
      this: Application,
      callback,
    ) {
      const unsubscribe = subscribeToLocale.call(this, callback)
      return () => {
        onCleanup(this)
        unsubscribe()
      }
    })
    const host = setup({ initialLocale: 'it_IT' })
    expect(host.dependencies.languageCode).toBe('it')
    const initialServices = host.dependencies
    act(() => host.application.setLocale('fr_FR'))
    expect(host.dependencies.languageCode).toBe('fr')
    expect(host.dependencies.comments).toBe(initialServices.comments)
    expect(host.dependencies.reportWordCount).toBe(initialServices.reportWordCount)
    expect(host.dependencies.subscribeToCollaboratorCursorNavigation).toBe(
      initialServices.subscribeToCollaboratorCursorNavigation,
    )
    expect(subscriptions).toHaveBeenCalledTimes(1)
    const initialCallback = subscriptions.mock.calls[0][0]

    const replacement = new Application()
    replacement.setLocale('de_DE')
    host.rerender(replacement)
    expect(host.dependencies.languageCode).toBe('de')
    expect(subscriptions).toHaveBeenCalledTimes(2)
    expect(subscriptions.mock.contexts).toEqual([host.application, replacement])
    expect(subscriptions.mock.calls[1][0]).toBe(initialCallback)
    expect(onCleanup).toHaveBeenCalledTimes(1)
    expect(onCleanup).toHaveBeenLastCalledWith(host.application)
    act(() => host.application.setLocale('es_ES'))
    expect(host.dependencies.languageCode).toBe('de')
    act(() => replacement.setLocale('nl_NL'))
    expect(host.dependencies.languageCode).toBe('nl')

    host.unmount()
    expect(onCleanup).toHaveBeenCalledTimes(2)
    expect(onCleanup).toHaveBeenLastCalledWith(replacement)
    act(() => replacement.setLocale('pt_PT'))
    expect(host.dependencies.languageCode).toBe('nl')
  })

  it('rebuilds translated messages once the account locale activates', async () => {
    const host = setup()
    expect(host.dependencies.messages?.toolbar.Bold).toBe('Bold')
    expect(host.dependencies.messages?.toolbar.Subscript).toBe('Subscript')
    const french = {
      charset: 'utf-8',
      headers: { 'plural-forms': 'nplurals=2; plural=(n > 1);' },
      contexts: {
        Action: { Bold: ['Gras'], Subscript: ['Indice'], 'Left align': ['Aligner à gauche'] },
        'Emoji category': { Flags: ['Drapeaux'] },
      },
    }
    try {
      // The bridge sets the language code before the catalogue has loaded.
      act(() => host.application.setLocale('fr_FR'))
      expect(host.dependencies.messages?.toolbar.Bold).toBe('Bold')
      await act(() => loadLocale('fr_FR', { fr_FR: async () => french }))
      expect(host.dependencies.messages?.toolbar.Bold).toBe('Gras')
      expect(host.dependencies.messages?.toolbar.Subscript).toBe('Indice')
      expect(host.dependencies.messages?.alignmentMenuOptions['Left align']).toBe('Aligner à gauche')
      expect(host.dependencies.messages?.emoji.categories.flags).toBe('Drapeaux')
    } finally {
      await act(() => loadLocale('en_US', {}))
    }
    expect(host.dependencies.messages?.toolbar.Bold).toBe('Bold')
  })

  it("follows the account's date locale for absolute times without a parent render", () => {
    const host = setup()
    expect(host.dependencies.dateFormat).toEqual({ localeCode: 'en-US', hourCycle: 'h12' })
    const initialServices = host.dependencies
    act(() => host.application.setDateLocale(enGBLocale))
    expect(host.dependencies.dateFormat).toEqual({ localeCode: 'en-GB', hourCycle: 'h23' })
    expect(host.dependencies.comments).toBe(initialServices.comments)

    const replacement = new Application()
    replacement.setDateLocale(getDateFnLocaleWithSettings(enGBLocale, { TimeFormat: SETTINGS_TIME_FORMAT.H12 }))
    host.rerender(replacement)
    expect(host.dependencies.dateFormat).toEqual({ localeCode: 'en-GB', hourCycle: 'h12' })
    act(() => host.application.setDateLocale(enUSLocale))
    expect(host.dependencies.dateFormat).toEqual({ localeCode: 'en-GB', hourCycle: 'h12' })
  })

  it('rebinds comments and awareness subscriptions on dependency replacement and removes them on unmount', () => {
    const onComments = vi.fn()
    const onAwareness = vi.fn()
    const host = setup({ onComments, onAwareness })
    const publish = (application: Application) => {
      act(() => {
        application.eventBus.publish({ type: CommentsEvent.CommentsChanged, payload: { hasUnreadThreads: false } })
        application.eventBus.publish({
          type: DocAwarenessEvent.AwarenessStateChange,
          payload: { states: [cursorState] },
        })
      })
    }

    publish(host.application)
    expect(onComments).toHaveBeenCalledTimes(1)
    expect(onAwareness).toHaveBeenCalledTimes(1)
    const initialComments = host.dependencies.comments
    const replacementClient = createClientInvokerFixture()
    host.rerender(host.application, replacementClient)
    expect(host.dependencies.comments).not.toBe(initialComments)
    publish(host.application)
    expect(onComments).toHaveBeenCalledTimes(2)
    expect(onAwareness).toHaveBeenCalledTimes(2)

    const replacement = new Application()
    host.rerender(replacement, replacementClient)
    publish(host.application)
    expect(onComments).toHaveBeenCalledTimes(2)
    expect(onAwareness).toHaveBeenCalledTimes(2)
    publish(replacement)
    expect(onComments).toHaveBeenLastCalledWith({ type: 'changed' })
    expect(onAwareness).toHaveBeenLastCalledWith([cursorState])
    expect(onComments).toHaveBeenCalledTimes(3)
    expect(onAwareness).toHaveBeenCalledTimes(3)
    host.unmount()
    publish(replacement)
    expect(onComments).toHaveBeenCalledTimes(3)
    expect(onAwareness).toHaveBeenCalledTimes(3)
  })

  it('rebinds cursor subscriptions to a replacement session and cleans up on unmount', () => {
    const onCursor = vi.fn()
    const host = setup({ onCursor })
    act(() =>
      host.application.syncedState.emitEvent({ name: 'ScrollToUserCursorData', payload: { state: cursorState } }),
    )
    expect(onCursor).toHaveBeenLastCalledWith(cursorState)
    const replacement = new Application()
    host.rerender(replacement)
    act(() =>
      host.application.syncedState.emitEvent({ name: 'ScrollToUserCursorData', payload: { state: cursorState } }),
    )
    expect(onCursor).toHaveBeenCalledTimes(1)
    act(() => replacement.syncedState.emitEvent({ name: 'ScrollToUserCursorData', payload: { state: cursorState } }))
    expect(onCursor).toHaveBeenCalledTimes(2)
    host.unmount()
    act(() => replacement.syncedState.emitEvent({ name: 'ScrollToUserCursorData', payload: { state: cursorState } }))
    expect(onCursor).toHaveBeenCalledTimes(2)
  })

  it('forwards notifications, alerts, toolbar interactions, and word counts to the host', () => {
    const host = setup()
    host.clientInvoker.editorReportingEvent = vi.fn(async () => {})
    host.clientInvoker.reportWordCount = vi.fn(async () => {})
    const count = { document: { wordCount: 3, characterCount: 12, nonWhitespaceCharacterCount: 10 } }
    host.dependencies.createWarningNotification('Warning message')
    host.dependencies.createInfoNotification('Info message')
    host.dependencies.showAlert('Alert title', 'Alert message')
    host.dependencies.reportToolbarInteraction()
    host.dependencies.reportWordCount(count)
    expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Warning message', type: 'warning' })
    expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Info message', type: 'info' })
    expect(mockShowAlert).toHaveBeenCalledWith({ title: 'Alert title', translatedMessage: 'Alert message' })
    expect(screen.getByTestId('host-alert')).toBeInTheDocument()
    expect(host.clientInvoker.editorReportingEvent).toHaveBeenCalledWith(EditorEvent.ToolbarClicked, undefined)
    expect(host.clientInvoker.reportWordCount).toHaveBeenCalledWith(count)
  })

  it('reports rejected host effects and forwards explicit error metadata', async () => {
    const host = setup()
    const error = new Error('Host effect failed')
    host.clientInvoker.openLink = vi.fn().mockRejectedValue(error)
    host.clientInvoker.editorReportingEvent = vi.fn().mockRejectedValue(error)
    host.clientInvoker.editorReportingTelemetry = vi.fn().mockRejectedValue(error)
    host.clientInvoker.reportWordCount = vi.fn().mockRejectedValue(error)
    host.dependencies.openLink('https://example.test')
    host.dependencies.reportToolbarInteraction()
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.table_of_contents_available)
    host.dependencies.reportWordCount({})
    await waitFor(() => expect(reportErrorToSentry).toHaveBeenCalledTimes(4))
    expect(reportErrorToSentry).toHaveBeenCalledWith(error, undefined, undefined)
    host.dependencies.reportError(error, { source: 'test' })
    expect(reportErrorToSentry).toHaveBeenLastCalledWith(error, undefined, { source: 'test' })
  })

  it('maps each Docs telemetry event to the unchanged host event', () => {
    const host = setup()
    host.clientInvoker.editorReportingTelemetry = vi.fn(async () => {})
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.table_of_contents_available)
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.table_of_contents_opened)
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.table_of_contents_heading_clicked)
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.subscript_applied)
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.superscript_applied)
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.page_break_inserted)
    host.dependencies.reportTelemetry(DocsEditorTelemetryEvents.odt_imported)
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      1,
      TelemetryDocsEditorEvents.table_of_contents_available,
    )
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      2,
      TelemetryDocsEditorEvents.table_of_contents_opened,
    )
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      3,
      TelemetryDocsEditorEvents.table_of_contents_heading_clicked,
    )
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      4,
      TelemetryDocsEditorEvents.subscript_applied,
    )
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      5,
      TelemetryDocsEditorEvents.superscript_applied,
    )
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      6,
      TelemetryDocsEditorEvents.page_break_inserted,
    )
    expect(host.clientInvoker.editorReportingTelemetry).toHaveBeenNthCalledWith(
      7,
      TelemetryDocsEditorEvents.odt_imported,
    )
  })
})
