import { Button } from '@proton/atoms/Button/Button'
import { c } from 'ttag'

import { LoadingScreenView, type LoadingScreenViewProps } from './LoadingScreenView'

export { LOADING_SCREEN_TYPES, isLoadingScreenType } from './LoadingScreenView'

export type LoadingScreenProps = Omit<LoadingScreenViewProps, 'action'> & {
  /** Offered beside Can't connect, for a stop the session can retry */
  onRetry?: () => void
}

/**
 * doc2's Loading Screen: its view, with Try again after a stop the session can retry. An outdated app offers to
 * refresh the page, as the app's banner does, which the screen covers.
 */
export function LoadingScreen({ onRetry, ...props }: LoadingScreenProps) {
  let action = null
  if (props.status === 'cantConnect' && onRetry) {
    action = <Button className="mt-4" size="small" onClick={onRetry}>{c('Action').t`Try again`}</Button>
  } else if (props.status === 'appOutdated') {
    action = (
      <Button className="mt-4" size="small" onClick={() => window.location.reload()}>{c('Action')
        .t`Refresh the page`}</Button>
    )
  }
  return <LoadingScreenView {...props} action={action} />
}
