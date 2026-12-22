/**
 * Titles `page` as `title` until `run` settles, then puts its title back, unless something else retitled it meanwhile
 * (a rename, say). Printing uses it: Chrome names the PDF after the tab's title.
 */
export async function withPageTitle<T>(page: { title: string }, title: string | undefined, run: () => Promise<T>) {
  if (!title) {
    return run()
  }
  const original = page.title
  page.title = title
  try {
    return await run()
  } finally {
    if (page.title === title) {
      page.title = original
    }
  }
}
