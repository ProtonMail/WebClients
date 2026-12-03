// Free of imports: the app's entry reads these before it loads either app, and doc2-boot.js repeats the page rule.

/**
 * Whether the path is a text document's page, `/doc` or `/new`, with or without `/u/<n>` and a trailing slash: the
 * pages that boot on doc2's boot screens, which name no product, whichever engine the load picks, as the engine isn't
 * known before the flags are.
 */
export function isDocumentPagePath(pathname: string) {
  return /^(\/u\/\d+)?\/(doc|new)\/?$/.test(pathname)
}

/** Whether the path is the spreadsheet's page, `/sheet`, which always runs the legacy engine */
export function isSheetPath(pathname: string) {
  return /^(\/u\/\d+)?\/sheet\/?$/.test(pathname)
}
