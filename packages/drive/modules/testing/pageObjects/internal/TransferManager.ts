import { sizeUnits } from '@proton/shared/lib/helpers/size';

import type { PageDriver, PageLocator } from './driver';
import { scrollIntoViewHelper } from './scroll';

export enum TransferStatus {
    done = 'Done',
    downloaded = 'Downloaded',
    uploaded = 'Uploaded',
    uploading = 'Uploading',
    preparing = 'Preparing',
    downloading = 'Downloading',
    paused = 'Paused',
    failed = 'Failed',
    uploadFailed = 'Upload Failed',
    downloadFailed = 'Download Failed',
    someFailed = 'Some items failed',
    canceled = 'Canceled',
    skipped = 'Canceled',
    finished = 'Finished',
    scanIssue = 'Malware detected',
    waiting = 'Waiting',
    duplicatePhoto = 'Already in your library',
}

/** The test ids of a transfer row and its cells. */
export enum TransferRowTestId {
    row = 'transfer-item-row',
    name = 'transfer-row:name',
    status = 'transfer-row:status',
    transferredData = 'transfer-row:transferred-data',
}

export type TransferRowButtons = 'share' | 'cancel' | 'retry' | 'Download anyway' | 'report';

type TransferRowData = {
    transferRow: PageLocator;
    transferRowStatus: PageLocator;
    transferRowData: PageLocator;
    transferRowCircleLoader: PageLocator;
};

/** Bytes in `value` of `unit` ("B", "KB", "MB", "GB", "TB"); NaN for an unknown unit. */
const toBytes = (value: number, unit: string) =>
    value * (Object.entries(sizeUnits).find(([name]) => name === unit)?.[1] ?? NaN);

const LARGE_FILE_THRESHOLD_BYTES = 100 * sizeUnits.MB;
const VERY_LARGE_FILE_THRESHOLD_BYTES = 900 * sizeUnits.MB;

