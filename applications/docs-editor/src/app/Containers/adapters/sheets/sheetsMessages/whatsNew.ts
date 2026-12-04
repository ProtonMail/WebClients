import { c } from 'ttag'
import type { SheetsMessages } from '@proton-docs/sheets-editor'

export function createWhatsNewMessages(): Pick<SheetsMessages, 'whatsNew'> {
  return {
    whatsNew: {
      eyebrow: c('sheets_2025:Spreadsheet whats new').t`New in Sheets`,
      gotIt: c('sheets_2025:Spreadsheet whats new').t`Got it`,
      next: c('sheets_2025:Spreadsheet whats new').t`Next`,
      back: c('sheets_2025:Spreadsheet whats new').t`Back`,
      close: c('sheets_2025:Spreadsheet whats new').t`Close`,
      // translator: the page of the "New in Sheets" carousel on screen and how many it has, as in "2 of 3"
      position: (page: number, pages: number) => c('sheets_2025:Spreadsheet whats new').t`${page} of ${pages}`,
      quickStatsTitle: c('sheets_2025:Spreadsheet whats new').t`Quick stats for your selection`,
      quickStatsDescription: c('sheets_2025:Spreadsheet whats new')
        .t`Select cells to see their sum, average, and count at the bottom of the sheet.`,
      tablesTitle: c('sheets_2025:Spreadsheet whats new').t`Turn your data into a table`,
      tablesDescription: c('sheets_2025:Spreadsheet whats new')
        .t`Add headers, filters, and banded rows. Right-click cells › Convert to table.`,
      darkModeTitle: c('sheets_2025:Spreadsheet whats new').t`Sheets now has dark mode`,
      darkModeDescription: c('sheets_2025:Spreadsheet whats new')
        .t`Easier on your eyes at night. Turn it on in the File menu, under Theme.`,
    },
  }
}
