import { Component, type ReactNode } from 'react'

import config from '~/config'
import { type FallbackVisibility, isRenderErrorACrash } from '~/utils/engineFallback'
import { fallBackToV0, getFallbackPhase } from '../__utils/useEngineFallback'
import { BootScreen } from './BootScreen'

type Props = { visibility: FallbackVisibility; children: ReactNode }
type State = { error?: unknown; decision: 'pending' | 'reloading' | 'rethrow' }

/**
 * Catches an error rendering doc2's page, a v1 crash (`doc2-engine-fallback.md` F1), and falls back to v0: the boot
 * screen shows while the page reloads. The page is gone, its session with it, so no edit is left to wait for. When the
 * error isn't v1's (a chunk that failed to load, or the browser offline: `isRenderErrorACrash`), or the load may not
 * fall back (`fallBackToV0`), it throws the error on, to the app's own boundary, as before.
 */
export class EngineFallbackBoundary extends Component<Props, State> {
  state: State = { decision: 'pending' }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error, decision: 'pending' }
  }

  componentDidCatch(error: unknown) {
    if (!isRenderErrorACrash(error)) {
      this.setState({ decision: 'rethrow' })
      return
    }
    const outcome = fallBackToV0(
      { cause: 'renderError', phase: getFallbackPhase(), visibility: this.props.visibility },
      { appVersion: config.APP_VERSION },
    )
    this.setState({ decision: outcome === 'reloading' ? 'reloading' : 'rethrow' })
  }

  render() {
    const { error, decision } = this.state
    if (error === undefined) {
      return this.props.children
    }
    if (decision === 'rethrow') {
      throw error
    }
    // Until componentDidCatch decides, and while the page reloads
    return <BootScreen />
  }
}
