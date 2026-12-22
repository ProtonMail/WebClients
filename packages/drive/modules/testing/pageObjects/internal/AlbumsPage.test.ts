import { expect, it, vi } from 'vitest';

import { createHappyDomPageDriver } from '../../happyDomPageDriver';
import { AlbumsPage } from './AlbumsPage';
import { Notifications } from './Notifications';

it.each([
    { origin: undefined, allowUnhashed: false },
    { origin: 'http://localhost:5173', allowUnhashed: true },
])('checks the empty album image with Vitest browser origin $origin', async ({ origin, allowUnhashed }) => {
    const driver = createHappyDomPageDriver();
    const attribute = vi.fn<typeof driver.expect.attribute>().mockResolvedValue(undefined);
    const page = new AlbumsPage(
        {
            ...driver,
            vitestBrowserOrigin: origin,
            expect: { ...driver.expect, attribute, visible: vi.fn(), enabled: vi.fn() },
        },
        new Notifications(driver)
    );

    await page.verifyEmptyAlbumState('Trip');

    const [[, name, pattern]] = attribute.mock.calls;
    expect(name).toBe('src');
    expect(new RegExp(pattern).test('empty-image-album.webp')).toBe(allowUnhashed);
    expect('empty-image-album.wrong.webp').not.toMatch(pattern);
    if (!allowUnhashed) {
        expect('empty-image-album.4ebafc5c5cc7454182e4.webp').toMatch(pattern);
    }
});
