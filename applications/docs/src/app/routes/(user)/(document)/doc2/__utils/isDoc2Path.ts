/**
 * Whether the path is doc2's, as `/doc2`, `/doc2/` or `/u/1/doc2`. Free of imports, as the app's entry reads it
 * before it loads either app.
 */
export function isDoc2Path(pathname: string) {
  return /^(\/u\/\d+)?\/doc2\/?$/.test(pathname)
}

/**
 * Whether the path is one of doc2's pages, the document's (`/doc2`) or the new document's (`/new2`), with or without
 * `/u/<n>` and a trailing slash: the pages that boot on doc2's boot screens. Unlike isDoc2Path, which picks the public
 * app for a public link, which only `/doc2` opens.
 */
export function isDoc2PagePath(pathname: string) {
  return /^(\/u\/\d+)?\/(doc2|new2)\/?$/.test(pathname)
}
