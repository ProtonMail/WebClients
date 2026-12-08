/**
 * The error doc2 reports for one the editor shows the user (`reportUserInterfaceError`). The editor's message is the
 * user's translated text, which would make each locale its own Sentry issue, and may quote the document: this one has
 * a fixed English message instead, and the editor's stack, which says where the editor raised it.
 */
export function toEditorUserInterfaceError(error: Error | undefined): Error {
  const reported = new Error('The editor reported an error to the user')
  reported.name = 'EditorUserInterfaceError'
  reported.stack = `${reported.name}: ${reported.message}${framesOf(error)}`
  return reported
}

/**
 * The editor error's stack frames, after a line break, without its message. Chrome starts a stack with the error's
 * name and message, which is taken out; Firefox and Safari list frames only. A stack that starts with any other
 * message is dropped.
 */
function framesOf(error: Error | undefined): string {
  if (!error?.stack) {
    return ''
  }
  const { name, message, stack } = error
  const messageLine = message ? `${name}: ${message}` : name
  if (stack.startsWith(messageLine)) {
    return stack.slice(messageLine.length)
  }
  return stack.startsWith(`${name}:`) ? '' : `\n${stack}`
}
