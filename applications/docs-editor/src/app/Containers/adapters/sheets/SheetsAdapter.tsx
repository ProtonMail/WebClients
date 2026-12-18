import { useNotifications } from '@proton/app-context/useNotifications'
import { SheetsPatchesType as StoredSheetsPatchesType } from '@proton/docs-shared/SheetsPatchesType'
import type { EditorRequiresClientMethods } from '@proton/docs-shared/Bridge/EditorRequiresClientMethods'
import type { SheetImportData } from '@proton/docs-shared/SheetImportData'
import { SheetImportDestination, SheetImportEvent } from '@proton/docs-shared/SheetImportData'
import { isDevOrBlack } from '@proton/shared/lib/env'
import type { PropsWithChildren } from 'react'
import { useMemo } from 'react'

import { useSyncedState } from '../../../Hooks/useSyncedState'
import { reportErrorToSentry } from '../../../Utils/errorMessage'
import { useApplication } from '../../ApplicationProvider'
import type {
  SheetsPatchCategory,
  SheetsDependencies,
  SheetsEditorToShellActions,
  SheetsLogger,
  SheetsSession,
  SheetsShellToEditorActions,
  SpreadsheetImportDestination,
  SpreadsheetImportRequest,
} from '@proton-docs/sheets-editor'
import { useSheetsLocalization } from './useSheetsLocalization'
import { useResolvedAppPlatform } from './utils/use-resolved-app-platform'
import { createSheetsFileMenuActions } from './utils/create-sheets-file-menu-actions'
import { toCollaboratorCursorNavigationDestination } from './utils/collaborator-cursor-navigation-adapter'
import { toStoredSheetsActionType } from './utils/sheets-action-adapter'
import { toHostSheetsTelemetry } from './utils/sheetsTelemetryAdapter'
import { useSheetsFeatureFlags } from './utils/use-sheets-feature-flags'
import { useSheetsTheme } from './utils/useSheetsTheme'
import type { SheetsEditorSource } from './sheets-editor-source'
import { showHostBackdrop } from '../../../Bridge/HostBackdrop'
import { useWhatsNewDismissals } from '../useWhatsNewDismissals'

type SheetsAdapterProps = PropsWithChildren<{
  clientInvoker: EditorRequiresClientMethods
  /** The editor whose dependencies context the children read. */
  sheetsEditor: SheetsEditorSource
}>

const storedSheetsPatchesTypes = {
  Base: StoredSheetsPatchesType.Base,
  Delta: StoredSheetsPatchesType.Delta,
  Drifted: StoredSheetsPatchesType.Drifted,
} satisfies Record<SheetsPatchCategory, StoredSheetsPatchesType>

function toStoredSheetsPatchesType(type: SheetsPatchCategory | undefined): StoredSheetsPatchesType | undefined {
  return type === undefined ? undefined : storedSheetsPatchesTypes[type]
}

/**
 * Docs host glue that collects SheetsDependencies and provides them to the sheets editor.
 */
