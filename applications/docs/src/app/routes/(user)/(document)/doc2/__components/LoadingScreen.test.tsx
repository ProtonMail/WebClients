import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import type { LoadingScreenStatus } from '../__utils/loadingScreen'
import { stubAnimations } from '../__utils/stubAnimations'
import { LOADING_SCREEN_TYPES, LoadingScreen, isLoadingScreenType } from './LoadingScreen'

describe('LoadingScreen', () => {
  afterEach(() => vi.restoreAllMocks())

  test.each<[LoadingScreenStatus, string]>([
    ['initializing', 'Initializing…'],
    ['checkingInvitations', 'Checking invitations…'],
    ['acceptingInvitation', 'Accepting invitation…'],
    ['opening', 'Opening document…'],
    ['decrypting', 'Decrypting document…'],
    ['syncing', 'Syncing latest changes…'],
    ['preparingEditor', 'Preparing editor…'],
    ['creating', 'Creating new document…'],
    ['redirecting', 'Redirecting…'],
  ])('while %s, says "%s" in a live region, under an indeterminate progress bar', (status, text) => {
    render(<LoadingScreen documentType="doc" status={status} />)

    expect(screen.getByRole('status')).toHaveTextContent(text)
    expect(screen.getByRole('progressbar', { name: 'Loading' })).not.toHaveAttribute('aria-valuenow')
    expect(screen.getByText('Proton Docs')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  test.each([
    { documentType: 'doc' as const, product: 'Proton Docs', other: 'Proton Sheets' },
    { documentType: 'sheet' as const, product: 'Proton Sheets', other: 'Proton Docs' },
  ])("for a $documentType, shows $product's icon and name", ({ documentType, product, other }) => {
    render(<LoadingScreen documentType={documentType} status="opening" />)

    expect(screen.getByText(product)).toBeInTheDocument()
    expect(screen.queryByText(other)).not.toBeInTheDocument()
    expect(screen.getByTestId(`loading-screen-icon-${documentType}`)).toBeInTheDocument()
    expect(screen.getAllByTestId(/^loading-screen-icon-/)).toHaveLength(1)
  })

  test('lists every type it shows a product for, and reads no other as one', () => {
    expect(LOADING_SCREEN_TYPES).toEqual(['doc', 'sheet'])
    expect(LOADING_SCREEN_TYPES.every(isLoadingScreenType)).toBe(true)
    expect(['slides', 'toString', '', undefined, 1].some(isLoadingScreenType)).toBe(false)
  })

  test('keeps one live region as the status changes, so each change is announced', () => {
    const { rerender } = render(<LoadingScreen documentType="doc" status="opening" />)
    const status = screen.getByRole('status')

    rerender(<LoadingScreen documentType="doc" status="decrypting" />)

    expect(screen.getByRole('status')).toBe(status)
    expect(status).toHaveTextContent('Decrypting document…')
  })

  test("says it can't connect, with no bar, and offers Try again when given a retry", async () => {
    const onRetry = vi.fn()
    render(<LoadingScreen documentType="doc" status="cantConnect" onRetry={onRetry} />)

    expect(screen.getByRole('status')).toHaveTextContent("Can't connect")
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  test('says a new version is available, with no bar, and refreshes the page rather than retrying', async () => {
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    const onRetry = vi.fn()
    render(<LoadingScreen documentType="doc" status="appOutdated" onRetry={onRetry} />)

    expect(screen.getByRole('status')).toHaveTextContent('A new version of Proton Docs is available.')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Refresh the page' }))

    expect(reload).toHaveBeenCalledTimes(1)
    expect(onRetry).not.toHaveBeenCalled()
  })

  test('takes no focus', () => {
    render(<LoadingScreen documentType="doc" status="cantConnect" onRetry={vi.fn()} />)

    expect(document.body).toHaveFocus()
  })

  // jsdom applies no stylesheet: these classes stop the slide and pulse a partial bar under reduced motion, and
  // `keep-motion` keeps the shared reduce-motion rule from freezing it full width first
  test('marks its bar for the reduced-motion pulse, from the system and from the app setting', () => {
    render(<LoadingScreen documentType="doc" status="opening" />)
    const bar = screen.getByRole('progressbar')
    const move = bar.querySelector('.animate-loading-bar-move')
    const stretch = bar.querySelector('.animate-loading-bar-stretch')

    expect(move).toHaveClass('motion-reduce:!animate-none', '[.feature-animations-off_&]:!animate-none')
    expect(stretch).toHaveClass(
      'keep-motion',
      'motion-reduce:!animate-pulse',
      'motion-reduce:scale-x-[0.4]',
      '[.feature-animations-off_&]:!animate-pulse',
      '[.feature-animations-off_&]:scale-x-[0.4]',
    )
  })

  // So a screen that replaces another, the static boot screen's or the previous page's, goes on where that one was
  test("starts a bar mounted later in phase with the clock, as the one it replaces, its cycles the stylesheet's", () => {
    stubAnimations({
      'animate-loading-bar-move': [{ duration: 1400, direction: 'alternate' }],
      'animate-loading-bar-stretch': [{ duration: 1400, direction: 'alternate' }],
    })
    const now = vi.spyOn(Date, 'now')
    /** Where a bar is in its 2.8 s cycle at `at`, from the time it mounted and the delay it got */
    const phaseAt = (at: number, mountedAt: number, bar: HTMLElement) =>
      (at - mountedAt - parseFloat(bar.style.animationDelay)) % 2800

    now.mockReturnValue(10_000)
    const first = render(<LoadingScreen documentType="doc" status="opening" />)
    const firstBars = [...first.container.querySelectorAll<HTMLElement>('[class*="animate-loading-bar"]')]
    now.mockReturnValue(13_345)
    const second = render(<LoadingScreen documentType="sheet" status="opening" />)
    const secondBars = [...second.container.querySelectorAll<HTMLElement>('[class*="animate-loading-bar"]')]

    expect(firstBars.map((bar) => bar.style.animationDelay)).toEqual(['-1600ms', '-1600ms'])
    expect(secondBars.map((bar) => bar.style.animationDelay)).toEqual(['-2145ms', '-2145ms'])
    for (const at of [13_345, 14_000, 20_123]) {
      expect(phaseAt(at, 13_345, secondBars[0])).toBe(phaseAt(at, 10_000, firstBars[0]))
      expect(phaseAt(at, 13_345, secondBars[0])).toBe(at % 2800)
    }
  })

  test('keeps the delay it got at mount through a status change, so the running bar does not move', () => {
    stubAnimations({ 'animate-loading-bar-move': [{ duration: 1400, direction: 'alternate' }] })
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000)
    const { container, rerender } = render(<LoadingScreen documentType="doc" status="opening" />)
    now.mockReturnValue(11_000)

    rerender(<LoadingScreen documentType="doc" status="decrypting" />)

    expect(container.querySelector<HTMLElement>('.animate-loading-bar-move')!.style.animationDelay).toBe('-1600ms')
  })

  test('sits just under modals', () => {
    render(<LoadingScreen documentType="doc" status="opening" />)

    expect(screen.getByTestId('loading-screen')).toHaveClass('fixed', 'inset-0', 'z-[899]')
  })
})
