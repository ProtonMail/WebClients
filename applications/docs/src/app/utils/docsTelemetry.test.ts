import { TelemetryDocsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentCreated, reportDocumentDownloaded } from './docsTelemetry'

vi.mock('@proton/shared/lib/helpers/metrics')

const api = vi.fn() as unknown as Api

beforeEach(() => vi.mocked(sendTelemetryReport).mockClear())

describe('reportDocumentCreated', () => {
  it.each(['blank', 'import', 'copy'] as const)(
    'reports document.created from %s to the editor group, sent at once',
    (source) => {
      reportDocumentCreated(api, source)

      expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
        api,
        measurementGroup: TelemetryMeasurementGroups.docsEditor,
        event: TelemetryDocsEditorEvents.document_created,
        dimensions: { source },
        delay: false,
        flushImmediately: true,
      })
    },
  )
})

describe('reportDocumentDownloaded', () => {
  it.each(['docx', 'odt', 'pdf', 'md', 'html', 'txt'] as const)('reports file.downloaded as %s', (format) => {
    reportDocumentDownloaded(api, format)

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsEditor,
      event: TelemetryDocsEditorEvents.file_downloaded,
      dimensions: { format },
      delay: false,
    })
  })

  it('sends nothing for the yjs state, which is no download', () => {
    reportDocumentDownloaded(api, 'yjs')

    expect(sendTelemetryReport).not.toHaveBeenCalled()
  })
})
