import LoaderPage from '@proton/components/containers/app/LoaderPage'

import { peekAcceptedInviteType } from '../__utils/invitations'
import { LoadingScreen, isLoadingScreenType } from './LoadingScreen'

/**
 * doc2's screen until the product of the document is known, from the app's boot: the shared loader page, as account's
 * sign-in shows it, naming no product and saying nothing. Its status line stays, empty, at its height, so the P and the
 * screens after it don't move: a no-break space, as an empty text would name the app, and its animated dots unseen,
 * their "Loading" still read out. app.ejs's boot curtain is its static copy, painted before the app runs. Once the
 * product is known, the Loading Screen takes over.
 */
export function BootScreen() {
  return (
    <div className="h-full [&_.ellipsis-loader]:opacity-0" data-testid="boot-screen">
      <LoaderPage text={'\u00A0'} />
    </div>
  )
}

/**
 * The signed-in app's boot screen on a `/doc` or `/new` URL: after a public link accepted an invite to its document and
 * redirected here, the Loading Screen of the type the marker names, at "Opening document…", the open's first stage,
 * as app.ejs's boot screen for that type painted it; otherwise the boot screen.
 */
export function PrivateBootScreen({ search = window.location.search }: { search?: string }) {
  const documentType = peekAcceptedInviteType(search)
  return isLoadingScreenType(documentType) ? (
    <LoadingScreen status="opening" documentType={documentType} />
  ) : (
    <BootScreen />
  )
}
