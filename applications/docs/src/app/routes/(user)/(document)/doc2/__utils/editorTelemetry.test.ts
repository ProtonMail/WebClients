import metrics from '@proton/metrics/metricsInstance'
import {
  TelemetryDocsEditorEvents,
  TelemetryDocsEvents,
  TelemetryMeasurementGroups,
} from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { createEditorTelemetry } from './editorTelemetry'

vi.mock('@proton/shared/lib/helpers/metrics')
vi.mock('@proton/metrics/metricsInstance', () => ({
  default: {
    docs_suggestions_created_total: { increment: vi.fn() },
    docs_suggestions_resolved_total: { increment: vi.fn() },
    docs_comments_total: { increment: vi.fn() },
  },
}))

const api = vi.fn() as unknown as Api

describe('createEditorTelemetry', () => {
  beforeEach(() => vi.mocked(sendTelemetryReport).mockClear())

  it("sends the editor's events to the Docs editor group, as /doc does", () => {
    createEditorTelemetry(api).editor(TelemetryDocsEditorEvents.page_break_inserted)

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsEditor,
      event: TelemetryDocsEditorEvents.page_break_inserted,
      delay: false,
    })
  })

  it("sends a suggestion's events to the suggestions group, as /doc does", () => {
    createEditorTelemetry(api).suggestions(TelemetryDocsEvents.suggestion_resolved)

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsSuggestions,
      event: TelemetryDocsEvents.suggestion_resolved,
      delay: false,
    })
  })
})

describe('createEditorTelemetry counters', () => {
  beforeEach(() => vi.mocked(metrics.docs_comments_total.increment).mockClear())

  it("counts a suggestion by its type as /doc does, with engine v1, and 'other' when the editor gave none", () => {
    const telemetry = createEditorTelemetry(api)

    telemetry.suggestionCreated('insert-table')
    telemetry.suggestionCreated(undefined)

    expect(vi.mocked(metrics.docs_suggestions_created_total.increment).mock.calls).toEqual([
      [{ type: 'insertion', engine: 'v1' }],
      [{ type: 'other', engine: 'v1' }],
    ])
  })

  it('counts suggestions resolved and comments with engine v1', () => {
    const telemetry = createEditorTelemetry(api)

    telemetry.suggestionResolved('rejected')
    telemetry.commentAdded('reply')

    expect(metrics.docs_suggestions_resolved_total.increment).toHaveBeenCalledExactlyOnceWith({
      type: 'rejected',
      engine: 'v1',
    })
    expect(metrics.docs_comments_total.increment).toHaveBeenCalledExactlyOnceWith({ type: 'reply', engine: 'v1' })
  })
})
