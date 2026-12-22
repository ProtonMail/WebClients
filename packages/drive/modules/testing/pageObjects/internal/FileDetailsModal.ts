import { BaseModal } from './BaseModal';
import type { PageDriver, PageLocator } from './driver';

export enum DetailsRow {
    name = 'Name',
    location = 'Location',
    createdBy = 'Created by',
    uploadedBy = 'Uploaded by',
    uploaded = 'Uploaded',
    modified = 'Modified',
    type = 'Type',
    mediaType = 'Media type',
    size = 'Size',
    originalSize = 'Original size',
    shared = 'Shared',
}

export enum AdvancedDetailsRows {
    sizeInBytes = 'Size in bytes',
    originalSizeInBytes = 'Original size in bytes',
    digest = 'SHA1',
    uid = 'UID',
    download = 'Download details',
}

const isAdvancedRow = (row: DetailsRow | AdvancedDetailsRows): row is AdvancedDetailsRows =>
    Object.values(AdvancedDetailsRows).some((data) => data === row);

export class FileDetailsModal extends BaseModal {
    readonly getMainRow: (row: DetailsRow) => PageLocator = (row: DetailsRow) =>
        this.driver.actions.css(this.modal, '.flex-column').filter({ hasText: row });

    readonly size: PageLocator;
    readonly totalSize: PageLocator;
    readonly numberOfItems: PageLocator;
    readonly isSharedRow: PageLocator;
    readonly signatureAlert: PageLocator;
    readonly digestRow: PageLocator;
    readonly advancedDetailsExpandButton: PageLocator;
    private readonly advancedDetailsCollapsibleContent: PageLocator;
    readonly lastEditedBy: PageLocator;

    constructor(driver: PageDriver) {
        super(driver);
        const { root, actions } = driver;
        this.size = this.modal.getByTestId('file-size');
        this.totalSize = actions.css(this.modal.getByText('Total size'), '//..//b');
        this.numberOfItems = root.getByTestId('number-of-items');
        this.isSharedRow = root.getByTestId('drive:is-shared');
        this.signatureAlert = root.getByTestId('drive:signature-alert');
        this.digestRow = root.getByTestId('drive:file-digest');
        this.advancedDetailsExpandButton = this.modal.getByTestId('drive:advanced-details');
        this.advancedDetailsCollapsibleContent = this.modal
            .getByTestId('collapsible-content')
            .filter({ hasNotText: 'Learn more' });
        this.lastEditedBy = this.modal.getByTestId('drive:last-edited-by');
    }

    async getAdvancedRow(row: AdvancedDetailsRows) {
        if (!(await this.driver.actions.isVisible(this.advancedDetailsCollapsibleContent))) {
            await this.advancedDetailsExpandButton.click();
        }
        return this.modal.getByTestId('collapsible-content').filter({ hasText: row });
    }

    async getRowContent(row: DetailsRow | AdvancedDetailsRows) {
        if (isAdvancedRow(row)) {
            const advancedRow = await this.getAdvancedRow(row);
            return this.driver.actions.css(advancedRow, 'div');
        }
        return this.driver.actions.css(this.getMainRow(row), 'div');
    }

    private async verifyText({
        text,
        locator,
        row,
    }: {
        text: string;
        locator?: PageLocator;
        row?: DetailsRow | AdvancedDetailsRows;
    }) {
        if (locator) {
            await this.verifyNotLoading(locator);

            await this.driver.expect.text(locator, text, { message: `Section should have ${text}`, timeout: 1000 });
        } else if (row) {
            const locator = await this.getRowContent(row);
            await this.verifyNotLoading(locator);

            await this.driver.expect.text(locator, text, { message: `Row ${row} should have ${text}`, timeout: 1000 });
        }
    }

    /** As `not.toContainText('loading', { ignoreCase: true })`: the text must not contain it anywhere. */
    private async verifyNotLoading(locator: PageLocator) {
        await this.driver.expect.text(locator, /^(?![\s\S]*loading)/i, {
            message: 'Signature verification should complete',
            timeout: 3000,
        });
    }

