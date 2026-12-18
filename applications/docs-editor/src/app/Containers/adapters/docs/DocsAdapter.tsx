import { isDevOrBlack } from '@proton/shared/lib/env'
import { useNotifications } from '@proton/app-context/useNotifications'
import { useGenericAlertModal } from '@proton/docs-shared/components/GenericAlert'
import type { PropsWithChildren } from 'react'
import { useMemo, useCallback, useEffect, useState } from 'react'

import {
  type DocsDependencies,
  DocsDependenciesProvider,
  DocsEditorTelemetryEvents,
  type DocsEditorTelemetryEvent,
  type DocsLogger,
  type SuggestionSummaryType,
} from '@proton-docs/docs-editor'
import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { FeatureFlag } from '@proton/unleash/Flags'
import { EditorEvent } from '@proton/docs-shared/Bridge/EditorEvent'
import { reportErrorToSentry } from '../../../Utils/errorMessage'
import { TelemetryDocsEditorEvents } from '@proton/shared/lib/api/telemetry'
import { useApplication } from '../../ApplicationProvider'
import { useSyncedState } from '../../../Hooks/useSyncedState'
import { useContactEmails } from '../../../Hooks/useContactEmails'
import { createDocsCommentsService } from './create-docs-comments-service'
import { toDocsDateFormat } from './toDocsDateFormat'
import { useDocsLocalization } from './useDocsLocalization'
import { showHostBackdrop } from '../../../Bridge/HostBackdrop'
import { useWhatsNewDismissals } from '../useWhatsNewDismissals'

const hostTelemetryEvents: Record<DocsEditorTelemetryEvent, TelemetryDocsEditorEvents> = {
  [DocsEditorTelemetryEvents.table_of_contents_available]: TelemetryDocsEditorEvents.table_of_contents_available,
  [DocsEditorTelemetryEvents.table_of_contents_opened]: TelemetryDocsEditorEvents.table_of_contents_opened,
  [DocsEditorTelemetryEvents.table_of_contents_heading_clicked]:
    TelemetryDocsEditorEvents.table_of_contents_heading_clicked,
  [DocsEditorTelemetryEvents.subscript_applied]: TelemetryDocsEditorEvents.subscript_applied,
  [DocsEditorTelemetryEvents.superscript_applied]: TelemetryDocsEditorEvents.superscript_applied,
  [DocsEditorTelemetryEvents.page_break_inserted]: TelemetryDocsEditorEvents.page_break_inserted,
  [DocsEditorTelemetryEvents.odt_imported]: TelemetryDocsEditorEvents.odt_imported,
}

function useFeatureFlag(clientInvoker: EditorRequiresClientMethods, featureFlag: FeatureFlag) {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    let disposed = false
    void clientInvoker
      .checkIfFeatureFlagIsEnabled(featureFlag)
      .then((isEnabled) => {
        if (!disposed) {
          setEnabled(isEnabled)
        }
      })
      .catch(reportErrorToSentry)
    return () => {
      disposed = true
    }
  }, [clientInvoker, featureFlag])
  return enabled
}

/**
 * Collects the Docs dependencies supplied by the Docs shell and provides them
 * to the standalone Docs editor.
 */
