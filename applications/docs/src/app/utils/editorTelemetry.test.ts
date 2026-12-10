import type { Api } from '@proton/shared/lib/interfaces/Api'

import { reportDocumentCreated } from './docsTelemetry'
import { reportCreated } from './editorTelemetry'
import { reportSpreadsheetCreated } from './sheetsTelemetry'

vi.mock('./docsTelemetry')
vi.mock('./sheetsTelemetry')

const api = vi.fn() as unknown as Api

beforeEach(() => vi.clearAllMocks())

describe('reportCreated', () => {
  it('reports a new spreadsheet as spreadsheet.created', () => {
    reportCreated(api, 'sheet', 'import')

    expect(reportSpreadsheetCreated).toHaveBeenCalledExactlyOnceWith(api, 'import')
  })

  it('reports a new text document as document.created', () => {
    reportCreated(api, 'doc', 'copy')

    expect(reportDocumentCreated).toHaveBeenCalledExactlyOnceWith(api, 'copy')
  })
})