    async verifySignatureAlert(
        params:
            | { uploadedBy: string; type: 'file' | 'folder'; text?: never }
            | { text: string; uploadedBy?: never; type?: never }
    ) {
        let alertText: string;

        if ('text' in params && params.text) {
            alertText = params.text;
        } else if ('uploadedBy' in params && 'type' in params) {
            alertText = `Digital signature verified. This ${params.type} was securely ${params.type === 'file' ? 'uploaded' : 'created'} by ${params.uploadedBy}.`;
        } else {
            throw new Error('Invalid parameters: must provide either "text" or both "uploadedBy" and "type"');
        }

        await this.verifyText({
            locator: this.signatureAlert,
            text: alertText,
        });
    }

    async verifyName(name: string) {
        await this.verifyText({ text: name, row: DetailsRow.name });
    }

    async verifyCreatedBy(createdBy: string) {
        const locator = await this.getRowContent(DetailsRow.createdBy);
        await this.verifyText({ locator, text: createdBy });
    }

    async verifyLastEditedBy(editedBy: string) {
        await this.verifyText({
            locator: this.lastEditedBy,
            text: editedBy,
        });
    }

    async verifyLocation(location: string) {
        await this.verifyText({ row: DetailsRow.location, text: location });
    }

    async verifyModified(modified: string) {
        await this.verifyText({ row: DetailsRow.modified, text: modified });
    }

    async verifyMIMEType(mimeType: string) {
        await this.verifyText({ row: DetailsRow.mediaType, text: mimeType });
    }

    async verifySize(size: string) {
        await this.verifyText({ locator: this.size, text: size });
    }

    /**
     * Use with **caution**, for every file size (b, kb, mb..) it compares with
     * a tolerated difference of ±1.
     *
     * Example:
     * If the file size is 12.3 MB, it'll compare if it's between 11.3 and 13.3 MB.
     *
     * @param fileSize
     */
    async verifyEncryptedSizeCloseTo(fileSize: string) {
        const parsedFileSize = parseFloat(fileSize);
        const size = parseFloat((await this.driver.actions.textContent(this.size)) || '');
        const tolerance = 1;

        const isCloseToRange = size >= parsedFileSize - tolerance && size <= parsedFileSize + tolerance;
        if (!isCloseToRange) {
            throw new Error(`Encrypted size ${size} should be within ${tolerance} of ${parsedFileSize}`);
        }
    }

    async verifyNumberOfItems(count: number) {
        await this.verifyText({ locator: this.numberOfItems, text: count.toString() });
    }

    async verifyTotalSize(size: string) {
        await this.verifyText({ locator: this.totalSize, text: size });
    }

    async verifyShared(shared: boolean) {
        await this.driver.expect.text(this.isSharedRow, new RegExp(shared ? 'Yes' : 'No'), {
            message: `Item should ${shared ? '' : 'not'} be shared`,
        });
    }

    async verifyDigest(digest: string) {
        await this.verifyText({ locator: this.digestRow, text: digest });
    }

    async getDigest() {
        await this.advancedDetailsExpandButton.click();
        return this.driver.actions.textContent(this.digestRow);
    }

    /**
     * In the unit of `size` (`15.06 KB`) and within 1 of it, like `verifyEncryptedSizeCloseTo`, for
     * files whose encryption overhead differs from the one `size` was measured with. Retried for a second.
     */
    async verifyTotalSizeCloseTo(size: string) {
        await this.verifyNotLoading(this.totalSize);
        const parseSize = (text: string) => {
            const [, value, unit] = text.trim().match(/^([\d.]+)\s*(\S+)$/) ?? [];
            return { value: parseFloat(value), unit };
        };
        const expected = parseSize(size);
        // A size in another unit is never close, whatever its number
        const isClose = async () => {
            const shown = parseSize((await this.driver.actions.textContent(this.totalSize)) || '');
            return shown.unit === expected.unit && Math.abs(shown.value - expected.value) <= 1;
        };
        const deadline = Date.now() + 1000;
        while (!(await isClose())) {
            if (Date.now() > deadline) {
                const shown = await this.driver.actions.textContent(this.totalSize);
                throw new Error(`Total size should be close to ${size}, got ${shown}`);
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }
}