export function DocsAdapter({
  children,
  clientInvoker,
}: PropsWithChildren<{
  clientInvoker: EditorRequiresClientMethods
}>) {
  const { application } = useApplication()
  const { userName, suggestionsEnabled, wordCountEnabled } = useSyncedState()
  const { displayNameForEmail } = useContactEmails()
  const role = application.getRole()
  const canEdit = role.canEdit()
  const canComment = role.canComment()
  const emojiPickerEnabled = useFeatureFlag(clientInvoker, 'DocsEmojiPicker')
  const pageBreaksEnabled = useFeatureFlag(clientInvoker, 'DocsPageBreaksEnabled')
  const subscriptSuperscriptEnabled = useFeatureFlag(clientInvoker, 'DocsSubscriptSuperscriptEnabled')
  const darkThemeEnabled = useFeatureFlag(clientInvoker, 'DocsDarkTheme')
  const { whatsNewDismissed, dismissWhatsNew } = useWhatsNewDismissals(clientInvoker, 'docs')
  const [languageCode, setLanguageCode] = useState(application.languageCode)
  useEffect(() => application.subscribeToLocale(setLanguageCode), [application])
  const messages = useDocsLocalization()
  const [dateLocale, setDateLocale] = useState(application.dateLocale)
  useEffect(() => application.subscribeToDateLocale(setDateLocale), [application])
  const dateFormat = useMemo(() => toDocsDateFormat(dateLocale), [dateLocale])
  const comments = useMemo(
    () => createDocsCommentsService(clientInvoker, application.eventBus),
    [clientInvoker, application.eventBus],
  )
  const { createNotification } = useNotifications()
  const [alertModal, showAlertModal] = useGenericAlertModal()
  const isAlpha = application.environment === 'alpha' || isDevOrBlack()
  const logger: DocsLogger = application.logger
  const reportError = useCallback<DocsDependencies['reportError']>((error, extra) => {
    reportErrorToSentry(error, undefined, extra)
  }, [])
  const openLink = useCallback(
    (url: string) => {
      void clientInvoker.openLink(url).catch(reportError)
    },
    [clientInvoker, reportError],
  )

  const showGenericAlertModal = useCallback(
    (message: string) => {
      clientInvoker.showGenericAlertModal(message)
    },
    [clientInvoker],
  )

  const createSuggestionThread = useCallback(
    (suggestionID: string, commentContent: string, suggestionType: SuggestionSummaryType) =>
      clientInvoker.createSuggestionThread(suggestionID, commentContent, suggestionType),
    [clientInvoker],
  )
  const getAllThreads = useCallback(() => clientInvoker.getAllThreads(), [clientInvoker])
  const reopenSuggestion = useCallback((threadId: string) => clientInvoker.reopenSuggestion(threadId), [clientInvoker])
  const rejectSuggestion = useCallback(
    (threadId: string, summary?: string) => clientInvoker.rejectSuggestion(threadId, summary),
    [clientInvoker],
  )

  const getDocumentUrl = useCallback(() => clientInvoker.getDocumentUrl(), [clientInvoker])
  const replaceDocumentUrl = useCallback((url: string) => clientInvoker.replaceDocumentUrl(url), [clientInvoker])
  const reportTelemetry = useCallback<DocsDependencies['reportTelemetry']>(
    (event) => {
      void clientInvoker.editorReportingTelemetry(hostTelemetryEvents[event]).catch(reportError)
    },
    [clientInvoker, reportError],
  )
  const createWarningNotification = useCallback(
    (message: string) => createNotification({ text: message, type: 'warning' }),
    [createNotification],
  )
  const createInfoNotification = useCallback(
    (message: string) => createNotification({ text: message, type: 'info' }),
    [createNotification],
  )
  const showAlert = useCallback(
    (title: string, message: string) => showAlertModal({ title, translatedMessage: message }),
    [showAlertModal],
  )
  const reportToolbarInteraction = useCallback(() => {
    void clientInvoker.editorReportingEvent(EditorEvent.ToolbarClicked, undefined).catch(reportError)
  }, [clientInvoker, reportError])
  const reportWordCount = useCallback<DocsDependencies['reportWordCount']>(
    (wordCount) => {
      void clientInvoker.reportWordCount(wordCount).catch(reportError)
    },
    [clientInvoker, reportError],
  )
  const subscribeToCollaboratorCursorNavigation = useCallback<
    DocsDependencies['subscribeToCollaboratorCursorNavigation']
  >(
    (callback) => application.syncedState.subscribeToEvent('ScrollToUserCursorData', ({ state }) => callback(state)),
    [application.syncedState],
  )

  const dependencies = useMemo<DocsDependencies>(
    () => ({
      userName,
      suggestionsEnabled,
      emojiPickerEnabled,
      pageBreaksEnabled,
      subscriptSuperscriptEnabled,
      darkThemeEnabled,
      messages,
      isAlpha,
      canEdit,
      canComment,
      languageCode,
      dateFormat,
      getDisplayNameForEmail: displayNameForEmail,
      comments,
      reportError,
      logger,
      openLink,
      showGenericAlertModal,
      createWarningNotification,
      createInfoNotification,
      showAlert,
      reportToolbarInteraction,
      reportWordCount,
      wordCountEnabled,
      subscribeToCollaboratorCursorNavigation,
      createSuggestionThread,
      getAllThreads,
      reopenSuggestion,
      rejectSuggestion,
      getDocumentUrl,
      replaceDocumentUrl,
      reportTelemetry,
      isDevOrBlack,
      showHostBackdrop,
      whatsNewDismissed,
      dismissWhatsNew,
    }),
    [
      userName,
      suggestionsEnabled,
      emojiPickerEnabled,
      pageBreaksEnabled,
      subscriptSuperscriptEnabled,
      darkThemeEnabled,
      messages,
      isAlpha,
      canEdit,
      canComment,
      languageCode,
      dateFormat,
      displayNameForEmail,
      comments,
      reportError,
      logger,
      openLink,
      showGenericAlertModal,
      createWarningNotification,
      createInfoNotification,
      showAlert,
      reportToolbarInteraction,
      reportWordCount,
      wordCountEnabled,
      subscribeToCollaboratorCursorNavigation,
      createSuggestionThread,
      getAllThreads,
      reopenSuggestion,
      rejectSuggestion,
      getDocumentUrl,
      replaceDocumentUrl,
      reportTelemetry,
      whatsNewDismissed,
      dismissWhatsNew,
    ],
  )

  return (
    <DocsDependenciesProvider dependencies={dependencies}>
      {children}
      {alertModal}
    </DocsDependenciesProvider>
  )
}
