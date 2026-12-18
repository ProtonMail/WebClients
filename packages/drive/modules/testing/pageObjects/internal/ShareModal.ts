import { BaseModal } from './BaseModal';
import { Notifications } from './Notifications';
import { NOTIFICATION_TIMEOUT } from './constants';
import type { PageDriver, PageLocator } from './driver';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export enum DropdownButtonsNames {
    pending = 'pending',
    copyInviteLink = 'Copy invite link',
    editPermission = 'can edit',
    viewPermission = 'can view',
    removePermission = 'Remove access',
}

export enum ShareWithAnyoneDropdownButtonsNames {
    editPermission = 'Editor',
    viewPermission = 'Viewer',
}

export class ShareModal extends BaseModal {
    readonly notification: Notifications;

    readonly getShareMember: (email: string) => PageLocator = (email: string) => {
        const acceptedMembers = this.shareAcceptedMembers.filter({ hasText: email });
        const pendingMembers = this.shareMembers.filter({ hasText: email });
        return this.driver.actions.or(acceptedMembers, pendingMembers);
    };

    readonly getInputtedAddress: (email: string) => PageLocator = (email: string) =>
        this.inputtedAddresses.filter({ hasText: email });

    readonly getInputtedAddressRemoveButton: (email: string) => PageLocator = (email: string) =>
        this.getInputtedAddress(email).getByRole('button', { name: 'Remove', exact: true });

    readonly getInputtedAddressExclamationIcon: (email: string) => PageLocator = (email: string) =>
        this.getInputtedAddress(email).getByTestId('invite-address-error');

    readonly getShareMemberButton: (email: string) => PageLocator = (email: string) =>
        this.getShareMember(email).getByTestId('dropdown-button');

    readonly getShareMemberDropdownButton: (email: string, button: DropdownButtonsNames) => PageLocator = (
        email: string,
        button: DropdownButtonsNames
    ) => this.getDropdownButton(button);

    readonly getDropdownButton: (button: DropdownButtonsNames | ShareWithAnyoneDropdownButtonsNames) => PageLocator = (
        button: DropdownButtonsNames | ShareWithAnyoneDropdownButtonsNames
    ) =>
        // Use filter({ hasText }) instead of getByRole({ name }) because dropdown buttons include descriptions
        this.driver.actions.css(this.modal, 'li').getByRole('button').filter({ hasText: button });

    readonly settingsButton: PageLocator;
    readonly publicLinkSettingsButton: PageLocator;

    readonly shareWithAnyoneSection: PageLocator;
    readonly shareWithAnyoneToggle: PageLocator;
    readonly shareWithAnyoneUrl: PageLocator;
    readonly shareWithAnyoneCopyUrlButton: PageLocator;
    readonly shareWithAnyoneDropdown: PageLocator;

    readonly shareOwner: PageLocator;
    readonly shareMembers: PageLocator;
    readonly shareAcceptedMembers: PageLocator;

    readonly addressInput: PageLocator;
    readonly inputtedAddresses: PageLocator;
    readonly inputPermissionDropdown: PageLocator;

    readonly selectedPermissionIcon: PageLocator;

    readonly shareButton: PageLocator;
    readonly cancelButton: PageLocator;
    readonly copyInviteButton: PageLocator;
    readonly removeInviteButton: PageLocator;
    readonly editPermissionsButton: PageLocator;
    readonly readonlyPermissionsButton: PageLocator;

    readonly messageTextArea: PageLocator;
    readonly checkboxInviteMessage: PageLocator;

