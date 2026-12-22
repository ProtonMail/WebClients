import { withPageTitle } from './withPageTitle'

describe('withPageTitle', () => {
  it('titles the page while running, then puts its title back', async () => {
    const page = { title: 'Plans - Proton Docs' }
    let titleWhileRunning = ''

    await withPageTitle(page, 'Plans', async () => {
      titleWhileRunning = page.title
    })

    expect(titleWhileRunning).toBe('Plans')
    expect(page.title).toBe('Plans - Proton Docs')
  })

  it('keeps a title set while running, as a rename sets', async () => {
    const page = { title: 'Plans - Proton Docs' }

    await withPageTitle(page, 'Plans', async () => {
      page.title = 'Roadmap - Proton Docs'
    })

    expect(page.title).toBe('Roadmap - Proton Docs')
  })

  it('puts the title back when running fails', async () => {
    const page = { title: 'Plans - Proton Docs' }

    await expect(withPageTitle(page, 'Plans', () => Promise.reject(new Error('closed')))).rejects.toThrow('closed')

    expect(page.title).toBe('Plans - Proton Docs')
  })
})
