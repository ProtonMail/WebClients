import { TelemetryDocsSheetsEditorEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry'
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportSpreadsheetCreated, reportSpreadsheetDownloaded } from './sheetsTelemetry'

vi.mock('@proton/shared/lib/helpers/metrics')

const api = vi.fn() as unknown as Api

beforeEach(() => vi.mocked(sendTelemetryReport).mockClear())

describe('reportSpreadsheetCreated', () => {
  it('reports spreadsheet.created with its source to the Sheets group, sent at once', () => {
    reportSpreadsheetCreated(api, 'import')

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsSheetsEditor,
      event: TelemetryDocsSheetsEditorEvents.spreadsheet_created,
      dimensions: { source: 'import' },
      delay: false,
      flushImmediately: true,
    })
  })
})

describe('reportSpreadsheetDownloaded', () => {
  it.each(['xlsx', 'ods', 'csv', 'tsv'] as const)('reports file.downloaded as %s', (format) => {
    reportSpreadsheetDownloaded(api, format)

    expect(sendTelemetryReport).toHaveBeenCalledExactlyOnceWith({
      api,
      measurementGroup: TelemetryMeasurementGroups.docsSheetsEditor,
      event: TelemetryDocsSheetsEditorEvents.file_downloaded,
      dimensions: { format },
      delay: false,
    })
  })

  it.each(['docx', 'odt', 'html', 'txt', 'md', 'yjs'] as const)('sends nothing for %s', (format) => {
    reportSpreadsheetDownloaded(api, format)

    expect(sendTelemetryReport).not.toHaveBeenCalled()
  })
})
