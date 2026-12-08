import { BaseSpotlight } from './BaseSpotlight';
import type { PageDriver, PageLocator } from './driver';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches a `class` attribute holding `className`, as Playwright's `toContainClass`. */
const classRegExp = (className: string) => new RegExp(`(^|\\s)${escape(className)}(\\s|$)`);

export class GiftSpotlight extends BaseSpotlight {
    readonly getAction: (actionText: string) => PageLocator = (actionText: string) =>
        this.welcomeActions.filter({ hasText: actionText });

    readonly getActionsStatus: (className: string) => PageLocator = (className: string) =>
        this.driver.actions.css(this.spotlightInner, className);

    readonly giftFloatingButton: PageLocator;
    readonly giftFloatingButtonFinished: PageLocator;
    readonly anyGiftFloatingButton: PageLocator;
    readonly welcomeActions: PageLocator;
    readonly welcomeActionsIcons: PageLocator;
    readonly welcomeActionsText: PageLocator;
    readonly doubleStorageButton: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        this.giftFloatingButton = driver.root.getByTestId('gift-floating-button');
        this.giftFloatingButtonFinished = driver.root.getByTestId('gift-floating-button-finished');
        this.anyGiftFloatingButton = driver.actions.or(this.giftFloatingButton, this.giftFloatingButtonFinished);
        this.welcomeActions = driver.root.getByTestId('welcome-actions');
        this.welcomeActionsIcons = this.welcomeActions.getByTestId('welcome-actions-icons');
        this.welcomeActionsText = this.welcomeActions.getByTestId('welcome-actions-text');
        this.doubleStorageButton = driver.root.getByRole('link', { name: 'upgrade your storage' });
    }

    async clickFloatingButton() {
        await this.anyGiftFloatingButton.click();
    }

    async verifyFloatingIconNotShown() {
        await this.driver.expect.hidden(this.anyGiftFloatingButton, { message: 'Floating button should be hidden' });
    }

    async verifyFloatingIconCompleted({ completed }: { completed: boolean }) {
        if (completed) {
            await this.driver.expect.visible(this.giftFloatingButtonFinished, {
                message: 'Floating button should be marked as finished',
            });
        } else {
            await this.driver.expect.visible(this.giftFloatingButton, {
                message: 'Floating button should not be marked as finished',
            });
        }
    }

    async openSpotlight() {
        await this.verifySpotlightOpen({ status: false });
        await this.clickFloatingButton();
        await this.verifySpotlightOpen({ status: true });
    }

    getIcon(locator: PageLocator) {
        return locator.getByTestId('welcome-actions-icons');
    }

    getActionTextClass(actionText: string) {
        return this.driver.actions.getAttribute(this.welcomeActionsText.filter({ hasText: actionText }), 'class');
    }

    async verifyInitialSpotlight(...textContent: string[]) {
        for (const text of textContent) {
            await this.driver.expect.text(this.spotlightInner, new RegExp(escape(text)), {
                message: `Spotlight should contain text: ${text}`,
            });
        }
        await this.driver.expect.visible(this.doubleStorageButton, {
            message: 'Double storage button should be visible',
        });
        const doubleStorageHref = await this.driver.actions.getAttribute(this.doubleStorageButton, 'href');
        if (!doubleStorageHref?.includes('/support/more-storage-proton-drive')) {
            throw new Error(
                `Double storage button href should link to more storage support, got "${doubleStorageHref}"`
            );
        }
        await this.driver.expect.enabled(this.doubleStorageButton, true, {
            message: 'Double storage button should be enabled',
        });
        await this.driver.expect.visible(this.driver.actions.css(this.spotlightInner, 'img'), {
            message: 'Double storage button should have image element',
        });
        await this.verifyFloatingIconCompleted({ completed: false });
    }

    async verifyBonusMessageSpotlight(textContent: string) {
        await this.driver.expect.text(this.spotlightInner, textContent, {
            message: `Spotlight should have defined text: ${textContent}`,
        });
        await this.verifyFloatingIconCompleted({ completed: true });
    }

    async verifyInfoSpotlightTexts(infoText: string[]) {
        for (const text of infoText) {
            await this.driver.expect.visible(this.spotlightInner.getByText(text), {
                message: 'Spotlight info text should be visible',
            });
        }
    }

    async verifyIncompleteActions(...actionsTexts: string[]) {
        await this.driver.expect.visible(this.spotlightInner);

        for (const actionText of actionsTexts) {
            const actionTextClass = await this.getActionTextClass(actionText);
            const action = this.getActionsStatus('.cursor-pointer').filter({ hasText: actionText });

            await this.driver.expect.visible(action);
            await this.driver.expect.enabled(action, true);

            await this.driver.expect.notAttribute(
                this.getIcon(this.getAction(actionText)),
                'class',
                classRegExp('bg-success')
            );
            if (actionTextClass === null || actionTextClass.includes('text-strike')) {
                throw new Error(`Action "${actionText}" should not be struck through`);
            }
        }
        const allIncompleteActions = await this.driver.actions.count(this.getActionsStatus('.cursor-pointer'));
        if (allIncompleteActions !== actionsTexts.length) {
            throw new Error(`Should have ${actionsTexts.length} incomplete actions, got ${allIncompleteActions}`);
        }
    }

    async verifyCompletedActions(...actionsTexts: string[]) {
        await this.driver.expect.visible(this.spotlightInner);

        for (const actionText of actionsTexts) {
            const action = this.getActionsStatus('.text-strike').filter({ hasText: actionText });
            // wait until the action is shown
            await this.driver.expect.attached(action, true);

            const actionClass = await this.driver.actions.getAttribute(this.getAction(actionText), 'class');

            await this.driver.expect.visible(action);
            await this.driver.expect.attribute(
                this.getIcon(this.getAction(actionText)),
                'class',
                classRegExp('bg-success')
            );
            if (actionClass === null || actionClass.includes('cursor-pointer')) {
                throw new Error(`Action "${actionText}" should not be clickable`);
            }
        }
        const allCompletedActions = await this.driver.actions.count(this.getActionsStatus('.text-strike'));
        if (allCompletedActions !== actionsTexts.length) {
            throw new Error(`Should have ${actionsTexts.length} completed actions, got ${allCompletedActions}`);
        }
    }
}
