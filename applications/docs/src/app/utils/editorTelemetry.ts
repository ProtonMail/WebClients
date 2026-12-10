import type { DocumentType } from '@proton/docs-shared/BasicTypes'
import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentCreated } from './docsTelemetry'
import { reportSpreadsheetCreated } from './sheetsTelemetry'

/** How the new document or spreadsheet came to be: empty, a file from Drive opened in the editor, or a copy */
export type CreatedSource = 'blank' | 'import' | 'copy'

/** Reports a new spreadsheet as Sheets' `spreadsheet.created`, and a new text document as Docs' `document.created` */
export function reportCreated(api: Api, documentType: DocumentType, source: CreatedSource) {
  if (documentType === 'sheet') {
    reportSpreadsheetCreated(api, source)
  } else {
    reportDocumentCreated(api, source)
  }
}
