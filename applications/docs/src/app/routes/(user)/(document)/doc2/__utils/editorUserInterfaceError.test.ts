import { toEditorUserInterfaceError } from './editorUserInterfaceError'

const HEADER = 'EditorUserInterfaceError: The editor reported an error to the user'

function editorError(message: string, stack: string | undefined): Error {
  const error = new Error(message)
  error.stack = stack
  return error
}

describe('toEditorUserInterfaceError', () => {
  test("has a fixed English message, whatever the editor's", () => {
    const french = toEditorUserInterfaceError(new Error('Une erreur est survenue'))
    const german = toEditorUserInterfaceError(new Error('Ein Fehler ist aufgetreten'))

    expect([french.name, french.message]).toEqual([
      'EditorUserInterfaceError',
      'The editor reported an error to the user',
    ])
    expect([german.name, german.message]).toEqual([french.name, french.message])
  })

  test("keeps a Chrome stack's frames, without the editor's message", () => {
    const error = editorError(
      'Une erreur est survenue',
      'Error: Une erreur est survenue\n    at onEditorError (https://docs-editor.proton.me/assets/app.js:1:2)',
    )

    expect(toEditorUserInterfaceError(error).stack).toBe(
      `${HEADER}\n    at onEditorError (https://docs-editor.proton.me/assets/app.js:1:2)`,
    )
  })

  test("keeps a Firefox or Safari stack's frames, which hold no message", () => {
    const error = editorError(
      'Une erreur est survenue',
      'onEditorError@https://docs-editor.proton.me/assets/app.js:1:2',
    )

    expect(toEditorUserInterfaceError(error).stack).toBe(
      `${HEADER}\nonEditorError@https://docs-editor.proton.me/assets/app.js:1:2`,
    )
  })

  test("keeps a Chrome stack's frames that hold a short message", () => {
    const error = editorError('Save', 'Error: Save\n    at onSave (https://docs-editor.proton.me/assets/app.js:1:2)')

    expect(toEditorUserInterfaceError(error).stack).toBe(
      `${HEADER}\n    at onSave (https://docs-editor.proton.me/assets/app.js:1:2)`,
    )
  })

  test('drops a stack that starts with another message', () => {
    const error = editorError('Some text', 'Error: Other text\n    at f (app.js:1:2)')

    expect(toEditorUserInterfaceError(error).stack).toBe(HEADER)
  })

  test('has no frames when the editor error has no stack, or the editor sent none', () => {
    expect(toEditorUserInterfaceError(editorError('Une erreur', undefined)).stack).toBe(HEADER)
    expect(toEditorUserInterfaceError(undefined).stack).toBe(HEADER)
  })
})
