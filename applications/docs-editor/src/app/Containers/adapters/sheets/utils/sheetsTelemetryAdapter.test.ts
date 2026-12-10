import { TelemetryDocsSheetsEditorEvents } from '@proton/shared/lib/api/telemetry'

import type { SheetsEditorTelemetryReport } from '@proton-docs/sheets-editor'

import { toHostSheetsTelemetry } from './sheetsTelemetryAdapter'

const cases: { report: SheetsEditorTelemetryReport; event: TelemetryDocsSheetsEditorEvents }[] = [
  {
    report: {
      event: 'spreadsheet.opened',
      dimensions: { access: 'edit', device: 'desktop', sheets: '2-5', cells: '1k_10k' },
    },
    event: TelemetryDocsSheetsEditorEvents.spreadsheet_opened,
  },
  {
    report: { event: 'spreadsheet.edited', dimensions: {} },
    event: TelemetryDocsSheetsEditorEvents.spreadsheet_edited,
  },
  {
    report: { event: 'feature.used', dimensions: { feature: 'quick_stats' } },
    event: TelemetryDocsSheetsEditorEvents.feature_used,
  },
  {
    report: { event: 'file.imported', dimensions: { format: 'xlsx', source: 'drive' } },
    event: TelemetryDocsSheetsEditorEvents.file_imported,
  },
]

/** What a later sheets-editor version could send, which this one's types don't allow */
function untypedReport(report: { event: string; dimensions: Record<string, unknown> }) {
  return report as SheetsEditorTelemetryReport
}

describe('toHostSheetsTelemetry', () => {
  it.each(cases)('sends $report.event with its dimensions', ({ report, event }) => {
    expect(toHostSheetsTelemetry(report)).toEqual({ event, dimensions: report.dimensions })
  })

  it('leaves out a dimension the event does not list', () => {
    const report = untypedReport({
      event: 'spreadsheet.opened',
      dimensions: { access: 'view', device: 'phone', sheets: '1', cells: 'under_1k', sheetName: 'Salaries 2026' },
    })

    expect(toHostSheetsTelemetry(report)).toEqual({
      event: TelemetryDocsSheetsEditorEvents.spreadsheet_opened,
      dimensions: { access: 'view', device: 'phone', sheets: '1', cells: 'under_1k' },
    })
  })

  it('leaves out every dimension of an event that lists none', () => {
    const report = untypedReport({ event: 'spreadsheet.edited', dimensions: { formula: '=SUM(A1:A3)' } })

    expect(toHostSheetsTelemetry(report)).toEqual({
      event: TelemetryDocsSheetsEditorEvents.spreadsheet_edited,
      dimensions: {},
    })
  })

  it.each([
    { case: 'a feature that is not listed', dimensions: { feature: 'Salaries 2026' } },
    { case: 'a feature that is not a string', dimensions: { feature: 1 } },
    { case: 'a feature named like an object property', dimensions: { feature: 'toString' } },
    { case: 'the feature __proto__', dimensions: { feature: '__proto__' } },
    { case: 'no feature', dimensions: {} },
  ])('sends nothing for feature.used with $case', ({ dimensions }) => {
    expect(toHostSheetsTelemetry(untypedReport({ event: 'feature.used', dimensions }))).toBeUndefined()
  })

  it('sends nothing for a spreadsheet.opened missing one of its dimensions', () => {
    const report = untypedReport({
      event: 'spreadsheet.opened',
      dimensions: { access: 'edit', device: 'desktop', sheets: '1' },
    })

    expect(toHostSheetsTelemetry(report)).toBeUndefined()
  })

  it('sends nothing for a feature.used without dimensions', () => {
    const report = { event: 'feature.used' } as unknown as SheetsEditorTelemetryReport

    expect(toHostSheetsTelemetry(report)).toBeUndefined()
  })

  it('sends nothing for a file.imported in a format that is not listed', () => {
    const report = untypedReport({ event: 'file.imported', dimensions: { format: 'numbers', source: 'drive' } })

    expect(toHostSheetsTelemetry(report)).toBeUndefined()
  })

  it.each(['spreadsheet.created', 'file.downloaded', 'constructor', 'cell.typed'])(
    'sends nothing for %s, which the editor does not send',
    (event) => {
      expect(toHostSheetsTelemetry(untypedReport({ event, dimensions: {} }))).toBeUndefined()
    },
  )
})
