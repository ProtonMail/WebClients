import metrics from '@proton/metrics/metricsInstance'
import { getBrowserForMetrics } from './getBrowserForMetrics'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'
import type {
  TelemetryDocsEditorEvents,
  TelemetryDocsEvents,
  TelemetryDocsHomepageEvents,
  TelemetryDocsSheetsEditorEvents,
} from '@proton/shared/lib/api/telemetry'
import { TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import type { SuggestionSummaryType } from '@proton/docs-shared/SuggestionType'
import { ConnectionCloseMetrics } from '../../Realtime/ConnectionCloseMetrics'
import type { ConnectionCloseReason } from '@proton/docs-proto/ConnectionCloseReason/ConnectionCloseReason'

const HEARTBEAT_INTERVAL = 60_000

/** How long the first heartbeat waits for the load to pick its engine: pages that pick none (homepage, spreadsheet) */
const FIRST_HEARTBEAT_ENGINE_WAIT = 10_000

type MetricSuggestionType = 'insertion' | 'replacement' | 'deletion' | 'formatting' | 'style' | 'other'

const SuggestionTypeToMetricSuggestionType: Record<SuggestionSummaryType, MetricSuggestionType> = {
  insert: 'insertion',
  delete: 'deletion',
  'property-change': 'style',
  split: 'insertion',
  join: 'deletion',
  'link-change': 'other',
  'style-change': 'style',
  replace: 'replacement',
  'add-link': 'other',
  'delete-link': 'other',
  'image-change': 'other',
  'insert-image': 'insertion',
  'delete-image': 'deletion',
  'indent-change': 'formatting',
  'insert-table': 'insertion',
  'delete-table': 'deletion',
  'insert-table-row': 'insertion',
  'duplicate-table-row': 'insertion',
  'delete-table-row': 'deletion',
  'insert-table-column': 'insertion',
  'delete-table-column': 'deletion',
  'duplicate-table-column': 'insertion',
  'block-type-change': 'other',
  'insert-divider': 'insertion',
  'delete-divider': 'deletion',
  'clear-formatting': 'style',
  'align-change': 'formatting',
}

type SuggestionResolution = 'accepted' | 'rejected'

type DocType = Parameters<(typeof metrics.docs_open_documents_heartbeat_total)['increment']>[0]['docType']

/** The engine a page load opens text documents on, from the app that picks it (`applications/docs` `utils/engine.ts`) */
export type EngineForMetrics = {
  /** `v0` (legacy, docs-core) or `v1` (doc2) once the load has picked, else undefined */
  getPicked: () => 'v0' | 'v1' | undefined
  /** Calls `listener` once the load picks; returns the unsubscribe */
  subscribe: (listener: () => void) => () => void
}

export class MetricService {
  private heartbeatInterval: NodeJS.Timeout | null = null
  private firstHeartbeatTimeout: NodeJS.Timeout | null = null
  private unsubscribeFromLoadEngine: (() => void) | null = null

  constructor(
    private readonly api: Api,
    private docType: DocType,
    /** Without it (the public app, which only v0's public links reach), every heartbeat is v0's */
    private engineForMetrics?: EngineForMetrics,
  ) {}

  /**
   * The signed-in app's Application starts before the load picks its engine, so the first heartbeat waits until it
   * has, or `FIRST_HEARTBEAT_ENGINE_WAIT` on pages that pick none, so that a v1 load's first heartbeat is v1's.
   */
  initialize(): void {
    if (!this.engineForMetrics || this.engineForMetrics.getPicked()) {
      this.heartbeat()
    } else {
      const sendFirst = () => {
        this.stopWaitingForLoadEngine()
        this.heartbeat()
      }
      this.unsubscribeFromLoadEngine = this.engineForMetrics.subscribe(sendFirst)
      this.firstHeartbeatTimeout = setTimeout(sendFirst, FIRST_HEARTBEAT_ENGINE_WAIT)
    }

    this.heartbeatInterval = setInterval(() => {
      this.heartbeat()
    }, HEARTBEAT_INTERVAL)
  }

  private stopWaitingForLoadEngine(): void {
    this.unsubscribeFromLoadEngine?.()
    this.unsubscribeFromLoadEngine = null
    if (this.firstHeartbeatTimeout) {
      clearTimeout(this.firstHeartbeatTimeout)
      this.firstHeartbeatTimeout = null
    }
  }

  /**
   * The signed-in app's Application runs on every load, v1's too (doc2's private page has no heartbeat of its own), so
   * the heartbeat is labelled with the engine the load picked, `v0` until it has (the homepage, a spreadsheet).
   * docs-core's other metrics are sent by v0's code only, always `engine: v0`.
   */
  heartbeat(): void {
    metrics.docs_open_documents_heartbeat_total.increment({
      browser: getBrowserForMetrics(),
      docType: this.docType,
      engine: this.engineForMetrics?.getPicked() ?? 'v0',
    })
  }

  destroy(): void {
    this.stopWaitingForLoadEngine()
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval)
    }
  }

  reportSuggestionsTelemetry(event: TelemetryDocsEvents): void {
    void sendTelemetryReport({
      api: this.api,
      measurementGroup: TelemetryMeasurementGroups.docsSuggestions,
      event: event,
      delay: false,
    })
  }

  reportFullyBlockingErrorModal(): void {
    metrics.docs_alert_modal_total.increment({})
  }

  reportSuggestionCreated(type?: SuggestionSummaryType): void {
    const metricType = type ? SuggestionTypeToMetricSuggestionType[type] : 'other'
    metrics.docs_suggestions_created_total.increment({ type: metricType })
  }

  reportSuggestionResolved(resolution: SuggestionResolution): void {
    metrics.docs_suggestions_resolved_total.increment({ type: resolution })
  }

  reportRealtimeDisconnect(reason: ConnectionCloseReason): void {
    let type = ConnectionCloseMetrics[reason.props.code]
    if (!type) {
      /** There is no 'other' option, so we use 'timeout' as a catch-all */
      type = 'timeout'
    }

    metrics.docs_realtime_disconnect_error_total.increment({ type })
  }

  reportHomepageTelemetry(event: TelemetryDocsHomepageEvents) {
    void sendTelemetryReport({
      api: this.api,
      measurementGroup: TelemetryMeasurementGroups.docsHomepage,
      event: event,
      delay: false,
    })
  }

  reportEditorTelemetry(event: TelemetryDocsEditorEvents): void {
    void sendTelemetryReport({
      api: this.api,
      measurementGroup: TelemetryMeasurementGroups.docsEditor,
      event,
      delay: false,
    })
  }

  /** The Sheets editor's own usage events, which carry their dimensions (`spreadsheet.opened`, `feature.used`…) */
  reportSheetsEditorTelemetry(event: TelemetryDocsSheetsEditorEvents, dimensions: Record<string, string>): void {
    void sendTelemetryReport({
      api: this.api,
      measurementGroup: TelemetryMeasurementGroups.docsSheetsEditor,
      event,
      dimensions,
      delay: false,
    })
  }
}
