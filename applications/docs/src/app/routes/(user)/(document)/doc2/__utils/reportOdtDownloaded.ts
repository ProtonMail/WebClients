import type { DataTypesThatDocumentCanBeExportedAs } from '@proton/docs-shared/ExportableDataType'
import { type TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

/** Reports a download in .odt; other formats send nothing. Mirrors `packages/docs-core/lib/Services/Metrics/MetricService.ts`, its `reportEditorTelemetry` */
export function reportOdtDownloaded(
  api: Api,
  format: DataTypesThatDocumentCanBeExportedAs,
  event: TelemetryDocsEditorEvents.odt_downloaded | TelemetryDocsEditorEvents.odt_version_downloaded,
) {
  if (format !== 'odt') {
    return
  }
  void sendTelemetryReport({ api, measurementGroup: TelemetryMeasurementGroups.docsEditor, event, delay: false })
}
