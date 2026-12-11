import {
  TelemetryDocsEditorEvents,
  TelemetryDocsEvents,
  TelemetryMeasurementGroups,
} from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { createEditorTelemetry } from './editorTelemetry'

vi.mock('@proton/shared/lib/helpers/metrics')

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
