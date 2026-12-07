import type { DataTypesThatDocumentCanBeExportedAs } from '@proton/docs-shared/ExportableDataType'
import { TelemetryDocsSheetsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

/** Metabase's `source` of `spreadsheet.created`: a new empty spreadsheet, a file from Drive opened in Sheets, or a copy */
type SpreadsheetCreatedSource = 'blank' | 'import' | 'copy'

const SPREADSHEET_DOWNLOAD_FORMATS: readonly DataTypesThatDocumentCanBeExportedAs[] = ['xlsx', 'ods', 'csv', 'tsv']

export function reportSpreadsheetCreated(api: Api, source: SpreadsheetCreatedSource) {
  void sendTelemetryReport({
    api,
    measurementGroup: TelemetryMeasurementGroups.docsSheetsEditor,
    event: TelemetryDocsSheetsEditorEvents.spreadsheet_created,
    dimensions: { source },
    delay: false,
    // The public link's copy window leaves the page right after, before the batch would go out
    flushImmediately: true,
  })
}

/** A format that isn't a spreadsheet's sends nothing */
export function reportSpreadsheetDownloaded(api: Api, format: DataTypesThatDocumentCanBeExportedAs) {
  if (!SPREADSHEET_DOWNLOAD_FORMATS.includes(format)) {
    return
  }
  void sendTelemetryReport({
    api,
    measurementGroup: TelemetryMeasurementGroups.docsSheetsEditor,
    event: TelemetryDocsSheetsEditorEvents.file_downloaded,
    dimensions: { format },
    delay: false,
  })
}
