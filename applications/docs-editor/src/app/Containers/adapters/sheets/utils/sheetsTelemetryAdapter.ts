import { TelemetryDocsSheetsEditorEvents } from '@proton/shared/lib/api/telemetry'

import type { SheetsEditorTelemetryReport } from '@proton-docs/sheets-editor'

/** The Sheets editor's usage events, as the `drive.docs.sheets_editor` measurement group names them */
const hostSheetsTelemetryEvents = {
  'spreadsheet.opened': TelemetryDocsSheetsEditorEvents.spreadsheet_opened,
  'spreadsheet.edited': TelemetryDocsSheetsEditorEvents.spreadsheet_edited,
  'feature.used': TelemetryDocsSheetsEditorEvents.feature_used,
  'file.imported': TelemetryDocsSheetsEditorEvents.file_imported,
} satisfies Record<SheetsEditorTelemetryReport['event'], TelemetryDocsSheetsEditorEvents>

/**
 * Every value a dimension may take, or `never` (so nothing can be listed, and the typecheck fails) for a
 * dimension that is optional or isn't a union of string literals, which the host couldn't list.
 */
type AllowedValues<Dimensions, Dimension extends keyof Dimensions> =
  {} extends Pick<Dimensions, Dimension>
    ? never
    : [Dimensions[Dimension]] extends [string]
      ? string extends Dimensions[Dimension]
        ? never
        : Record<Dimensions[Dimension], true>
      : never

/**
 * Each event's dimensions, and every value each one may take. A Record for each, so that a
 * sheets-editor version that adds, removes or changes a dimension or a value fails the typecheck
 * until it's listed here.
 */
type SheetsTelemetryAllowlist = {
  [Report in SheetsEditorTelemetryReport as Report['event']]: {
    [Dimension in keyof Report['dimensions']]-?: AllowedValues<Report['dimensions'], Dimension>
  }
}

const allowedSheetsTelemetryDimensions: SheetsTelemetryAllowlist = {
  'spreadsheet.opened': {
    access: { edit: true, view: true },
    device: { desktop: true, phone: true },
    sheets: { '1': true, '2-5': true, '6+': true },
    cells: { under_1k: true, '1k_10k': true, '10k_100k': true, '100k_plus': true },
  },
  'spreadsheet.edited': {},
  'feature.used': {
    feature: {
      formula: true,
      sort: true,
      filter: true,
      fill: true,
      chart: true,
      image: true,
      link: true,
      note: true,
      conditional_format: true,
      data_validation: true,
      number_format: true,
      freeze: true,
      merge: true,
      named_range: true,
      sheet_added: true,
      find_replace: true,
      paste_external: true,
      version_history: true,
      print: true,
      collaboration: true,
      table: true,
      quick_stats: true,
    },
  },
  'file.imported': {
    format: { xlsx: true, ods: true, csv: true, tsv: true },
    source: { drive: true, file_menu: true },
  },
}

/**
 * A usage event of the Sheets editor, as the host sends it on to telemetry: only the dimensions listed
 * for its event, so content (a sheet name, a formula) never reaches telemetry. Nothing for an event
 * that isn't listed or has a dimension that is missing or takes a value that isn't listed.
 */
export function toHostSheetsTelemetry(report: SheetsEditorTelemetryReport):
  | {
      event: TelemetryDocsSheetsEditorEvents
      dimensions: Record<string, string>
    }
  | undefined {
  if (!Object.hasOwn(hostSheetsTelemetryEvents, report.event)) {
    return undefined
  }
  const sentDimensions: Record<string, unknown> = report.dimensions ?? {}
  const dimensions: Record<string, string> = {}
  for (const [dimension, allowedValues] of Object.entries<Record<string, true>>(
    allowedSheetsTelemetryDimensions[report.event],
  )) {
    const value = sentDimensions[dimension]
    if (typeof value !== 'string' || !Object.hasOwn(allowedValues, value)) {
      return undefined
    }
    dimensions[dimension] = value
  }
  return { event: hostSheetsTelemetryEvents[report.event], dimensions }
}
