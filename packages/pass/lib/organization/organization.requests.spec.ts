import type { Mock } from 'vitest';

import * as apiModule from '../api/api';
import * as images from '../api/images';
import { getOrganization, getOrganizationBranding } from './organization.requests';

vi.mock('../api/api', () => ({ api: vi.fn() }));
vi.mock('../api/images', () => ({ imageResponsetoDataURL: vi.fn() }));

/** `api` is generic, so its typed mock rejects these untyped stubs */
const api = apiModule.api as unknown as Mock;
const imageResponsetoDataURL = vi.mocked(images.imageResponsetoDataURL);

const SETTINGS_URL = 'core/v4/organizations/settings';
const LOGO_URL = 'core/v4/organizations/logo/logo-id';
const DATA_URL = 'data:image/png;base64,AAAA';

describe('getOrganizationBranding', () => {
    beforeEach(() => {
        api.mockReset();
        imageResponsetoDataURL.mockReset();
    });

    const mockApi = (settings: object, logo?: unknown) =>
        api.mockImplementation(({ url }: { url: string }) => {
            if (url === SETTINGS_URL) return Promise.resolve(settings);
            if (url === LOGO_URL) return logo !== undefined ? Promise.resolve(logo) : Promise.reject(new Error('503'));
            throw new Error(`unexpected url ${url}`);
        });

    test('resolves the logo as a data URL', async () => {
        mockApi({ LogoID: 'logo-id', ShowName: true }, new Response());
        imageResponsetoDataURL.mockResolvedValue(DATA_URL);

        await expect(getOrganizationBranding()).resolves.toEqual({ logo: DATA_URL, showName: true });
    });

    test('resolves to no branding when the organization has no logo', async () => {
        mockApi({ LogoID: null, ShowName: true });
        await expect(getOrganizationBranding()).resolves.toEqual({ logo: null, showName: false });
        expect(imageResponsetoDataURL).not.toHaveBeenCalled();
    });

    test('resolves to no branding when the admin opted out of showing the name', async () => {
        mockApi({ LogoID: 'logo-id', ShowName: false });
        await expect(getOrganizationBranding()).resolves.toEqual({ logo: null, showName: false });
        expect(imageResponsetoDataURL).not.toHaveBeenCalled();
    });

    /** A resolved value is stored by the boot revalidation, so a transient
     * failure must throw instead: otherwise it wipes an already loaded logo. */
    test('throws when the settings call fails', async () => {
        api.mockRejectedValue(new Error('offline'));
        await expect(getOrganizationBranding()).rejects.toThrow();
    });

    test('throws when the logo request fails', async () => {
        mockApi({ LogoID: 'logo-id', ShowName: true });
        await expect(getOrganizationBranding()).rejects.toThrow();
    });

    test('throws when the logo cannot be decoded', async () => {
        mockApi({ LogoID: 'logo-id', ShowName: true }, new Response());
        imageResponsetoDataURL.mockResolvedValue(undefined);

        await expect(getOrganizationBranding()).rejects.toThrow();
    });
});

describe('getOrganization branding fallback', () => {
    const ORG = { ID: 'org-id', Name: 'Acme' };
    const CACHED = { logo: DATA_URL, showName: true };

    /** Callers replace the whole organization slice with this result, so a
     * failed logo request must not clear branding that was already resolved. */
    const mockOrg = (logoOk: boolean) =>
        api.mockImplementation(({ url }: { url: string }) => {
            if (url === 'core/v4/organizations') return Promise.resolve({ Organization: ORG });
            if (url === 'pass/v1/organization') {
                return Promise.resolve({ Organization: { Settings: {}, CanUpdate: false } });
            }
            if (url === SETTINGS_URL) return Promise.resolve({ LogoID: 'logo-id', ShowName: true });
            if (url === LOGO_URL) {
                return logoOk ? Promise.resolve(new Response()) : Promise.reject(new Error('503'));
            }
            throw new Error(`unexpected url ${url}`);
        });

    beforeEach(() => {
        api.mockReset();
        imageResponsetoDataURL.mockReset();
    });

    test('keeps the previous branding when the logo request fails', async () => {
        mockOrg(false);
        const result = await getOrganization(true, CACHED);
        expect(result?.branding).toEqual(CACHED);
    });

    test('falls back to no branding when nothing was cached', async () => {
        mockOrg(false);
        const result = await getOrganization(true);
        expect(result?.branding).toEqual({ logo: null, showName: false });
    });

    test('resets branding when the feature flag is off, ignoring the fallback', async () => {
        mockOrg(true);
        const result = await getOrganization(false, CACHED);
        expect(result?.branding).toEqual({ logo: null, showName: false });
    });

    test('uses the freshly resolved logo when the request succeeds', async () => {
        mockOrg(true);
        imageResponsetoDataURL.mockResolvedValue('data:image/png;base64,BBBB');
        const result = await getOrganization(true, CACHED);
        expect(result?.branding).toEqual({ logo: 'data:image/png;base64,BBBB', showName: true });
    });
});
