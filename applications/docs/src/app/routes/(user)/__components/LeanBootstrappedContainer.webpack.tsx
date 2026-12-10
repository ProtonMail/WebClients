/**
 * What webpack builds in place of `LeanBootstrappedContainer` (`webpack.config.ts`): the lean bootstrap runs only on the
 * Vite dev server, so webpack never compiles the account packages, which ship TypeScript.
 */
export function LeanBootstrappedContainer() {
  return <p>The lean bootstrap runs only on the Vite dev server: see applications/docs/README.md, Lean bootstrap.</p>
}
