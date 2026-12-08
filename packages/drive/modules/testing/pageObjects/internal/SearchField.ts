import type { PageDriver, PageLocator } from './driver';

export class SearchField {
    protected readonly driver: PageDriver;

    private readonly searchInput: PageLocator;
    private readonly searchEnabledMessage: PageLocator;
    private readonly gotItButton: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;

        this.searchInput = driver.actions.css(driver.root, '.searchfield-container').getByTestId('input-input-element');
        this.searchEnabledMessage = driver.root.getByText(
            'Search enabled. You may now close this dialogue and search for files and folders.'
        );
        this.gotItButton = driver.root.getByRole('button', { name: 'Got it' });
    }

    async focusAndStartIndexing() {
        await this.driver.actions.focus(this.searchInput);
        await this.driver.expect.notAttribute(this.searchInput, 'readonly', '');
        await this.driver.expect.visible(this.searchEnabledMessage, { timeout: 10_000 });
        await this.gotItButton.click();
    }

    async submitSearch(term: string) {
        await this.driver.actions.focus(this.searchInput);
        await this.searchInput.fill(term);
        await this.driver.actions.press(this.searchInput, 'Enter');
    }
}
