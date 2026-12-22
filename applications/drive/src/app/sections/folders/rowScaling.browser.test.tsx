import { afterEach, describe, expect } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import type { FakeVolumeConfig } from '@proton/drive/modules/testing';
import type { FileBrowser, Toolbar } from '@proton/drive/modules/testing/pageObjects';
import { FileBrowserLayout, ToolbarButtons } from '@proton/drive/modules/testing/pageObjects';
import { rootFontSize } from '@proton/shared/lib/helpers/dom';

import { driveTest as test } from '../../utils/tests/driveTest';

// Same data as tests/drive/features/row-scaling.test.ts (quark's predefinedFiles.pdf and protonLogoImage).
const FOLDER_COUNT = 40;
const ITEM_COUNT = FOLDER_COUNT + 2;
// Must match `defaultConfig.itemHeightRem` of DriveExplorer
const ROW_HEIGHT_REM = 2.75;
// Sub-pixel rounding and the 1px cell border
const TOLERANCE_PX = 1.5;

const volumeConfig: FakeVolumeConfig = {
    pdf: { name: 'presentation.pdf', mime: 'application/pdf' },
    image: { name: 'image.jpg', mime: 'image/jpeg' },
    ...Object.fromEntries(
        Array.from({ length: FOLDER_COUNT }, (_, i) => [
            `folder${i}`,
            { name: `folder-${String(i).padStart(2, '0')}`, children: {} },
        ])
    ),
};

// Same properties ThemeProvider writes on <html> for the appearance font settings
const setAppearance = ({ fontSize, fontFamily }: { fontSize: number; fontFamily?: string }) => {
    const html = document.documentElement;
    html.style.setProperty('--setting-font-size', `${fontSize}`);
    if (fontFamily) {
        html.style.setProperty('--setting-font-family', fontFamily);
    } else {
        html.style.removeProperty('--setting-font-family');
    }
};

const expectScaledRows = async (fileBrowser: FileBrowser) => {
    // Let the virtualizer's ResizeObserver re-measure the rows
    await expect
        .poll(async () => {
            const [rootFontSize, rows] = await Promise.all([
                fileBrowser.getRootFontSize(),
                fileBrowser.getRowsGeometry(),
            ]);
            return (
                rows.length > 0 &&
                rows.every((row) => Math.abs(row.height - ROW_HEIGHT_REM * rootFontSize) <= TOLERANCE_PX)
            );
        })
        .toBe(true);

    const rows = await fileBrowser.getRowsGeometry();

    // Every row has the same height
    const heights = rows.map((row) => row.height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);

    for (const row of rows) {
        // No cell content is cut off by the row
        expect(row.clippedCells).toBe(0);
        // Row affordances stay vertically centred
        expect(Math.abs(row.checkboxCenter - row.center)).toBeLessThanOrEqual(TOLERANCE_PX);
        expect(Math.abs(row.iconCenter - row.center)).toBeLessThanOrEqual(TOLERANCE_PX);
    }
};

// As the e2e `beforeEach`: My files is loaded.
const openMyFiles = async (toolbar: Toolbar, fileBrowser: FileBrowser) => {
    await toolbar.verifySingleButtonState({ button: ToolbarButtons.createNewFolder, visible: true });
    await fileBrowser.waitToFinishLoading();
};

// The list, as the e2e `fileBrowser.scrollContainer`.
const scrollContainer = () => page.getByTestId('drive-explorer-scroll');