export function SheetsAdapter({ children, clientInvoker, sheetsEditor }: SheetsAdapterProps) {
  const { SheetsDependenciesProvider, resolveDefaultWorkbookLocale } = sheetsEditor
  const { messages, localization } = useSheetsLocalization(resolveDefaultWorkbookLocale)
  const { createNotification } = useNotifications()
  const { application } = useApplication()
  const { theme, setThemeSetting } = useSheetsTheme(clientInvoker)
  const appPlatform = useResolvedAppPlatform(clientInvoker)
  const featureFlags = useSheetsFeatureFlags(clientInvoker)
  const { whatsNewDismissed, dismissWhatsNew } = useWhatsNewDismissals(clientInvoker, 'sheets')

  const { userName, receivedEverythingFromRTS, canOrganize } = useSyncedState()
  const canEdit = application.getRole().canEdit()
  const logger: SheetsLogger = application.logger

  const shellToEditorActions = useMemo<SheetsShellToEditorActions>(
    () => ({
      subscribeToSheetImport: (callback) =>
        application.eventBus.addEventCallback<SheetImportData>((data) => {
          const destinations: Record<SheetImportDestination, SpreadsheetImportDestination> = {
            [SheetImportDestination.InsertAsNewSheet]: 'insert-as-new-sheet',
            [SheetImportDestination.ReplaceAtSelectedCell]: 'replace-at-selected-cell',
            [SheetImportDestination.ReplaceCurrentSheet]: 'replace-current-sheet',
            [SheetImportDestination.ReplaceSpreadsheet]: 'replace-spreadsheet',
          }
          const request: SpreadsheetImportRequest = {
            file: data.file,
            shouldConvertCellContents: data.shouldConvertCellContents,
            destination: destinations[data.destination],
          }
          callback(request)
        }, SheetImportEvent),
      subscribeToCollaboratorCursorNavigation: (callback) =>
        application.syncedState.subscribeToEvent('ScrollToUserCursorData', (data) => {
          const destination = toCollaboratorCursorNavigationDestination(data.state)
          if (destination) {
            callback(destination)
          }
        }),
    }),
    [application.eventBus, application.syncedState],
  )

  const editorToShellActions = useMemo<SheetsEditorToShellActions>(
    () => ({
      openLink: (url) => clientInvoker.openLink(url),
      fileMenuActions: createSheetsFileMenuActions(clientInvoker),
      storeSpreadsheetAction: (type, content) => {
        void clientInvoker.storeSpreadsheetAction(toStoredSheetsActionType(type), content).catch(console.error)
      },
      storeSpreadsheetPatches: (patches, updateHash, type) => {
        void clientInvoker
          .storeSpreadsheetPatches(patches, updateHash, toStoredSheetsPatchesType(type))
          .catch(console.error)
      },
      hasBasePatchesStored: () => clientInvoker.hasBasePatchesStored(),
      fetchExternalImage: (url) => clientInvoker.fetchExternalImageAsBase64(url),
      showHostBackdrop,
      showGenericInfoModal: (props) => {
        clientInvoker.showGenericInfoModal(props)
      },
      showNotification: (notification) => createNotification(notification),
      reloadClient: () => {
        void clientInvoker.reloadClient()
      },
      reportUserInterfaceError: (error, extraInfo) => {
        void clientInvoker.reportUserInterfaceError(error, extraInfo)
      },
      reportError: (error, extra) => {
        reportErrorToSentry(error, undefined, extra)
      },
      reportTelemetry: (report) => {
        const telemetry = toHostSheetsTelemetry(report)
        if (!telemetry) {
          return
        }
        const { event, dimensions } = telemetry
        void clientInvoker
          .editorReportingSheetsTelemetry(event, dimensions)
          .catch((error) => reportErrorToSentry(error))
      },
      reportSheetsYjsDriftDetected: (reason) => {
        void clientInvoker.reportSheetsYjsDriftDetected(reason)
      },
      showYjsDriftDetectedErrorModal: (driftLogDetails) => {
        void clientInvoker.showYjsDriftDetectedErrorModal(driftLogDetails)
      },
      setThemeSetting,
      dismissWhatsNew,
    }),
    [clientInvoker, createNotification, setThemeSetting, dismissWhatsNew],
  )

  const session = useMemo<SheetsSession>(
    () => ({
      receivedEverythingFromRTS,
      userName,
      isDevOrBlack,
      canEdit,
      canOrganize,
      versionInfo: {
        environment: application.environment,
        version: application.appVersion,
      },
      logger,
      appPlatform,
      theme,
      featureFlags,
      // Until the platform is known too, as Sheets hides What's new in the mobile apps
      whatsNewDismissed: appPlatform === null ? null : whatsNewDismissed,
      localization,
    }),
    [
      appPlatform,
      application.appVersion,
      application.environment,
      canEdit,
      canOrganize,
      logger,
      theme,
      featureFlags,
      whatsNewDismissed,
      localization,
      receivedEverythingFromRTS,
      userName,
    ],
  )

  const dependencies = useMemo<SheetsDependencies>(
    () => ({
      ...shellToEditorActions,
      ...editorToShellActions,
      ...session,
      messages,
      licenseKey: process.env.DOCS_SHEETS_KEY,
    }),
    [shellToEditorActions, editorToShellActions, session, messages],
  )

  return <SheetsDependenciesProvider dependencies={dependencies}>{children}</SheetsDependenciesProvider>
}
