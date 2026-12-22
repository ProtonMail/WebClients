import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MiddleEllipsis } from '@proton/atoms/MiddleEllipsis/MiddleEllipsis';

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
    it.each([
        { origin: undefined, allowLocal: false },
        { origin: 'http://localhost:5173', allowLocal: true },
        { origin: 'http://drive.example', allowLocal: false },
    ])('checks thumbnail blobs with Vitest browser origin $origin', async ({ origin, allowLocal }) => {
        const attribute = vi.fn<typeof driver.expect.attribute>().mockResolvedValue(undefined);
        const browser = new FileBrowser({
            ...driver,
            vitestBrowserOrigin: origin,
            expect: { ...driver.expect, attribute },
        });
        const thumbnail = driver.root.getByTestId('thumbnail');
        await browser.verifyThumbnail(thumbnail);

        const [[locator, name, pattern]] = attribute.mock.calls;
        expect(locator).toBe(thumbnail);
        expect(name).toBe('src');
        expect('blob:https://drive.example/photo').toMatch(pattern);
        expect('blob:http://drive.example/photo').not.toMatch(pattern);
        expect('blob:http://localhost:51730/photo').not.toMatch(pattern);
        expect(new RegExp(pattern).test('blob:http://localhost:5173/photo')).toBe(allowLocal);
    });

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