describe('file browser rows scale with the font size', () => {
    test.scoped({ volumeConfig });

    // The e2e test gets a new page for each test: back to the default appearance.
    afterEach(() => {
        document.documentElement.style.removeProperty('--setting-font-size');
        document.documentElement.style.removeProperty('--setting-font-family');
        rootFontSize(true);
    });

    // 14 is the default, 12 and 16 are the steps around it, 18 is the largest setting
    for (const fontSize of [12, 14, 16, 18]) {
        // Same check as e2e row-scaling.test.ts "should scale rows at font size ${fontSize}".
        test(`should scale rows at font size ${fontSize}`, async ({ toolbar, fileBrowser }) => {
            await openMyFiles(toolbar, fileBrowser);

            setAppearance({ fontSize });
            await expectScaledRows(fileBrowser);
        });
    }

    // Same check as e2e row-scaling.test.ts "should scale rows with Atkinson Hyperlegible at 15".
    test('should scale rows with Atkinson Hyperlegible at 15', async ({ toolbar, fileBrowser }) => {
        await openMyFiles(toolbar, fileBrowser);

        setAppearance({ fontSize: 15, fontFamily: "'Atkinson Hyperlegible', sans-serif" });
        await expectScaledRows(fileBrowser);
    });

    // Same check as e2e row-scaling.test.ts "should grow rows proportionally with the root font size".
    test('should grow rows proportionally with the root font size', async ({ toolbar, fileBrowser }) => {
        await openMyFiles(toolbar, fileBrowser);

        setAppearance({ fontSize: 14 });
        await expectScaledRows(fileBrowser);
        const smallRootFontSize = await fileBrowser.getRootFontSize();
        const [smallRow] = await fileBrowser.getRowsGeometry();

        setAppearance({ fontSize: 18 });
        await expectScaledRows(fileBrowser);
        const largeRootFontSize = await fileBrowser.getRootFontSize();
        const [largeRow] = await fileBrowser.getRowsGeometry();

        expect(largeRow.height / smallRow.height).toBeCloseTo(largeRootFontSize / smallRootFontSize, 1);
    });

    // The default size checks a long list, 18 also checks a root size changed after load
    for (const fontSize of [14, 18]) {
        // Same check as e2e row-scaling.test.ts "should scroll the last row into view on End at font size ${fontSize}".
        test(`should scroll the last row into view on End at font size ${fontSize}`, async ({
            toolbar,
            fileBrowser,
        }) => {
            await openMyFiles(toolbar, fileBrowser);

            setAppearance({ fontSize });
            await expectScaledRows(fileBrowser);

            await fileBrowser.focusFirstItem();
            await userEvent.keyboard('{End}');

            // End scrolls the list to its end, so the last rendered row is the last item
            const lastRow = scrollContainer().getByTestId('drive-explorer-row').last();
            await expect.element(lastRow).toHaveAttribute('data-index', `${ITEM_COUNT - 1}`);
            await expect.element(lastRow.getByTestId('item-a11y-activator')).toHaveFocus();
            // Fully inside the list, give or take a sub-pixel border
            await expect.element(lastRow).toBeInViewport({ ratio: 0.95 });
        });
    }

    // Same check as e2e row-scaling.test.ts "should scroll the last item into view on End in grid view".
    test('should scroll the last item into view on End in grid view', async ({ toolbar, fileBrowser }) => {
        await openMyFiles(toolbar, fileBrowser);

        await toolbar.switchLayout(FileBrowserLayout.Grid);
        const items = scrollContainer().getByTestId('grid-item');
        await expect.element(items.first()).toBeVisible();
        const grid = await scrollContainer().findElement();
        const sidebar = await page
            .getByRole('complementary')
            .filter({ has: page.getByRole('navigation', { name: 'Main' }) })
            .findElement();

        const initialSize = await fileBrowser.getRootFontSize();
        setAppearance({ fontSize: 18 });
        // Refresh the cached size as ThemeInjector does when the setting changes.
        const fontSize = rootFontSize(true);
        expect(fontSize).toBeGreaterThan(initialSize);
        await Promise.all(sidebar.getAnimations().map((animation) => animation.finished));

        const target = 13.5 * fontSize;
        // The grid picks the cell width closest to 13.5rem, rounding the column count up or down.
        await expect
            .poll(() => {
                const width = grid.clientWidth;
                const columns = Math.max(1, Math.floor(width / target));
                const wider = width / columns;
                const narrower = width / (columns + 1);
                const cellWidth = wider - target <= target - narrower ? wider : narrower;
                const expectedHeight = cellWidth * (12.25 / 13.5);
                return Math.abs(items.first().element().getBoundingClientRect().height - expectedHeight);
            })
            .toBeLessThan(1);

        const firstButton = items.first().getByTestId('item-a11y-activator');
        (await firstButton.findElement()).focus();
        await expect.element(firstButton).toHaveFocus();
        await userEvent.keyboard('{End}');

        // Folders sort first, followed by image.jpg and presentation.pdf.
        const lastItem = items.last();
        await expect.element(lastItem).toHaveAttribute('data-drive-explorer-item-uid', 'volume~pdf');
        await expect.element(lastItem.getByTestId('item-a11y-activator')).toHaveFocus();
        await expect.element(lastItem).toBeInViewport({ ratio: 0.95 });
    });
});
