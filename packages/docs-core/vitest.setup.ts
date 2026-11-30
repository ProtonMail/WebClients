import '@proton/unleash/testing/mockUnleash'

// Do not start crypto worker pool, let the single tests setup/mock the CryptoProxy as needed
vi.mock('@proton/shared/lib/helpers/setupCryptoWorker', () => ({
  __esModule: true,
  loadCryptoWorker: vi.fn(),
}))

vi.mock('@proton/raw-images/createWorker', () => ({
  __esModule: true,
}))

// Some components use the metrics API. If we don't mock it, tests might fail in a seemingly random manner.
vi.mock('@proton/metrics/metricsInstance')
