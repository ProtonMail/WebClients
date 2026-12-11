import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import MiddleEllipsis from '@proton/components/components/ellipsis/MiddleEllipsis';

import { createHappyDomPageDriver } from '../../happyDomPageDriver';
import { FileBrowser } from './FileBrowser';

const driver = createHappyDomPageDriver();
const fileBrowser = new FileBrowser(driver);

// A row as the Drive explorer renders it: the name in a `MiddleEllipsis`, which has no `aria-label`.
const Row = ({ name, splitOnlyTooLong }: { name: string; splitOnlyTooLong?: boolean }) => (
    <tr>
        <td data-testid="column-name">
            <MiddleEllipsis
                text={name}
                displayTitle={false}
                data-testid="name-cell"
                splitOnlyTooLong={splitOnlyTooLong}
            />
        </td>
    </tr>
);

describe('FileBrowser', () => {
    it('finds a row by the whole name of the item', async () => {
        render(
            <table>
                <tbody>
                    {/* Split in two parts, like a name too long for the column. */}
                    <Row name="report.pdf" />
                    <Row name="report.pdf.bak" splitOnlyTooLong />
                </tbody>
            </table>
        );

        expect(await driver.actions.count(await fileBrowser.getItem('report.pdf'))).toBe(1);
        expect(await driver.actions.count(await fileBrowser.getItem('report.pdf.bak'))).toBe(1);
        expect(await driver.actions.count(await fileBrowser.getItem('report'))).toBe(0);
    });

    it('finds a device row by the label of its name', async () => {
        render(
            <table>
                <tbody>
                    <tr>
                        <td data-testid="column-name">
                            <span aria-label="My laptop">
                                <span className="sr-only">Computer</span>My laptop
                            </span>
                        </td>
                    </tr>
                </tbody>
            </table>
        );

        expect(await driver.actions.count(await fileBrowser.getItem('My laptop'))).toBe(1);
    });
});
