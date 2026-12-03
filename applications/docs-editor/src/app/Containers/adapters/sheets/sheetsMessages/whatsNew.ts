import { c } from 'ttag'
import type { SheetsMessages } from '@proton-docs/sheets-editor'

export function createWhatsNewMessages(): Pick<SheetsMessages, 'whatsNew'> {
  return {
    whatsNew: {
      eyebrow: c('sheets_2025:Spreadsheet whats new').t`New in Sheets`,
      gotIt: c('sheets_2025:Spreadsheet whats new').t`Got it`,
      close: c('sheets_2025:Spreadsheet whats new').t`Close`,
      quickStatsTitle: c('sheets_2025:Spreadsheet whats new').t`Quick stats for your selection`,
      quickStatsDescription: c('sheets_2025:Spreadsheet whats new')
        .t`Select cells to see their sum, average, and count at the bottom of the sheet.`,
    },
  }
}