    readonly editorsAccessSection: PageLocator;
    readonly editorsAccessToggle: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);

        this.notification = new Notifications(driver);

        this.settingsButton = this.modal.getByTestId('share-modal-settings');

        this.shareWithAnyoneSection = this.modal.getByTestId('share-modal-shareWithAnyoneSection');
        this.publicLinkSettingsButton = this.shareWithAnyoneSection.getByTestId('public-link-settings-button');
        this.shareWithAnyoneToggle = this.shareWithAnyoneSection.getByTestId('toggle-switch');
        this.shareWithAnyoneUrl = this.shareWithAnyoneSection.getByTestId('share-anyone-url');
        this.shareWithAnyoneCopyUrlButton = this.shareWithAnyoneSection.getByTestId('share-anyone-copyUrlButton');
        this.shareWithAnyoneDropdown = this.shareWithAnyoneSection.getByTestId('dropdown-button');

        this.shareOwner = this.modal.getByTestId('share-owner');
        this.shareMembers = this.modal.getByTestId('share-members');
        this.shareAcceptedMembers = this.modal.getByTestId('share-accepted-members');

        this.addressInput = this.modal.getByTestId('address-input-field');
        this.inputtedAddresses = this.modal.getByTestId('address-input-field');
        this.inputPermissionDropdown = this.modal.getByTestId('dropdown-button');

        this.selectedPermissionIcon = this.modal.getByTestId('selected-permission');

        this.shareButton = this.modal.getByRole('button', { name: 'Share', exact: true });
        this.cancelButton = this.modal.getByRole('button', { name: 'Cancel', exact: true });
        this.copyInviteButton = this.modal.getByRole('button', {
            name: DropdownButtonsNames.copyInviteLink,
            exact: true,
        });
        this.removeInviteButton = this.modal.getByRole('button', {
            name: DropdownButtonsNames.removePermission,
            exact: true,
        });
        this.editPermissionsButton = this.modal.getByRole('button', {
            name: DropdownButtonsNames.editPermission,
            exact: true,
        });
        this.readonlyPermissionsButton = this.modal.getByRole('button', {
            name: DropdownButtonsNames.viewPermission,
            exact: true,
        });
        this.messageTextArea = this.modal.getByPlaceholder('Message');
        this.checkboxInviteMessage = this.modal.getByRole('checkbox');

        this.editorsAccessSection = this.modal.getByTestId('share-modal-settings-editorsAccessSection');
        this.editorsAccessToggle = this.editorsAccessSection.getByTestId('toggle-switch');
    }

    async addDirectShare(emails: string[], { isExternal = false }: { isExternal?: boolean } = {}) {
        for (const email of emails) {
            await this.addressInput.fill(email);
            await this.driver.actions.press(this.addressInput, 'Enter');
            const icon = this.modal
                .getByTestId('submitted-addresses')
                .filter({ hasText: email })
                .getByTestId('invite-address-ok');

            await this.waitToFinishLoading({
                locator: this.driver.actions.css(this.modal, 'span').filter({ hasText: email }).first(),
                timeout: 5_000,
                message: 'Should finish checking the address before enabling share button',
            });
            await this.driver.expect.enabled(this.shareButton, true, {
                message: 'Share button should be enabled',
                timeout: 1500,
            });
            const iconCheck = { message: 'Icon on email field should be visible', timeout: 500 };
            await (isExternal
                ? this.driver.expect.hidden(icon, iconCheck)
                : this.driver.expect.visible(icon, iconCheck));
        }
    }

    /**
     * Maps dropdown selection text to display permission text
     */
    private getDisplayPermissionText(
        permission:
            | ShareWithAnyoneDropdownButtonsNames
            | (DropdownButtonsNames.editPermission | DropdownButtonsNames.viewPermission)
    ): DropdownButtonsNames.viewPermission | DropdownButtonsNames.editPermission {
        if (
            permission === ShareWithAnyoneDropdownButtonsNames.viewPermission ||
            permission === DropdownButtonsNames.viewPermission
        ) {
            return DropdownButtonsNames.viewPermission; // 'can view'
        } else if (permission === ShareWithAnyoneDropdownButtonsNames.editPermission) {
            return DropdownButtonsNames.editPermission; // 'can edit'
        }
        return permission;
    }

    async setInputPermission({
        permission,
    }: {
        permission: DropdownButtonsNames.viewPermission | DropdownButtonsNames.editPermission;
    }) {
        // do nothing if permission is already selected
        if ((await this.driver.actions.textContent(this.inputPermissionDropdown)) == permission) {
            return;
        }

        await this.inputPermissionDropdown.click();
        await this.getDropdownButton(permission).click();
    }

    async setShareWithAnyonePermission({ permission }: { permission: ShareWithAnyoneDropdownButtonsNames }) {
        const displayText = this.getDisplayPermissionText(permission);

        // do nothing if the permission is already selected
        if ((await this.driver.actions.textContent(this.shareWithAnyoneDropdown)) == displayText) {
            return;
        }

        await this.shareWithAnyoneDropdown.click();

        const accessButton = this.getDropdownButton(permission);
        await this.driver.expect.visible(accessButton, { message: 'Access dropdown should be visible' });

        await this.getDropdownButton(permission).click();

        await this.waitToFinishLoading({
            locator: this.driver.root.getByTestId('circle-loader'),
            timeout: 10_000,
            message: 'Wait to finish setting the permission before verifying the correct one',
        });

        // As `not.toContainText('Loading', { ignoreCase: true })`: the text must not contain it anywhere.
        await this.driver.expect.text(this.shareWithAnyoneDropdown, /^(?![\s\S]*loading)/i, {
            message: 'Permission update should finish loading',
            timeout: 10_000,
        });

        await this.driver.expect.text(this.shareWithAnyoneDropdown, displayText, {
            message: `Permission "${displayText}" should be present on dropdown button`,
        });
    }

    private async verifyPermissionSet({
        permission,
    }: {
        permission: DropdownButtonsNames.viewPermission | DropdownButtonsNames.editPermission;
    }) {
        const displayText = this.getDisplayPermissionText(permission);
        await this.driver.expect.text(this.inputPermissionDropdown, new RegExp(escape(displayText)), {
            message: `Direct share permission should be ${displayText}`,
        });
    }

    async clickShareButton() {
        await this.shareButton.click();
    }

    async closeSubModal() {
        await this.driver.root.getByRole('dialog').last().getByTestId('modal:close').click();
        await this.driver.expect.hidden(this.editorsAccessSection, { message: 'Settings modal should be closed' });
    }

    async shareWithAddresses(
        emails: string[],
        {
            permission = DropdownButtonsNames.viewPermission,
            message = '',
            includeInviteMessage = true,
            isExternal = false,
            itemName = '',
        }: {
            permission?: DropdownButtonsNames.viewPermission | DropdownButtonsNames.editPermission;
            message?: string;
            includeInviteMessage?: boolean;
            isExternal?: boolean;
            itemName?: string;
        } = {}
    ) {
        await this.addDirectShare(emails, { isExternal });

        await this.verifySubmitButton({ enabled: true });

        await this.verifyPermissionSet({ permission: DropdownButtonsNames.editPermission });
        await this.setInputPermission({ permission });
        await this.verifyPermissionSet({ permission });
        await this.driver.expect.checked(this.checkboxInviteMessage, true, {
            message: 'Send message should be checked by default',
        });
        await this.driver.expect.enabled(this.messageTextArea, true, {
            message: 'Message text area should be enabled by default',
        });
        if (!includeInviteMessage) {
            await this.driver.actions.setChecked(this.checkboxInviteMessage, false);
            await this.driver.expect.checked(this.checkboxInviteMessage, false, {
                message: 'Send message should be unchecked',
            });
            await this.driver.expect.hidden(this.messageTextArea, { message: 'Message text area should be hidden' });
        } else {
            await this.messageTextArea.fill(message);
        }

        await this.clickShareButton();
        await Promise.any([
            this.notification.verifyText(`"${itemName}" shared`, NOTIFICATION_TIMEOUT),
            this.notification.verifyText('Settings updated', NOTIFICATION_TIMEOUT),
            Promise.all(
                emails.map((email) =>
                    this.driver.expect.visible(this.getShareMember(email), {
                        message: `Shared member "${email}" should be visible`,
                        timeout: NOTIFICATION_TIMEOUT,
                    })
                )
            ),
        ]);
        await this.waitToFinishLoading();
    }

    async removeShareWithAddress(email: string) {
        const shareLocator = this.getShareMember(email);

        const shareButtonLocator = shareLocator.getByRole('button');

        await shareButtonLocator.click();

        const removeShareButton = this.getDropdownButton(DropdownButtonsNames.removePermission);
        await removeShareButton.click();

        await this.driver.expect.hidden(shareLocator, { message: 'Pending or accept address should be removed' });
    }

    async verifyMemberState(email: string, buttonText: DropdownButtonsNames) {
        const member = this.getShareMember(email);
        const button = this.getShareMemberButton(email);

        await this.driver.expect.attached(member, true, { message: 'Member should be attached' });
        await this.driver.expect.attached(button, true, { message: 'Share member button should be attached' });
        await this.driver.expect.text(button, buttonText, {
            message: `Share member button should have ${buttonText} text`,
        });
    }

    /**
     * Maps action button text to the resulting status button text
     * after the action is performed
     */
    private getStatusFromAction(action: DropdownButtonsNames): DropdownButtonsNames | null {
        const actionToStatusMap: Record<DropdownButtonsNames, DropdownButtonsNames | null> = {
            [DropdownButtonsNames.editPermission]: DropdownButtonsNames.editPermission, // "Editor" → "Editor"
            [DropdownButtonsNames.removePermission]: null, // "Remove access" → user removed
            [DropdownButtonsNames.pending]: DropdownButtonsNames.pending, // "Pending" → "Pending"
            [DropdownButtonsNames.copyInviteLink]: DropdownButtonsNames.pending, // "Copy invite link" → "Pending"
            [DropdownButtonsNames.viewPermission]: DropdownButtonsNames.viewPermission, // "Viewer" → "Viewer"
        };

        return actionToStatusMap[action] ?? action;
    }

    /**
     * Change a user's permission level
     */
    async changeUserPermission(email: string, newPermission: DropdownButtonsNames) {
        // Click on the user's current permission button to open dropdown
        const permissionButton = this.getShareMemberButton(email);
        await permissionButton.click();

        // Wait for dropdown dialog to appear
        await this.driver.expect.visible(this.driver.root.getByRole('dialog').last(), {
            message: 'User permission modal should be present',
        });

        // Click on the new permission option
        const newPermissionButton = this.getShareMemberDropdownButton(email, newPermission);
        await this.driver.expect.visible(newPermissionButton, { message: 'New permission button should be visible' });
        await newPermissionButton.click();

        // Map action to expected status and verify
        const expectedStatus = this.getStatusFromAction(newPermission);

        if (expectedStatus === null) {
            // User should be removed (e.g., "Remove access" action)
            await this.verifyNotMemberState(email);
        } else {
            // User should have new permission status
            await this.verifyMemberState(email, expectedStatus);
        }
    }

    async verifyNotMemberState(email: string) {
        const member = this.getShareMember(email);
        const button = this.getShareMemberButton(email);

        await this.driver.expect.attached(member, false, { message: 'Member should be detached' });
        await this.driver.expect.attached(button, false, { message: 'Member button should be detached' });
    }

    async openSettings() {
        await this.settingsButton.click();
        await this.waitForOpened();
        await this.driver.expect.visible(this.editorsAccessToggle, {
            message: 'Editors-can-share toggle should be visible',
        });
    }

    async openPublicLinkSettings() {
        await this.publicLinkSettingsButton.click();
        await this.waitForOpened();
    }

    /**
     * Defaults to `enabled`
     */
    async toggleShareWithAnyone({ enabled }: { enabled: boolean } = { enabled: true }) {
        await this.checkToggle(this.shareWithAnyoneToggle, { enabled });
        await this.driver.expect.hidden(this.driver.actions.css(this.driver.root, '.toggle-container--loading'), {
            message: 'Loading should finish',
        });
    }

    async copyLink() {
        // first ensure that the share with anyone field is enabled
        await this.driver.expect.visible(this.shareWithAnyoneCopyUrlButton, {
            message: 'Copy URL button should be visible',
        });
        await this.driver.expect.visible(this.shareWithAnyoneUrl, { message: 'Share URL should be visible' });

        await this.shareWithAnyoneCopyUrlButton.click();
    }

    async verifyLinkCopied() {
        await this.driver.expect.text(this.shareWithAnyoneCopyUrlButton, /Link copied/, {
            message: 'Button should show "Link copied" text',
        });
    }

    async verifySubmitButton({ enabled }: { enabled: boolean }) {
        await this.driver.expect.enabled(this.shareButton, enabled, {
            message: `Share button should be ${enabled ? 'enabled' : 'disabled'}`,
        });
    }

    async verifyShareWithAnyoneVisible({ visible }: { visible: boolean }) {
        await (visible
            ? this.driver.expect.visible(this.shareWithAnyoneToggle)
            : this.driver.expect.hidden(this.shareWithAnyoneToggle));
    }

    getLink() {
        return this.driver.actions.inputValue(this.shareWithAnyoneUrl);
    }

    async close() {
        await this.closeIcon.click();
        await this.waitForClosed();
    }
}
