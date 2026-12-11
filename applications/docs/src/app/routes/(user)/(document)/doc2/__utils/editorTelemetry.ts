import {
  type TelemetryDocsEditorEvents,
  type TelemetryDocsEvents,
  TelemetryMeasurementGroups,
} from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

/** The telemetry events the editor and its suggestions report, to the same groups as /doc's */
export type EditorTelemetry = {
  /** What the editor reports through the bridge: the table of contents, subscript and superscript, page breaks, ODT imports */
  editor: (event: TelemetryDocsEditorEvents) => void
  /** A suggestion created, commented on, or accepted or rejected */
  suggestions: (event: TelemetryDocsEvents) => void
}

/**
 * Mirrors `packages/docs-core/lib/Services/Metrics/MetricService.ts`, its `reportEditorTelemetry` and
 * `reportSuggestionsTelemetry`, which doc2 must not import
 */
export function createEditorTelemetry(api: Api): EditorTelemetry {
  return {
    editor: (event) => {
      void sendTelemetryReport({ api, measurementGroup: TelemetryMeasurementGroups.docsEditor, event, delay: false })
    },
    suggestions: (event) => {
      void sendTelemetryReport({
        api,
        measurementGroup: TelemetryMeasurementGroups.docsSuggestions,
        event,
        delay: false,
      })
    },
  }
}
