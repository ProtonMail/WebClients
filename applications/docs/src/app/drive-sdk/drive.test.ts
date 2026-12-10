import type { ProtonDriveClient } from '@proton/drive/sdk'
import { getDrive as getBootstrapDrive } from '@proton/drive/sdk'

import { getDrive, setLeanDrive } from './drive'

vi.mock('@proton/drive/sdk', () => ({ getDrive: vi.fn() }))

const bootstrapDrive = { name: 'bootstrap' } as unknown as ProtonDriveClient
const leanDrive = { name: 'lean' } as unknown as ProtonDriveClient

describe('getDrive', () => {
  beforeEach(() => {
    vi.mocked(getBootstrapDrive).mockReturnValue(bootstrapDrive)
  })

  // In this order: the lean client stays set for the module's lifetime, as on the page
  test("returns @proton/drive's client until the lean bootstrap sets its own, as on the normal bootstrap", () => {
    expect(getDrive()).toBe(bootstrapDrive)
  })

  test("returns the lean bootstrap's client once it's set", () => {
    setLeanDrive(leanDrive)

    expect(getDrive()).toBe(leanDrive)
  })
})
