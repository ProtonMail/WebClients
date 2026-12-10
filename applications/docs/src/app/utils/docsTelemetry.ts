import type { DataTypesThatDocumentCanBeExportedAs } from '@proton/docs-shared/ExportableDataType'
import { TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

/** Metabase's `source` of `document.created`: a new empty document, a file from Drive opened in Docs, or a copy */
type DocumentCreatedSource = 'blank' | 'import' | 'copy'

/** A text document's download formats: what the editor exports, and PDF, which the Download menu prints */
type DocumentDownloadFormat = DataTypesThatDocumentCanBeExportedAs | 'pdf'

const DOCUMENT_DOWNLOAD_FORMATS: readonly DocumentDownloadFormat[] = ['docx', 'odt', 'md', 'html', 'txt', 'pdf']

export function reportDocumentCreated(api: Api, source: DocumentCreatedSource) {
  void sendTelemetryReport({
    api,
    measurementGroup: TelemetryMeasurementGroups.docsEditor,
    event: TelemetryDocsEditorEvents.document_created,
    dimensions: { source },
    delay: false,
    // The public link's copy window leaves the page right after, before the batch would go out
    flushImmediately: true,
  })
}

/** A format that isn't a text document's sends nothing */
export function reportDocumentDownloaded(api: Api, format: DocumentDownloadFormat) {
  if (!DOCUMENT_DOWNLOAD_FORMATS.includes(format)) {
    return
  }
  void sendTelemetryReport({
    api,
    measurementGroup: TelemetryMeasurementGroups.docsEditor,
    event: TelemetryDocsEditorEvents.file_downloaded,
    dimensions: { format },
    delay: false,
  })
}
