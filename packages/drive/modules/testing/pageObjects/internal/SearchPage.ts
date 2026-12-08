import { FileBrowser } from './FileBrowser';
import { SearchField } from './SearchField';
import { SettingsDrawer } from './SettingsDrawer';
import type { PageDriver, PageLocator } from './driver';

export class SearchPage {
    protected readonly driver: PageDriver;

    readonly fileBrowser: FileBrowser;
    readonly searchField: SearchField;
    readonly settingsDrawer: SettingsDrawer;

    protected readonly resultsCount: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;

        this.fileBrowser = new FileBrowser(driver);
        this.searchField = new SearchField(driver);
        this.settingsDrawer = new SettingsDrawer(driver);

        // Results count as a top string above the results.
        this.resultsCount = driver.root.getByText(/Found \d+ results?/);
    }

    // When opening the search page with search disabled, a "Enable Drive search" button is
    // rendered in the page instead of the search results.
    private get enableSearchButton() {
        return this.driver.root.getByRole('button', { name: /enable drive search/i });
    }

    async enableSearch() {
        await this.verifyEnableSearchViewVisible();
        await this.enableSearchButton.click();
    }

    async verifyEnableSearchViewVisible() {
        await this.driver.expect.visible(this.enableSearchButton);
    }

    async verifyNoResultsFound() {
        // Placeholder rendered instead of the results when no results found.
        const noResultsMessage = this.driver.root.getByText('No results found');

        await this.driver.expect.visible(noResultsMessage, {
            message: 'Search should return no results',
            timeout: 30_000,
        });
    }
}
