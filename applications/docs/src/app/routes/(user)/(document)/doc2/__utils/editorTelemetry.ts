import { type SuggestionSummaryType, getSuggestionTypeForMetrics } from '@proton/docs-shared/SuggestionType'
import metrics from '@proton/metrics/metricsInstance'
import {
  type TelemetryDocsEditorEvents,
  type TelemetryDocsEvents,
  TelemetryMeasurementGroups,
} from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

/** The telemetry events and counters the editor, its comments and its suggestions report, as /doc's do */
export type EditorTelemetry = {
  /** What the editor reports through the bridge: the table of contents, subscript and superscript, page breaks, ODT imports */
  editor: (event: TelemetryDocsEditorEvents) => void
  /** A suggestion created, commented on, or accepted or rejected */
  suggestions: (event: TelemetryDocsEvents) => void
  /** A suggestion created, counted by its type (`docs_suggestions_created_total`) */
  suggestionCreated: (type: SuggestionSummaryType | undefined) => void
  /** A suggestion accepted or rejected (`docs_suggestions_resolved_total`) */
  suggestionResolved: (resolution: 'accepted' | 'rejected') => void
  /** A new thread, a comment's or a suggestion's (`comment`), or a reply on one, a suggestion's summary too (`reply`) */
  commentAdded: (type: 'comment' | 'reply') => void
}

/**
 * Mirrors `packages/docs-core/lib/Services/Metrics/MetricService.ts`, its `reportEditorTelemetry`,
 * `reportSuggestionsTelemetry`, `reportSuggestionCreated` and `reportSuggestionResolved`, which doc2 must not import.
 * The counters say `engine: v1`, where /doc's say `v0`.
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
    suggestionCreated: (type) => {
      metrics.docs_suggestions_created_total.increment({ type: getSuggestionTypeForMetrics(type), engine: 'v1' })
    },
    suggestionResolved: (resolution) => {
      metrics.docs_suggestions_resolved_total.increment({ type: resolution, engine: 'v1' })
    },
    commentAdded: (type) => {
      metrics.docs_comments_total.increment({ type, engine: 'v1' })
    },
  }
}
