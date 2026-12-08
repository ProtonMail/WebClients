import { BaseModal } from './BaseModal';
import type { PageLocator } from './driver';

// these are the data-testid values that we have in the DOM
enum Options {
    uploadDuplicate = 'keep-both',
    replace = 'replace-existing',
    skip = 'skip-upload',
    applyAll = 'apply-to-all',
}

export class DuplicateFileModal extends BaseModal {
    private readonly getOption: (option: Options) => PageLocator = (option: Options) =>
        this.driver.root.getByTestId(option);

    /**
     * Waits for the app to check the next upload's names against the folder's, so the answer goes to its modal and not
     * to the previous one, still closing. Nothing to wait for here: only the e2e tests see that request.
     */
    protected async waitForDuplicateCheck() {}

    async selectOption(option: Options) {
        await this.getOption(option).click();
    }

    async applyAction(
        option: Options,
        { applyAllSelected, waitForRequest = true }: { applyAllSelected: boolean; waitForRequest?: boolean } = {
            applyAllSelected: false,
        }
    ) {
        if (!applyAllSelected && waitForRequest) {
            await this.waitForDuplicateCheck();
        }

        await this.waitForOpened();
        await this.selectOption(option);
        await this.submit();
    }

    async selectApplyToAll() {
        await this.waitForDuplicateCheck();
        await this.waitForOpened();
        await this.selectOption(Options.applyAll);
    }

    async replaceDuplicate({
        applyAllSelected = false,
        waitForRequest,
    }: { applyAllSelected?: boolean; waitForRequest?: boolean } = {}) {
        await this.applyAction(Options.replace, { applyAllSelected, waitForRequest });
    }

    async skipDuplicate({
        applyAllSelected = false,
        waitForRequest,
    }: { applyAllSelected?: boolean; waitForRequest?: boolean } = {}) {
        await this.applyAction(Options.skip, { applyAllSelected, waitForRequest });
    }

    async uploadDuplicate({
        applyAllSelected = false,
        waitForRequest,
    }: { applyAllSelected?: boolean; waitForRequest?: boolean } = {}) {
        await this.applyAction(Options.uploadDuplicate, { applyAllSelected, waitForRequest });
    }
}