/** `date` as `yyyy-MM-dd`, in local time. */
const formatDay = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class TransferManager {
    protected readonly driver: PageDriver;

    protected readonly transferManager: PageLocator;
    private readonly scrollContainer: PageLocator;

    protected readonly transferManagerHeader: PageLocator;
    protected readonly headerPercentageText: PageLocator;
    protected readonly headerStatusText: PageLocator;
    protected readonly progressBar: PageLocator;
    /**
     * The header progress element, matched only while the app renders it
     * *indeterminate*. See `readTransferSnapshot` (e2e) for why its presence
     * has to invalidate the `value` attribute rather than just style it.
     */
    protected readonly progressBarIndeterminate: PageLocator;
    private readonly closeTransferManagerButton: PageLocator;
    private readonly minimizeTransferManagerButton: PageLocator;

    private readonly cancelAllTransfersButton: PageLocator;
    private readonly retryFailedTransfersButton: PageLocator;

    protected readonly transferManagerList: PageLocator;

    private completedTransfers: Set<string> = new Set();

    // -------------------------------------------------------------------------
    // Load-test constants (used by load-specific methods below)
    // -------------------------------------------------------------------------
    private static readonly LOAD_FAILED_ROW_STATUSES =
        /^(Failed|Upload Failed|Download Failed|Canceled|Skipped|Malware detected)$/;

    /** Every row of the transfer list. */
    protected get transferRows(): PageLocator {
        return this.transferManagerList.getByTestId(TransferRowTestId.row);
    }

    private readonly getTransferRowByName: (transferName: string) => PageLocator = (transferName: string) =>
        this.transferRows.filter({ hasText: transferName });

    // Alias for compatibility
    readonly getTransferRow = this.getTransferRowByName;

    private readonly getTransferRowButton: (transferName: string, button: TransferRowButtons) => PageLocator = (
        transferName: string,
        button: TransferRowButtons
    ) => this.getTransferRowByName(transferName).getByRole('button', { name: button, exact: false });

    constructor(driver: PageDriver) {
        this.driver = driver;
        this.transferManager = driver.actions.css(driver.root, '#transfer-manager');

        this.scrollContainer = driver.actions.css(this.transferManager, '.scrollbar-always-visible');

        this.transferManagerHeader = this.transferManager.getByTestId('drive-transfers-manager:header');
        this.transferManagerList = this.transferManager.getByTestId('drive-transfers-manager:list');

        this.headerPercentageText = this.transferManagerHeader.getByTestId('transfer-manager:header:progress-text');
        this.headerStatusText = this.transferManagerHeader.getByTestId('transfer-manager:header:status-text');
        this.progressBar = this.transferManagerHeader.getByRole('progressbar');
        this.progressBarIndeterminate = this.transferManagerHeader.getByTestId(
            'transfer-manager:header:progress-indeterminate'
        );

        this.closeTransferManagerButton = this.transferManagerHeader.getByTestId('drive-transfers-manager:close');
        this.minimizeTransferManagerButton = this.transferManagerHeader.getByTestId('drive-transfers-manager:minimize');

        this.cancelAllTransfersButton = this.transferManagerHeader.getByTestId(
            'drive-transfers-manager:header-controls-cancel'
        );
        this.retryFailedTransfersButton = this.transferManagerHeader.getByTestId(
            'drive-transfers-manager:header-controls-retry-failed'
        );
    }

    private getTransferRowData(transferName: string): TransferRowData {
        const transferRow = this.getTransferRowByName(transferName);
        const transferRowStatus = transferRow.getByTestId(TransferRowTestId.status);
        const transferRowData = transferRow.getByTestId(TransferRowTestId.transferredData);
        const transferRowCircleLoader = transferRow.getByTestId('circle-loader');

        return {
            transferRow,
            transferRowStatus,
            transferRowData,
            transferRowCircleLoader,
        };
    }

    async verifyTransferStatus(transferName: string, status: TransferStatus) {
        const transferData = this.getTransferRowData(transferName);
        // in case there are multiple same name transfers check the first one only
        if ((await this.driver.actions.count(transferData.transferRow)) > 1) {
            return this.driver.expect.text(transferData.transferRowStatus.first(), status, {
                message: `Transfer item "${transferName}" status should be "${status}"`,
                timeout: 2_000,
            });
        }
        await this.driver.expect.text(transferData.transferRowStatus, status, {
            message: `Transfer item "${transferName}" status should be "${status}"`,
            timeout: 2_000,
        });
    }

    /** A failed upload shows the reason next to its status, as "Upload Failed · Storage quota exceeded". */
    async verifyUploadFailed(transferName: string, reason: string) {
        await this.verifyTransferStatus(transferName, TransferStatus.uploadFailed);
        await this.driver.expect.text(this.getTransferRowData(transferName).transferRowData, reason, {
            message: `Transfer item "${transferName}" should show why it failed: "${reason}"`,
        });
    }

    /** The banner below the transfers when an upload failed for lack of space, with its upgrade button. */
    async verifyStorageFullBanner() {
        await this.driver.expect.visible(this.transferManagerList.getByText('Out of storage space'), {
            message: 'The storage full banner should be shown',
        });
        await this.driver.expect.visible(this.transferManagerList.getByRole('button', { name: 'Add storage' }), {
            message: 'The storage full banner should offer to add storage',
        });
    }

    async verifyReportButton(transferName: string) {
        await this.driver.expect.count(
            this.getTransferRow(transferName).getByRole('button').filter({ hasText: /^$/ }),
            1,
            {
                message: 'Report button should be attached',
            }
        );
    }

    async waitForCircleLoaderHidden() {
        await this.driver.expect.hidden(this.transferManager.getByTestId('circle-loader').first(), {
            message: 'Transfer manager loading state should finish',
        });
    }

    async verifyHeaderText(expectedText: string, timeout = 1_000) {
        await this.driver.expect.text(this.headerStatusText, expectedText, {
            message: `Transfer manager should have "${expectedText}" in the header`,
            timeout,
        });
    }

    async verifyHeaderPercentageText(expectedNumberOfFiles: number) {
        const text = await this.driver.actions.textContent(this.headerPercentageText);
        await this.driver.expect.text(
            this.headerPercentageText,
            `${expectedNumberOfFiles} of ${expectedNumberOfFiles} transfers completed`
        );

        return text?.split(' ')[0];
    }

    /**
     * Reads the "{completed} of {total} transfers completed" header without
     * asserting, so callers can compute how many transfers fell short of the
     * expected count (e.g. to report failed transfers as a metric). Returns
     * zeroes when the header text can't be parsed.
     */
    async getTransfersProgress(): Promise<{ completed: number; total: number }> {
        const text = (await this.driver.actions.textContent(this.headerPercentageText)) ?? '';
        const match = text.match(/(\d+)\s+of\s+(\d+)/);
        return {
            completed: match ? Number(match[1]) : 0,
            total: match ? Number(match[2]) : 0,
        };
    }

    async clickTransferRowAction(transferName: string, action: TransferRowButtons) {
        if (action === 'report') {
            return this.getTransferRow(transferName).getByRole('button').filter({ hasText: /^$/ }).click();
        }
        await this.getTransferRowButton(transferName, action).click();
    }

    /**
     * Wait until the transfer row is preparing or downloading so cancel is still valid.
     * Avoids racing past completion on fast CI (e.g. folder zip finishing before the next line).
     */
    async waitUntilTransferRowInProgress(transferName: string, timeout = 20_000) {
        const { transferRowStatus } = this.getTransferRowData(transferName);
        await this.driver.expect.text(
            transferRowStatus,
            new RegExp(`^(${TransferStatus.preparing}|${TransferStatus.downloading})$`),
            { message: `Transfer "${transferName}" should be in progress before cancel`, timeout }
        );
    }

    async clickTransferRowCancel(transferName: string) {
        const row = this.getTransferRowByName(transferName);
        await scrollIntoViewHelper(this.driver, row, this.scrollContainer, async () => {
            await this.driver.actions.forceClick(row.getByTestId('drive-transfers-manager:item-controls-cancel'), {
                timeout: 5000,
            });
        });
    }

    async cancelAllTransfers() {
        await this.cancelAllTransfersButton.click();
    }

    async retryFailedTransfers() {
        await this.retryFailedTransfersButton.click();
    }

    async close() {
        await this.closeTransferManagerButton.click();
    }

    private async transferListVisible(visible: boolean) {
        const options = {
            message: `Transfer manager list should be ${visible ? 'visible' : 'hidden'}`,
            timeout: 1_000,
        };
        await (visible
            ? this.driver.expect.visible(this.transferManagerList, options)
            : this.driver.expect.hidden(this.transferManagerList, options));
    }

    async minimize() {
        await this.transferListVisible(true);
        await this.minimizeTransferManagerButton.click();
        await this.transferListVisible(false);
    }

    async maximize() {
        await this.transferListVisible(false);
        await this.minimizeTransferManagerButton.click();
        await this.transferListVisible(true);
    }

    async verifyTransferManagerVisible(visible: boolean, timeout = 1_000) {
        const options = {
            message: `Transfer manager should be ${visible ? 'visible' : 'not present'}`,
            timeout,
        };
        await (visible
            ? this.driver.expect.visible(this.transferManager, options)
            : this.driver.expect.hidden(this.transferManager, options));
    }

    /**
     * Duplicate names handling.
     * @param name
     * @param timeout
     */
    async waitForTransferNameChange(name: string, timeout?: number) {
        const itemRow = this.getTransferRow(name);
        await scrollIntoViewHelper(this.driver, itemRow, this.scrollContainer, async () => {
            await this.driver.expect.visible(itemRow, { message: `Transfer should be visible`, timeout });
        });
    }

    async verifyTransfersExist({
        exists = true,
        expectedFileNames = [],
    }: {
        exists?: boolean;
        expectedFileNames?: string[];
    }) {
        for (const name of expectedFileNames) {
            const itemRow = this.getTransferRow(name);
            let rowVerified = false;

            // The action callback fires on every scroll step, including before
            // any scrolling. In a virtual list the row may not be in the DOM
            // yet, so we must skip the assertion until the row is actually visible.
            await scrollIntoViewHelper(this.driver, itemRow, this.scrollContainer, async () => {
                if (!(await this.driver.actions.isVisible(itemRow))) {
                    return;
                }
                const message = `Transfer should be ${exists ? 'present' : 'dismissed'}`;
                await (exists
                    ? this.driver.expect.visible(itemRow, { message })
                    : this.driver.expect.hidden(itemRow, { message }));
                await this.driver.expect.hidden(itemRow.getByTestId('circle-loader'), {
                    message: `Transfer row circle loader should be hidden once finished`,
                    timeout: 5000,
                });
                rowVerified = true;
            });

            if (!rowVerified) {
                throw new Error(
                    `Transfer row for "${name}" was not found after scrolling through the entire transfer list`
                );
            }
        }
    }

    getTimeOutForTransfers(...files: { size: number; hasChildren?: boolean; expectFailure?: boolean }[]) {
        const BASE_TIMEOUT_MS = 20_000;
        const DOWNLOAD_SPEED_BYTES_PER_SEC = files.some((file) => file.hasChildren) ? 5_120 : 12_500_000;

        // For tests that expect failures (especially throttling scenarios with retries),
        // we need significantly more time as they may retry multiple times with delays
        const FAILURE_TIMEOUT_MULTIPLIER = 5;
        const expectsFailure = files.some((file) => file.expectFailure);

        // Different max timeouts based on file size.
        //
        // Regular files: 20-minute cap is sufficient.
        //
        // Very large files (>= 900 MB): CI upload speeds average ~7 MB/s, which is
        // significantly slower than the 12.5 MB/s formula assumption. The 2.0x
        // bufferMultiplier compensates for this gap. Observed data points:
        //
        //   File size │ Formula (12.5 MB/s × 2) │ Observed on CI   │ Margin
        //   ──────────┼─────────────────────────┼──────────────────┼────────
        //   ~31 GB    │  ~88 min                │  ~73 min @7 MB/s │  +20%
        //   ~75 GB    │  ~214 min               │  ~175 min @7 MB/s│  +22%
        //
        // The cap is set to 6 hours so it never silently clips the formula result
        // for files up to ~135 GB at 7 MB/s (the formula's 2x buffer stays below
        // the cap well into that range).
        const hasVeryLargeFiles = files.some((file) => file.size >= VERY_LARGE_FILE_THRESHOLD_BYTES);
        const MAX_TIMEOUT_MS = hasVeryLargeFiles ? 6 * 60 * 60 * 1000 : 20 * 60 * 1000; // 6h or 20min

        return files.reduce((totalTimeout, { size }) => {
            const expectedDownloadTimeMs = Math.ceil(size / DOWNLOAD_SPEED_BYTES_PER_SEC) * 1000;

            // For large files, add buffer to account for encryption, network overhead, and variability
            // (files larger than 100MB need extra time for overhead)
            const isLargeFile = size >= LARGE_FILE_THRESHOLD_BYTES;
            const isVeryLargeFile = size >= VERY_LARGE_FILE_THRESHOLD_BYTES;

            // Very large files (>= 5GB) need more buffer due to sustained I/O overhead
            let bufferMultiplier = 1.0;
            if (isVeryLargeFile) {
                bufferMultiplier = 2.0;
            } else if (isLargeFile) {
                bufferMultiplier = 1.5;
            }

            const timeWithBuffer = expectedDownloadTimeMs * bufferMultiplier;
            const baseTimeoutAdjustment = isLargeFile ? 30_000 : BASE_TIMEOUT_MS;

            const baseTimeout = Math.min(timeWithBuffer + baseTimeoutAdjustment, MAX_TIMEOUT_MS);
            const timeout = expectsFailure ? baseTimeout * FAILURE_TIMEOUT_MULTIPLIER : baseTimeout;
            return totalTimeout + timeout;
        }, 0);
    }

    async verifyZipTransfer({ isZip, isFolder }: { isZip: boolean; isFolder?: boolean }) {
        const allTextContents = await this.driver.actions.allTextContents(
            this.transferManagerList.getByTestId(TransferRowTestId.name)
        );

        for (const fileName of allTextContents) {
            if (isZip) {
                this.verifyZipDownload(fileName, { isFolder });
                return;
            }

            this.assertZipDownload(fileName, false);
        }
    }

    verifyZipDownload(downloadName: string, { isFolder }: { isFolder?: boolean } = {}) {
        if (isFolder) {
            if (!downloadName.includes('.zip')) {
                throw new Error(`Download name "${downloadName}" should contain ".zip"`);
            }
            return;
        }
        this.assertZipDownload(downloadName, true);
    }

    protected assertZipDownload(downloadName: string, contains: boolean) {
        const today = new Date();
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);

        const zipNameToday = `Proton Drive Download - ${formatDay(today)}`;
        const zipNameYesterday = `Proton Drive Download - ${formatDay(yesterday)}`;
        const zipExt = '.zip';

        if (contains) {
            const hasValidDate = downloadName.includes(zipNameToday) || downloadName.includes(zipNameYesterday);
            if (!hasValidDate) {
                throw new Error(
                    `Download name "${downloadName}" should contain today's or yesterday's date (timezone tolerance)`
                );
            }
            if (!downloadName.includes(zipExt)) {
                throw new Error(`Download name "${downloadName}" should contain "${zipExt}"`);
            }
            return;
        }

        for (const unexpected of [zipNameToday, zipNameYesterday, zipExt]) {
            if (downloadName.includes(unexpected)) {
                throw new Error(`Download name "${downloadName}" should not contain "${unexpected}"`);
            }
        }
    }

    /**
     * Reset internal state tracking
     * Call this between tests if needed to ensure clean state
     */
    private resetState() {
        this.completedTransfers.clear();
    }

    async waitUntilAllTransfersCompleted(
        ...files: {
            name: string;
            size: number;
            hasChildren?: boolean;
            expectFailure?: boolean;
        }[]
    ) {
        this.resetState();

        let allFilesTimeout = this.getTimeOutForTransfers(...files);

        if (files.some((f) => f.hasChildren)) {
            allFilesTimeout = Math.ceil(allFilesTimeout * 1.1);
        }

        await this.driver.actions.step(
            `Wait for ${files.length} transfer(s): ${files.map((f) => f.name).join(', ')}`,
            async () => {
                const expectedFailure = files.some((file) => file.expectFailure);

                const firstRowName = await this.getLocatorText(
                    this.transferManagerList.getByTestId(TransferRowTestId.name).nth(0)
                );
                const isZipDownload = firstRowName.endsWith('.zip');

                if (isZipDownload || files.length === 1) {
                    const transferName = isZipDownload ? firstRowName : files[0].name;
                    const totalSize = files.reduce((sum, f) => sum + f.size, 0);

                    await Promise.all([
                        this.verifySingleTransfer(transferName, allFilesTimeout, totalSize, expectedFailure),
                        this.verifyProgressBar(allFilesTimeout, expectedFailure),
                    ]);
                } else {
                    await Promise.all([
                        this.verifyMultipleTransfers(allFilesTimeout, ...files),
                        this.verifyProgressBar(allFilesTimeout, expectedFailure),
                    ]);
                }
            }
        );
    }

    private async getLocatorText(locator: PageLocator) {
        const text = await this.driver.actions.textContent(locator);
        if (text === null) {
            throw new Error('Locator should provide defined text');
        }
        return text;
    }

    private async getProgressBarValues(value: 'max' | 'current') {
        const progressBarValue = await this.driver.actions.getAttribute(
            this.progressBar,
            value === 'current' ? 'value' : value
        );
        if (progressBarValue === null) {
            throw new Error('Progress value text should not be null');
        }

        return parseInt(progressBarValue);
    }

    private async verifyProgressBar(timeout: number, expectFailure?: boolean) {
        if (expectFailure) {
            return;
        }

        const maxValue = await this.getProgressBarValues('max');

        // Retries until it passes, as Playwright's `expect(...).toPass({ intervals: [500, 1000, 2000], timeout })`.
        const intervals = [500, 1000, 2000];
        const deadline = Date.now() + timeout;
        for (let attempt = 0; ; attempt++) {
            try {
                const currentValue = await this.getProgressBarValues('current');

                const calculatePercentage = parseInt(((currentValue / maxValue) * 100).toFixed(0));
                const percentageString = await this.getLocatorText(this.headerPercentageText);

                if (percentageString.includes('%')) {
                    const percentage = parseInt(percentageString.split(' ')[0].split('%')[0]);
                    if (calculatePercentage !== percentage) {
                        throw new Error(
                            `Current percentage should match displayed percentage: expected ${percentage}, got ${calculatePercentage}`
                        );
                    }
                }

                if (currentValue !== maxValue) {
                    throw new Error(`Progress bar should be complete: expected ${maxValue}, got ${currentValue}`);
                }
                return;
            } catch (error) {
                const interval = intervals[Math.min(attempt, intervals.length - 1)];
                if (Date.now() + interval > deadline) {
                    throw new Error(`Progress bar should complete: ${error instanceof Error ? error.message : error}`);
                }
                await wait(interval);
            }
        }
    }

    private async ensureTransferRowVisible(transferName: string, rowData: TransferRowData) {
        if (!(await this.driver.actions.isVisible(rowData.transferRow))) {
            await scrollIntoViewHelper(this.driver, rowData.transferRow, this.scrollContainer);
            await this.driver.expect.visible(rowData.transferRow, {
                message: `Transfer row "${transferName}" should be visible after scrolling`,
            });
        }
    }

    private async verifySingleTransfer(
        transferName: string,
        timeout: number,
        fileSize: number,
        expectedFailure?: boolean
    ) {
        const TERMINAL_FAILURE_STATUSES = /Upload Failed|Download Failed|Failed|Canceled|Skipped|Malware detected/;
        const EXPECTED_DONE_STATUSES = expectedFailure
            ? /Upload Failed|Download Failed|Skipped|Already in your library|Canceled/
            : /Uploaded|Downloaded/;
        const MAX_UNREACHABLE_POLLS = 5;
        const STALL_TIMEOUT_MS = fileSize >= VERY_LARGE_FILE_THRESHOLD_BYTES ? 180_000 : 30_000;
        // Separate timeout for the post-100% assembly phase (browser writes/flushes
        // the decrypted file to disk).  For very large files this can take tens of
        // minutes on CI.  "Preparing" during assembly must NOT reset the transfer-phase
        // stall timer - that causes an infinite loop where the while condition is
        // always true even though nothing is progressing.
        const ASSEMBLY_STALL_TIMEOUT_MS = 45 * 60 * 1000;
        const pollIntervals = [500, 1000, 2000];

        const startTime = Date.now();
        let attempt = 0;
        let consecutiveUnreachable = 0;
        let lastProgressBytes = -1;
        let lastProgressTime = Date.now();
        // Set when bytes first reach max; switches the loop from stall-based
        // to assembly-phase time-based termination.
        let atMaxBytesTime: number | null = null;

        while (
            (atMaxBytesTime === null
                ? Date.now() - lastProgressTime < STALL_TIMEOUT_MS
                : Date.now() - atMaxBytesTime < ASSEMBLY_STALL_TIMEOUT_MS) &&
            Date.now() - startTime < timeout
        ) {
            const rowData = this.getTransferRowData(transferName);
            let statusText: string | null = null;

            try {
                await this.ensureTransferRowVisible(transferName, rowData);
                statusText = await this.driver.actions.textContent(rowData.transferRowStatus);
            } catch {
                consecutiveUnreachable++;

                if (consecutiveUnreachable >= MAX_UNREACHABLE_POLLS) {
                    await this.driver.expect.visible(rowData.transferRow, {
                        message: `Transfer "${transferName}" row not reachable after ${consecutiveUnreachable} consecutive polls`,
                        timeout: 2_000,
                    });
                }

                const interval = pollIntervals[Math.min(attempt++, pollIntervals.length - 1)];
                await wait(interval);
                continue;
            }

            consecutiveUnreachable = 0;

            // Use the text check so the runner retries through brief transitional "" states
            // before concluding the transfer is not yet done.
            const isCompleted = await this.driver.expect
                .text(rowData.transferRowStatus, EXPECTED_DONE_STATUSES, { timeout: 1_000 })
                .then(() => true)
                .catch(() => false);

            if (isCompleted) {
                this.completedTransfers.add(transferName);
                return;
            }

            // Re-read status after the text check settled to check for unexpected failures.
            statusText = await this.driver.actions.textContent(rowData.transferRowStatus).catch(() => null);

            if (!expectedFailure && statusText?.match(TERMINAL_FAILURE_STATUSES)) {
                await this.driver.expect.text(rowData.transferRowStatus, EXPECTED_DONE_STATUSES, {
                    message: `Transfer "${transferName}" failed unexpectedly`,
                    timeout: 2_000,
                });
            }

            // Only reset the stall timer for explicitly queued states, and only
            // before any bytes have been observed (lastProgressBytes < 0).
            //
            // Once bytes have been seen, "Preparing" must NOT reset lastProgressTime.
            // At 100% the row enters an assembly phase (browser writing the file to
            // disk) where the status stays "Preparing" indefinitely.  Resetting the
            // stall timer there creates an infinite loop: the while condition is
            // always true because lastProgressTime is refreshed on every tick, so
            // the loop runs until the overall test timeout (1+ hours).
            //
            // Using lastProgressBytes < 0 (never seen any bytes) is more robust than
            // checking atMaxBytesTime === null, because atMaxBytesTime is only set
            // when transferRowData is visible - at 100% the data element is often
            // gone, so atMaxBytesTime may never be set even though assembly is running.
            const isQueued = !!statusText?.match(/Waiting|Preparing/);
            if (isQueued && lastProgressBytes < 0) {
                lastProgressTime = Date.now();
            }

            try {
                if (await this.driver.actions.isVisible(rowData.transferRowData)) {
                    const data = await this.getLocatorText(rowData.transferRowData);
                    const { currentTransferBytes, maxValueBytes } = this.handleTransferDataInBytes(data);

                    if (currentTransferBytes > maxValueBytes) {
                        throw new Error(`Transfer "${transferName}" current bytes should not exceed total`);
                    }

                    if (currentTransferBytes !== lastProgressBytes) {
                        lastProgressBytes = currentTransferBytes;
                        lastProgressTime = Date.now();
                    }

                    if (atMaxBytesTime === null && currentTransferBytes > 0 && currentTransferBytes >= maxValueBytes) {
                        atMaxBytesTime = Date.now();
                        // oxlint-disable-next-line no-console -- progress trace of very long e2e transfers
                        console.log(
                            `[TransferManager] "${transferName}" bytes reached max ` +
                                `(${currentTransferBytes} / ${maxValueBytes} B) - entering assembly phase. ` +
                                `Row status: "${statusText}". ` +
                                `Waiting up to ${ASSEMBLY_STALL_TIMEOUT_MS / 60_000} min for "Downloaded".`
                        );
                    }
                }
            } catch {
                // Progress data may not be available yet
            }

            const interval = pollIntervals[Math.min(attempt++, pollIntervals.length - 1)];
            await wait(interval);
        }

        const rowData = this.getTransferRowData(transferName);
        const elapsedMs = Date.now() - startTime;
        const stalledMs = Date.now() - lastProgressTime;
        const assemblyElapsedMs = atMaxBytesTime !== null ? Date.now() - atMaxBytesTime : 0;

        let reason: string;
        if (atMaxBytesTime !== null && assemblyElapsedMs >= ASSEMBLY_STALL_TIMEOUT_MS) {
            reason =
                `assembly phase exceeded ${Math.round(assemblyElapsedMs / 60_000)} min after bytes reached max - ` +
                `the browser received all data but never reported "Downloaded". ` +
                `Check for a silent failure in the file-save/flush step.`;
        } else if (stalledMs >= STALL_TIMEOUT_MS) {
            reason = `stalled for ${Math.round(stalledMs / 1000)}s at ${lastProgressBytes} bytes`;
        } else {
            reason = `timed out after ${Math.round(elapsedMs / 1000)}s`;
        }

        await this.driver.expect.text(rowData.transferRowStatus, EXPECTED_DONE_STATUSES, {
            message: `Transfer "${transferName}" ${reason}`,
            timeout: 2_000,
        });
    }

    private async verifyMultipleTransfers(
        totalTimeout: number,
        ...files: {
            name: string;
            size: number;
            hasChildren?: boolean;
            expectFailure?: boolean;
        }[]
    ) {
        // Polling individual rows in parallel is unreliable when the transfer manager
        // uses virtual scrolling: rows outside the viewport are removed from the DOM,
        // so any direct DOM query on them throws until they are scrolled into view.
        // Scrolling concurrently for many rows causes contention in the same scroll
        // container, making the problem worse.
        //
        // Instead we use the transfer manager header as the authoritative "all done"
        // signal - it is always in the DOM - and only query individual rows afterwards,
        // sequentially, so scroll operations never conflict.
        const hasExpectedFailures = files.some((f) => f.expectFailure);
        const TERMINAL_HEADER = hasExpectedFailures ? /Done|Some items failed/ : TransferStatus.done;

        await this.driver.expect.text(this.headerStatusText, TERMINAL_HEADER, {
            message: 'Transfer manager header should reach terminal state before verifying individual rows',
            timeout: totalTimeout,
        });

        for (const file of files) {
            await this.driver.actions.step(`Verify transfer: ${file.name}`, async () => {
                const EXPECTED_DONE_STATUSES = file.expectFailure
                    ? /Upload Failed|Download Failed|Skipped|Already in your library|Canceled/
                    : /Uploaded|Downloaded/;
                const rowData = this.getTransferRowData(file.name);
                let rowVerified = false;

                // Pass the assertion as the action callback so it executes while the
                // row is guaranteed to be in the DOM. scrollIntoViewHelper is designed
                // for virtualized lists where rows outside the viewport are removed from
                // the DOM; asserting after the helper returns is too late because the
                // virtual list can reclaim the node before the runner re-evaluates the
                // locator.
                await scrollIntoViewHelper(this.driver, rowData.transferRow, this.scrollContainer, async () => {
                    if (!(await this.driver.actions.isVisible(rowData.transferRow))) {
                        return;
                    }
                    await this.driver.expect.text(rowData.transferRowStatus, EXPECTED_DONE_STATUSES, {
                        message: `Transfer "${file.name}" should be in expected final state`,
                        timeout: 2_000,
                    });
                    rowVerified = true;
                });

                if (!rowVerified) {
                    throw new Error(`Transfer row for "${file.name}" was not found in the transfer manager list`);
                }
            });
        }
    }

    /**
     * Bytes in a transfer size text: the part before the slash of `"12.3 GB / 78 GB"`, or the bare `"12.3 GB"` when the
     * total is unknown. Null when it cannot be read.
     */
    protected parseTransferredBytes(text: string | null): number | null {
        const current = text?.split('/')[0]?.trim();
        if (!current) {
            return null;
        }
        const [numberPart, unitPart] = current.split(/\s+/);
        const unit = unitPart === 'bytes' || unitPart === 'byte' ? 'B' : unitPart;
        const bytes = unit ? toBytes(parseFloat(numberPart), unit) : NaN;
        return Number.isFinite(bytes) ? bytes : null;
    }

    private parseTransferredSizeInBytes(transferData: string) {
        const bytes = this.parseTransferredBytes(transferData);
        if (bytes === null) {
            throw new Error(`Transfer size should be a number and a unit: "${transferData}"`);
        }
        return bytes;
    }

    private handleTransferDataInBytes(transferData: string) {
        const splitBaseData = transferData.split('/', 2);
        const currentTransferred = splitBaseData[0];
        const maxValue = splitBaseData[1];

        if (currentTransferred === undefined) {
            throw new Error('Current transferred value should be defined');
        }
        if (maxValue === undefined) {
            throw new Error('Max value of transfer should be defined');
        }
        const currentTransferBytes = this.parseTransferredSizeInBytes(currentTransferred);
        const maxValueBytes = this.parseTransferredSizeInBytes(maxValue);

        return {
            maxValueBytes,
            currentTransferBytes,
        };
    }

    // =========================================================================
    // Load-test specific methods
    //
    // These methods target very large / long-running transfers (multi-GB,
    // multi-hour, bulk-file scenarios). They are intended for load tests only
    // and should not be used in regular feature tests. The ones that need
    // Playwright's browser control (file chooser, downloads, crash events,
    // report attachments) are in the e2e subclass.
    // =========================================================================

    /**
     * Counts transfer rows whose status text matches a terminal-failure pattern
     * (e.g. "Failed", "Canceled", "Malware detected"). Used to derive an
     * accurate `filesWithErrors` value for Prometheus when the transfer-manager
     * header reports a partial failure such as "Some items failed".
     */
    async countFailedTransfers(): Promise<number> {
        return this.driver.actions.count(
            this.driver.actions.has(
                this.transferRows,
                this.driver.root
                    .getByTestId(TransferRowTestId.status)
                    .filter({ hasText: TransferManager.LOAD_FAILED_ROW_STATUSES })
            )
        );
    }

    /**
     * Wait for a single large-file download to complete.
     *
     * Downloads may not show byte-level progress in the transfer-manager UI,
     * so row-level completion is asserted first via
     * {@link waitUntilAllTransfersCompleted}, then the header is verified to
     * have reached a terminal state.
     */
    async waitForLargeDownload({
        fileName,
        fileSize,
        timeoutOverride,
    }: {
        fileName: string;
        fileSize: number;
        timeoutOverride?: number;
    }): Promise<void> {
        const timeout = timeoutOverride ?? this.getTimeOutForTransfers({ size: fileSize });

        await this.waitUntilAllTransfersCompleted({ name: fileName, size: fileSize });

        await this.driver.actions.step('Verify download header reached terminal state', async () => {
            await this.driver.expect.text(this.headerStatusText, /^(Done|Finished|Downloaded)$/, {
                message: 'Transfer manager header should report a terminal download state',
                timeout,
            });
        });
    }
}
