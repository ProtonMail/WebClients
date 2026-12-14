// What the shell's entry imports from doc2, on every page (the homepage and legacy /doc included), must not load the
// realtime SDK, or the SDK lands in the entry chunk (R-788). Only doc2's pages, loaded with `lazy`, may.
vi.mock('@proton-docs/realtime-sdk', () => {
  throw new Error('The shell loaded @proton-docs/realtime-sdk before the document page')
})

test('the engine fallback boundary, the boot screens and the public app load without the realtime SDK', async () => {
  await expect(import('./EngineFallbackBoundary')).resolves.toHaveProperty('EngineFallbackBoundary')
  await expect(import('./BootScreen')).resolves.toHaveProperty('PrivateBootScreen')
  await expect(import('../publicApp')).resolves.toHaveProperty('default')
  // The public app's imports take seconds to transform on a cold run
}, 60_000)
