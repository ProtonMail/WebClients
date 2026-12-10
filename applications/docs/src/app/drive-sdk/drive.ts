import { type ProtonDriveClient, getDrive as getBootstrapDrive } from '@proton/drive/sdk'

let leanDrive: ProtonDriveClient | undefined

/**
 * The Drive SDK client the app uses, whichever bootstrap set it up: the lean bootstrap's (`setLeanDrive`), else the
 * bootstrap's, `@proton/drive`'s `getDrive()`, undefined until `useDrive().init` has run. The app reads it here, never
 * from `@proton/drive/sdk`.
 */
export function getDrive(): ProtonDriveClient {
  return leanDrive ?? getBootstrapDrive()
}

export function setLeanDrive(drive: ProtonDriveClient) {
  leanDrive = drive
}
