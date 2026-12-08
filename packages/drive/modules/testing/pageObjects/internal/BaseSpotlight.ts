import type { PageDriver, PageLocator } from './driver';

export class BaseSpotlight {
    protected readonly driver: PageDriver;

    readonly spotlightInner: PageLocator;
    readonly spotlightInnerCloseButton: PageLocator;

    constructor(driver: PageDriver) {
        this.driver = driver;

        this.spotlightInner = driver.root.getByTestId('spotlight-inner');
        this.spotlightInnerCloseButton = driver.root.getByTestId('spotlight-inner-close-button');
    }

    async closeSpotlight() {
        await this.spotlightInnerCloseButton.click();
        await this.verifySpotlightOpen({ status: false });
    }

    async verifySpotlightOpen({ status }: { status: boolean }) {
        if (status) {
            await this.driver.expect.visible(this.spotlightInner, { message: 'Spotlight should be visible' });
        } else {
            await this.driver.expect.hidden(this.spotlightInner, { message: 'Spotlight should be hidden' });
        }
    }
}
