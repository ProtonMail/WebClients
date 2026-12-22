import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary'
import type { DocumentType } from '@proton/docs-shared/BasicTypes'
import type { ClientRequiresEditorMethods } from '@proton/docs-shared/Bridge/ClientRequiresEditorMethods'
import type { CommentMarkNodeChangeData } from '@proton/docs-shared/CommentsEvent'
import type { DocumentRoleType } from '@proton/docs-shared/Doc/DocumentRole'
import type { RtsMessagePayload } from '@proton/docs-shared/Doc/RtsMessagePayload'
import type { SheetImportData } from '@proton/docs-shared/SheetImportData'
import { BridgeOriginProvider } from '@proton/docs-shared/Bridge/BridgeOriginProvider'
import { EDITOR_READY_POST_MESSAGE_EVENT } from '@proton/docs-shared/Bridge/EditorReadyEvent'
import { CommentsEvent } from '@proton/docs-shared/CommentsEvent'
import { LiveCommentsEvent } from '@proton/docs-shared/LiveCommentsEvent'
import { SheetImportEvent } from '@proton/docs-shared/SheetImportData'

import { bootstrapEditorApp } from '../Lib/Bootstrap'
import { c } from 'ttag'
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader'
import { loadLocales } from '@proton/account/bootstrap'
import { dateLocale } from '@proton/shared/lib/i18n'
import { reportErrorToSentry } from '../Utils/errorMessage'
import { listenForPrintShortcut } from '../Utils/printShortcut'
import {
  $getSelection,
  $isRangeSelection,
  $setSelection,
  type LexicalEditor,
  type SerializedEditorState,
} from 'lexical'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSyncedState } from '../Hooks/useSyncedState'
import config from '../config'
import debounce from 'lodash/debounce'
import locales from '../locales'
import noop from '@proton/utils/noop'
import type { EditorState, BaseSelection, SerializedLexicalNode } from 'lexical'
import type { useBridge } from '../Lib/useBridge'
import useEffectOnce from '@proton/hooks/useEffectOnce'
import { useEditorState, useMigrationEditingLockCallback } from './EditorStateProvider'
import { IS_CHROME } from '../Shared/environment'
import { $generateJSONFromSelectedNodes } from '@lexical/clipboard'
import { uint8ArrayToUtf8String } from '@protontech/crypto/utils'
import { useStore } from 'zustand'
import { SheetsAdapter } from './adapters/sheets/SheetsAdapter'
import type { SpreadsheetRef } from '@proton-docs/sheets-editor'
import { toSheetsInitialization } from './adapters/sheets/utils/sheets-initialization-adapter'
import { useSheetsEditorSource } from './adapters/sheets/utils/use-sheets-editor-source'
import SheetsLayout from './SheetsLayout'
import { useSpreadsheetEditorMounting } from './useSpreadsheetEditorMounting'
import { useEditorTheme } from '../Theme/EditorThemeProvider'
import { DocsAdapter } from './adapters/docs/DocsAdapter'
import {
  addCopiedCommentHeader,
  DocsLayoutContainer,
  EditorSystemMode,
  EditorUserMode,
  exportDataFromEditorState,
  getDocsLayoutScrollContainer,
  getEditorStateFromSerializedNodes,
  PreviewModeEditor,
  rejectAllSuggestions,
  removeCommentThreadMarks,
  SHOW_ALL_COMMENTS_COMMAND,
  StandaloneDocsEditor,
  type EditorInitializationConfig as DocsEditorInitializationConfig,
} from '@proton-docs/docs-editor'
import { toDocsExportFormat, toDocsInitialization } from './adapters/docs/utils/docs-conversion-adapter'

type AppProps = {
  documentType: DocumentType
  systemMode: EditorSystemMode
  bridgeState: ReturnType<typeof useBridge>
}

type SheetsInitializationMode = 'resolving' | 'legacy' | 'after-initial-load'

