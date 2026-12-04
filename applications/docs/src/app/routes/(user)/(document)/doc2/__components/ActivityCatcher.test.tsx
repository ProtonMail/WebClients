import { render } from '@testing-library/react'

import { ActivityCatcher } from './ActivityCatcher'

describe('ActivityCatcher', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  function frameWithFocus() {
    const frame = document.createElement('iframe')
    document.body.append(frame)
    frame.focus()
    return frame
  }

  test('takes the focus, and gives it back to the editor frame it took it from', () => {
    const frame = frameWithFocus()

    const { getByTestId, unmount } = render(<ActivityCatcher />)
    expect(getByTestId('activity-catcher')).toHaveFocus()

    unmount()
    expect(frame).toHaveFocus()
  })

  test('leaves the focus where the user put it meanwhile', () => {
    frameWithFocus()
    const input = document.createElement('input')
    document.body.append(input)

    const { unmount } = render(<ActivityCatcher />)
    input.focus()
    unmount()

    expect(input).toHaveFocus()
  })

  test('gives nothing back when the focus was not in a frame', () => {
    const { unmount } = render(<ActivityCatcher />)

    unmount()

    expect(document.activeElement).toBe(document.body)
  })
})