export function App({ documentType, systemMode, bridgeState }: AppProps) {
  const { application, bridge, docState, docMap, editorConfig, setEditorConfig, didSetInitialConfig } = bridgeState
  const { suggestionsEnabled, receivedEverythingFromRTS } = useSyncedState()
  const { userMode, setUserMode, editorHidden, setEditorHidden, editingLocked, setEditingLocked } =
    useStore(useEditorState())
  const setMigrationEditingLocked = useMigrationEditingLockCallback()

  const [isPublicMode, setIsPublicMode] = useState(false)
  const { setTheme } = useEditorTheme()
  const [editorError, setEditorError] = useState<Error | undefined>(undefined)
  const [docsEditorInitializationConfig, setDocsEditorInitializationConfig] = useState<DocsEditorInitializationConfig>()

  const isSuggestionMode = userMode === EditorUserMode.Suggest
  useEffect(() => {
    if (isSuggestionMode && !suggestionsEnabled) {
      setUserMode(EditorUserMode.Edit)
    }
  }, [isSuggestionMode, setUserMode, suggestionsEnabled])

  const [showTreeView, setShowTreeView] = useState(false)

  useEffectOnce(() => {
    ;(async () => {
      await bootstrapEditorApp({ config })
    })().catch(noop)
  })

  const editorRef = useRef<LexicalEditor | null>(null)
  const spreadsheetRef = useRef<SpreadsheetRef | null>(null)
  const { isSpreadsheetEditorUnmounted, setSpreadsheetEditorMounted, onSpreadsheetEditorReady } =
    useSpreadsheetEditorMounting()
  const latestSpreadsheetStateToLogRef = useRef<unknown>({})
  const [clonedEditorState, setClonedEditorState] = useState<EditorState>()
  const [isEditorRefReady, setIsEditorRefReady] = useState(false)
  const scrollPositionBeforePreview = useRef<number | null>(null)
  const [tableOfContentsVisibleState, setTableOfContentsVisibleState] = useState(false)

  /**
   * Loaded only for a Doc, before it mounts: the editor's stylesheet carries Tailwind preflight, which
   * must stay off the page for Sheets.
   */
  const [isDocsStylesheetLoaded, setIsDocsStylesheetLoaded] = useState(false)
  useEffect(() => {
    if (!didSetInitialConfig || documentType !== 'doc') {
      return
    }
    import(/* webpackChunkName: "docs-editor-package-style" */ '@proton-docs/docs-editor/style.css')
      .then(() => setIsDocsStylesheetLoaded(true))
      .catch((error) => {
        reportErrorToSentry(error)
        void bridge.getClientInvoker().reportUserInterfaceError(error, { irrecoverable: true })
      })
  }, [bridge, didSetInitialConfig, documentType])

  const [sheetsInitializationMode, setSheetsInitializationMode] = useState<SheetsInitializationMode>('resolving')
  const sheetsEditor = useSheetsEditorSource(bridge.getClientInvoker(), didSetInitialConfig && documentType === 'sheet')
  useEffect(() => {
    if (!didSetInitialConfig) {
      return
    }
    bridge
      .getClientInvoker()
      .checkIfFeatureFlagIsEnabled('SheetsMountAfterInitialLoadDisabled')
      .then((isDisabled) => {
        setSheetsInitializationMode(isDisabled ? 'legacy' : 'after-initial-load')
      })
      .catch((error) => {
        console.error(error)
        setSheetsInitializationMode('legacy')
      })
  }, [bridge, didSetInitialConfig])
  useEffect(() => {
    if (!docState) {
      return
    }
    if (documentType === 'sheet' && sheetsInitializationMode === 'after-initial-load') {
      docState.onEditorReadyToReceiveUpdates()
    }
  }, [documentType, sheetsInitializationMode, docState])

  useEffect(() => {
    if (userMode !== EditorUserMode.Preview) {
      return
    }

    if (!editorRef.current) {
      return
    }

    setClonedEditorState(editorRef.current.getEditorState().clone())

    return editorRef.current.registerUpdateListener(({ editorState }) => {
      setClonedEditorState(editorState.clone())
    })
    // isEditorRefReady is included so the effect re-runs once the Lexical ref
    // attaches, which can happen after userMode flips to Preview for viewers.
  }, [userMode, isEditorRefReady])

  const updateFrameSize = useCallback(() => {
    if (!bridge || !editorRef.current) {
      return
    }
    const rootElement = editorRef.current.getRootElement()
    if (rootElement) {
      bridge.getClientInvoker().updateFrameSize(rootElement.scrollHeight)
    }
  }, [bridge])

  const setEditorRef = useCallback(
    (instance: LexicalEditor | null) => {
      editorRef.current = instance
      setIsEditorRefReady(!!instance)

      if (editorRef.current) {
        updateFrameSize()
      }

      /**
       * Remove comment marks if we are in system presentation mode.
       * Do not remove for UserMode, since once we remove them, we can't add them back once they back into edit mode.
       */
      if (
        (systemMode === EditorSystemMode.Revision || systemMode === EditorSystemMode.PublicView) &&
        editorRef.current
      ) {
        removeCommentThreadMarks(editorRef.current)
        rejectAllSuggestions(editorRef.current)
      }
    },
    [systemMode, updateFrameSize],
  )

  const notifyParentEditorIsReady = useCallback(() => {
    window.parent.postMessage(EDITOR_READY_POST_MESSAGE_EVENT, BridgeOriginProvider.GetClientOrigin())
  }, [])

  const scrollPositionBeforePrint = useRef<number | null>(null)
  const selectionBeforePrint = useRef<BaseSelection | null>(null)
  const applyBeforePrintFixesForChrome = useCallback(() => {
    const editor = editorRef.current
    if (!editor) {
      return
    }
    if (!IS_CHROME) {
      return
    }
    /**
     * Opening the print dialog directly on Chrome (e.g using the Cmd+P shortcut)
     * when the focus is in the editor scrolls the editor to the top, and if the
     * selection is collapsed correctly restores the scroll position after print.
     * However, if it is not collapsed it doesn't restore the scroll position.
     * So we store the current scroll position so that we can restore it ourselves.
     */
    const rootElement = editor.getRootElement()
    const scrollContainer = getDocsLayoutScrollContainer(rootElement)
    if (scrollContainer) {
      scrollPositionBeforePrint.current = scrollContainer.scrollTop
    }
    /*
     * Chrome has an issue when the editor is scrolled and there is
     * a selection, calling `window.print` only prints a cut-out version
     * of the document and opening print dialog directly prints a
     * shrunk down version of the document.
     * So we remove the selection before printing, and reinstate it on
     * afterprint.
     */
    if (!selectionBeforePrint.current) {
      editor.update(
        () => {
          const selection = $getSelection()
          selectionBeforePrint.current = selection ? selection.clone() : null
          $setSelection(null)
        },
        {
          discrete: true,
        },
      )
    }
  }, [])

  /** Settles once the print dialog closes */
  const printDocument = useCallback(
    async (documentName?: string) => {
      // Firefox and Safari name the PDF after this frame's title. Nothing shows it, so it keeps the name.
      if (documentName) {
        document.title = documentName
      }
      applyBeforePrintFixesForChrome()
      if (IS_CHROME) {
        // Because of the chrome print bug, we need to wait for the
        // removal of the selection to actually get committed before
        // we call `window.print`. The timeout is not required when
        // the print dialog is opened directly.
        await new Promise((resolve) => setTimeout(resolve))
      }
      window.print()
    },
    [applyBeforePrintFixesForChrome],
  )

  // The client prints the live document, naming the PDF after it. A revision or public view prints here, unnamed.
  const printFromShortcut = useCallback(() => {
    if (systemMode !== EditorSystemMode.Edit) {
      void printDocument()
      return
    }
    bridge
      .getClientInvoker()
      .handleFileMenuAction({ type: 'print' })
      .catch((error) => application.logger.warn('Could not ask the client to print', error))
  }, [application, bridge, printDocument, systemMode])

  useEffect(() => listenForPrintShortcut(window, printFromShortcut), [printFromShortcut])

  const onEditorLoadError = useCallback(
    (message: string) => {
      const error = new Error(message)

      void bridge.getClientInvoker().reportUserInterfaceError(error, { irrecoverable: true })

      // Not the user's translated message, which would make each locale its own Sentry issue. Its stack says which
      // load failed.
      reportErrorToSentry(new Error('The editor failed to load the document'))
    },
    [bridge],
  )

  useEffect(() => {
    if (!docState) {
      return
    }

    const requestHandler: ClientRequiresEditorMethods = {
      async syncProperty(property, value) {
        void application.syncedState.setProperty(property, value)
      },

      async syncEvent(event) {
        void application.syncedState.emitEvent(event)
      },

      async setTheme(theme) {
        setTheme(theme)
      },

      async receiveMessage(message: RtsMessagePayload) {
        void docState.receiveMessage(message)
      },

      async loadUserSettings(settings) {
        void loadLocales({ locales, userSettings: settings })
          .catch(reportErrorToSentry)
          .finally(() => application.setDateLocale(dateLocale))
        application.setLocale(settings.Locale)
      },

      async showEditor() {
        setEditorHidden(false)
      },

      async showCommentsPanel() {
        const editor = editorRef.current
        if (!editor) {
          return
        }
        editor.dispatchCommand(SHOW_ALL_COMMENTS_COMMAND, undefined)
      },

      async getClientId() {
        return docState.getClientId()
      },

      async performOpeningCeremony() {
        void docState.performOpeningCeremony()
      },

      async performClosingCeremony() {
        void docState.performClosingCeremony()
      },

      async getDocumentState() {
        return docState.getDocState()
      },

      async replaceEditorState(state: SerializedEditorState) {
        const editorState = editorRef.current?.parseEditorState(state)
        if (!editorState) {
          return
        }

        editorRef.current?.setEditorState(editorState)
      },

      async handleCommentsChange() {
        application.eventBus.publish({
          type: CommentsEvent.CommentsChanged,
          payload: undefined,
        })
      },

      async handleTypingStatusChange(threadId: string) {
        application.eventBus.publish({
          type: LiveCommentsEvent.TypingStatusChange,
          payload: {
            threadId,
          },
        })
      },

      async handleCreateCommentMarkNode(markID: string) {
        application.eventBus.publish<CommentMarkNodeChangeData>({
          type: CommentsEvent.CreateMarkNode,
          payload: {
            markID,
          },
        })
      },

      async handleRemoveCommentMarkNode(markID: string) {
        application.eventBus.publish<CommentMarkNodeChangeData>({
          type: CommentsEvent.RemoveMarkNode,
          payload: {
            markID,
          },
        })
      },

      async handleResolveCommentMarkNode(markID: string) {
        application.eventBus.publish<CommentMarkNodeChangeData>({
          type: CommentsEvent.ResolveMarkNode,
          payload: {
            markID,
          },
        })
      },

      async handleUnresolveCommentMarkNode(markID: string) {
        application.eventBus.publish<CommentMarkNodeChangeData>({
          type: CommentsEvent.UnresolveMarkNode,
          payload: {
            markID,
          },
        })
      },

      async changeLockedState(locked) {
        setEditingLocked(locked)
      },

      async initializeEditor(
        documentId: string,
        userAddress: string,
        role: DocumentRoleType,
        isPublicMode,
        appVersion,
        editorInitializationConfig,
      ) {
        if (documentType === 'doc') {
          let initializationConfig: DocsEditorInitializationConfig | undefined
          try {
            initializationConfig = toDocsInitialization(editorInitializationConfig)
          } catch {
            onEditorLoadError(c('Error').t`Failed to import document due to unsupported file format.`)
            return
          }
          setDocsEditorInitializationConfig(initializationConfig)
        }

        docMap.set(documentId, docState.getDoc())
        application.setRole(role)
        setIsPublicMode(isPublicMode)
        application.setAppVersion(appVersion)
        application.logger.info('Initialized editor with role', role, 'config', editorInitializationConfig)

        const userCanEdit = application.getRole().canEdit()
        if (!userCanEdit) {
          setUserMode(EditorUserMode.Preview)
        }

        if (editorInitializationConfig) {
          setEditorConfig({ documentId, userAddress, editorInitializationConfig: editorInitializationConfig })
          if (editorInitializationConfig.mode === 'conversion') {
            docState.setIsInConversionFromOtherFormat()
          }
        } else {
          setEditorConfig({ documentId, userAddress: userAddress })
        }
      },

      async broadcastPresenceState() {
        docState.broadcastPresenceState()
      },

      async exportData(format, options): Promise<Uint8Array<ArrayBuffer>> {
        if (editorRef.current) {
          const editorState = editorRef.current.getEditorState().toJSON()

          try {
            const result = await exportDataFromEditorState(
              editorState,
              toDocsExportFormat(format),
              {
                fetchExternalImageAsBase64: async (url) => bridge.getClientInvoker().fetchExternalImageAsBase64(url),
                reportError: (error, extra) => reportErrorToSentry(error, undefined, extra),
              },
              options,
            )
            return result
          } catch (error) {
            void bridge.getClientInvoker().showGenericAlertModal(c('Error').t`Failed to export document.`)
            throw error
          }
        } else if (spreadsheetRef.current) {
          switch (format) {
            case 'xlsx':
            case 'ods':
            case 'csv':
            case 'tsv':
            case 'yjs':
              return spreadsheetRef.current.exportData(format)
            default:
              throw new Error(`Spreadsheet cannot be exported to format ${format}`)
          }
        }

        throw new Error('Could not export data for current doc/sheet')
      },

      async addCopiedCommentHeaders(comments): Promise<string[]> {
        return comments.map(({ content, type, ...original }) => addCopiedCommentHeader(content, type, original))
      },

      async printAsPDF(documentName?: string): Promise<void> {
        return printDocument(documentName)
      },

      async getCurrentEditorState(): Promise<SerializedEditorState | undefined> {
        if (!editorRef.current) {
          return undefined
        }

        return editorRef.current.getEditorState().toJSON()
      },

      async toggleDebugTreeView() {
        setShowTreeView((show) => !show)
      },

      async getCurrentSelection(format) {
        const editor = editorRef.current
        if (!editor) {
          return null
        }

        try {
          const selection = editor.read(() => {
            const selection = $getSelection()
            if (!$isRangeSelection(selection) || selection.isCollapsed()) {
              return null
            }
            return selection
          })

          let editorState: SerializedEditorState | null = null
          if (selection) {
            editor.update(
              () => {
                const { nodes } = $generateJSONFromSelectedNodes<SerializedLexicalNode>(editor, selection)
                editorState = getEditorStateFromSerializedNodes(nodes, (error, extra) =>
                  reportErrorToSentry(error, undefined, extra),
                )
              },
              {
                discrete: true,
              },
            )
          } else {
            editorState = editor.getEditorState().toJSON()
          }
          if (!editorState) {
            return null
          }

          const result = await exportDataFromEditorState(editorState, toDocsExportFormat(format), {
            fetchExternalImageAsBase64: async (url) => bridge.getClientInvoker().fetchExternalImageAsBase64(url),
            reportError: (error, extra) => reportErrorToSentry(error, undefined, extra),
          })
          const resultString = uint8ArrayToUtf8String(result)

          if (selection) {
            editor.update(
              () => {
                $setSelection(selection.clone())
              },
              {
                discrete: true,
              },
            )
          }

          return resultString
        } catch (error) {
          console.error('Could not copy as markdown', error)
          return null
        }
      },

      async getLocalSpreadsheetStateJSON() {
        return latestSpreadsheetStateToLogRef.current
      },

      async getYDocAsJSON() {
        const ydoc = docState.getDoc()
        return ydoc.toJSON()
      },

      async getEditorBuildInfo() {
        return { appVersion: config.APP_VERSION, commit: config.COMMIT }
      },

      async importDataIntoSheet(data) {
        application.eventBus.publish<SheetImportData>({
          type: SheetImportEvent,
          payload: data,
        })
      },

      async replaceLocalSpreadsheetState(state, broadcastPatches) {
        if (spreadsheetRef.current) {
          spreadsheetRef.current.replaceLocalSpreadsheetState(state, broadcastPatches)
        }
      },

      async showSpreadsheetCellChanges(changes) {
        spreadsheetRef.current?.showCellChanges(changes)
      },

      async goToSpreadsheetCell(sheetId, rowIndex, columnIndex) {
        spreadsheetRef.current?.goToCell(sheetId, rowIndex, columnIndex)
      },

      async setSpreadsheetEditorMounted(isMounted) {
        await setSpreadsheetEditorMounted(isMounted)
      },

      async focusSpreadsheet() {
        if (spreadsheetRef.current) {
          spreadsheetRef.current.focusSheet?.()
        }
      },

      async markImportUpdateAsSuccessful(uuid: string) {
        void docState.markImportUpdateAsSuccessful(uuid)
      },

      async generateSpreadsheetPatches() {
        if (spreadsheetRef.current) {
          return spreadsheetRef.current.generatePatches()
        }
        return undefined
      },

      async applyPatches(patches: unknown) {
        if (spreadsheetRef.current) {
          spreadsheetRef.current.applyPatches(patches)
        }
      },

      async setTableOfContentsVisible(visible: boolean) {
        setTableOfContentsVisibleState(visible)
      },
    }

    application.logger.info('Setting request handler for bridge')
    bridge.setClientRequestHandler(requestHandler)

    notifyParentEditorIsReady()
  }, [
    application,
    bridge,
    docMap,
    docState,
    documentType,
    notifyParentEditorIsReady,
    onEditorLoadError,
    printDocument,
    setEditingLocked,
    setEditorConfig,
    setEditorHidden,
    setSpreadsheetEditorMounted,
    setTheme,
    setUserMode,
  ])

  const onUserModeChange = useCallback(
    (mode: EditorUserMode) => {
      const canSwitchToSuggestionMode = suggestionsEnabled
      if (mode === EditorUserMode.Suggest && !canSwitchToSuggestionMode) {
        return
      }

      if ((mode === EditorUserMode.Edit || mode === EditorUserMode.Suggest) && !application.getRole().canEdit()) {
        return
      }

      if (mode === EditorUserMode.Preview) {
        scrollPositionBeforePreview.current =
          getDocsLayoutScrollContainer(editorRef.current?.getRootElement())?.scrollTop ?? null
      }

      setUserMode(mode)
    },
    [application, setUserMode, suggestionsEnabled],
  )

  useEffect(() => {
    if (!bridge) {
      return
    }

    const updateFrameSizeDebounced = debounce(() => {
      updateFrameSize()
    }, 1_000)

    const removeListener = editorRef.current?.registerUpdateListener(updateFrameSizeDebounced)
    window.addEventListener('resize', updateFrameSizeDebounced)

    updateFrameSize()

    return () => {
      removeListener?.()
      window.removeEventListener('resize', updateFrameSizeDebounced)
    }
  }, [bridge, updateFrameSize])

  useEffect(() => {
    function handleBeforePrint(event: Event) {
      event.preventDefault()
      updateFrameSize()
      applyBeforePrintFixesForChrome()
    }

    function handleAfterPrint() {
      if (IS_CHROME) {
        editorRef.current?.update(() => {
          if (selectionBeforePrint.current) {
            $setSelection(selectionBeforePrint.current)
          }
          selectionBeforePrint.current = null
        })
        const rootElement = editorRef.current?.getRootElement()
        const scrollContainer = getDocsLayoutScrollContainer(rootElement)
        const scrollPositionBefore = scrollPositionBeforePrint.current
        if (scrollContainer && scrollPositionBefore !== null) {
          const scrollPositionAfter = scrollContainer.scrollTop
          if (scrollPositionBefore !== scrollPositionAfter) {
            scrollContainer.scrollTop = scrollPositionBefore
          }
        }
      }
    }

    window.addEventListener('beforeprint', handleBeforePrint)
    window.addEventListener('afterprint', handleAfterPrint)

    return () => {
      window.removeEventListener('beforeprint', handleBeforePrint)
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [applyBeforePrintFixesForChrome, updateFrameSize])

  const onEditorReadyToReceiveUpdates = useCallback(() => {
    if (!docState) {
      throw new Error('docState is not set')
    }

    if (documentType !== 'sheet' || sheetsInitializationMode === 'legacy') {
      docState.onEditorReadyToReceiveUpdates()
      application.logger.info('Editor is ready to receive updates')
    }
    if (documentType === 'sheet') {
      void onSpreadsheetEditorReady()
    }
  }, [docState, application.logger, documentType, sheetsInitializationMode, onSpreadsheetEditorReady])

  const onEditorError = useCallback(
    (error: Error) => {
      /** Report a UI displayable error */
      const message = c('Error')
        .t`An error occurred while loading the document. To prevent document corruption, the editor has been locked. Please reload the page and try again. If the error persists, please open Version History from the menu options to attempt to restore your document to an earlier version.`
      void bridge
        .getClientInvoker()
        .reportUserInterfaceError(new Error(message), { irrecoverable: false, lockEditor: true })

      /** Report the underlying error, once: the logger sends it to Sentry, which the client tags as the editor's */
      application.logger.error('A lexical error occurred', error)

      setEditorError(error)
    },
    [application.logger, bridge],
  )

  const isResolvingSheetsInitializationMode = documentType === 'sheet' && sheetsInitializationMode === 'resolving'
  const isLoadingDocsStylesheet = documentType === 'doc' && !isDocsStylesheetLoaded
  const hostEditorInitializationConfig = editorConfig.current?.editorInitializationConfig
  const sheetsInitialization = useMemo(
    () => toSheetsInitialization(hostEditorInitializationConfig),
    [hostEditorInitializationConfig],
  )

  if (
    !didSetInitialConfig ||
    !editorConfig.current ||
    !docState ||
    isResolvingSheetsInitializationMode ||
    isLoadingDocsStylesheet
  ) {
    application.logger.debug('Attempting to render editor before it is ready', {
      didSetInitialConfig,
      editorConfig: editorConfig.current,
      docState,
      isResolvingSheetsInitializationMode,
      isLoadingDocsStylesheet,
    })

    return (
      <div className="flex-column absolute left-0 top-0 flex h-full w-full items-center justify-center">
        <CircleLoader size="large" />
      </div>
    )
  }

  const isPreviewMode = systemMode === EditorSystemMode.Edit && userMode === EditorUserMode.Preview
  const showPreviewModeEditor = isPreviewMode && clonedEditorState

  if (documentType === 'doc') {
    return (
      <DocsLayoutContainer isSuggestionMode={isSuggestionMode}>
        {showPreviewModeEditor && (
          <DocsAdapter clientInvoker={bridge.getClientInvoker()}>
            <PreviewModeEditor
              clonedEditorState={clonedEditorState}
              onUserModeChange={onUserModeChange}
              initialScrollTop={scrollPositionBeforePreview.current}
              tableOfContentsVisible={tableOfContentsVisibleState}
              hidden={editorHidden}
            />
          </DocsAdapter>
        )}

        <div style={{ display: isPreviewMode ? 'none' : 'contents' }}>
          <DocsAdapter clientInvoker={bridge.getClientInvoker()}>
            <StandaloneDocsEditor
              docMap={docMap}
              docState={docState}
              documentId={editorConfig.current.documentId}
              editingLocked={editingLocked || userMode === EditorUserMode.Preview}
              editorInitializationConfig={docsEditorInitializationConfig}
              hidden={editorHidden}
              isSuggestionsFeatureEnabled={suggestionsEnabled}
              lexicalError={editorError}
              onEditorError={onEditorError}
              onEditorReadyToReceiveUpdates={onEditorReadyToReceiveUpdates}
              onEditorLoadError={onEditorLoadError}
              onUserModeChange={onUserModeChange}
              setEditorRef={setEditorRef}
              showTreeView={showTreeView}
              systemMode={systemMode}
              userMode={userMode}
              userAddress={editorConfig.current.userAddress}
              tableOfContentsVisible={tableOfContentsVisibleState}
            />
          </DocsAdapter>
        </div>
      </DocsLayoutContainer>
    )
  }

  if (documentType === 'sheet') {
    const isWaitingForInitialUpdates = sheetsInitializationMode === 'after-initial-load' && !receivedEverythingFromRTS
    if (!sheetsEditor || isWaitingForInitialUpdates || isSpreadsheetEditorUnmounted) {
      if (isWaitingForInitialUpdates) {
        application.logger.info('Waiting for initial updates to be applied before mounting Sheets editor')
      }

      return (
        <SheetsLayout>
          <div className="flex-column absolute left-0 top-0 flex h-full w-full items-center justify-center">
            <CircleLoader size="large" />
            <p className="text-neutral text-sm">{c('Info').t`Loading spreadsheet content...`}</p>
          </div>
        </SheetsLayout>
      )
    }

    const { StandaloneSheetsEditor } = sheetsEditor

    return (
      <SheetsLayout>
        <ErrorBoundary
          onError={(error) => {
            reportErrorToSentry(error)
          }}
        >
          <SheetsAdapter clientInvoker={bridge.getClientInvoker()} sheetsEditor={sheetsEditor}>
            <StandaloneSheetsEditor
              ref={spreadsheetRef}
              docState={docState}
              hidden={editorHidden}
              onEditorReadyToReceiveUpdates={onEditorReadyToReceiveUpdates}
              initialization={sheetsInitialization}
              isVersionHistoryView={systemMode === EditorSystemMode.Revision}
              editingLocked={editingLocked || userMode === EditorUserMode.Preview}
              setMigrationEditingLocked={setMigrationEditingLocked}
              updateLocalStateToLog={(state) => {
                latestSpreadsheetStateToLogRef.current = state
              }}
              isPublicMode={isPublicMode}
              shouldUseCustomYjsInitialization={sheetsInitializationMode === 'legacy'}
            />
          </SheetsAdapter>
        </ErrorBoundary>
      </SheetsLayout>
    )
  }

  return null
}
