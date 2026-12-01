import { vi } from 'vitest';

import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import {
    EASY_SWITCH_FEATURES,
    EASY_SWITCH_SOURCES,
    IMPORT_ERROR,
    ImportProvider,
    ImportType,
    OAUTH_PROVIDER,
} from '../../../interface';
import { createImporterThunk } from './createImporter.action';
import { MISSING_ADDRESS_ERROR_MESSAGE } from './importAddress.helpers';

const mockApi = vi.fn();

const runImport = (products: ImportType[], availableAddresses: Address[] = []) =>
    createImporterThunk({
        oAuthProps: { Code: 'code', Provider: OAUTH_PROVIDER.GOOGLE, RedirectUri: 'https://account.proton.me' },
        source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS,
        availableAddresses,
        user: {} as UserModel,
    })(vi.fn(), () => ({ oauthDraft: { provider: ImportProvider.GOOGLE, mailImport: { products } } }) as any, {
        api: mockApi,
    } as any);

const runDriveImport = () => runImport([ImportType.DRIVE]);

const mockDrivePreflightError = (Code: number, Error: string) => {
    mockApi
        .mockResolvedValueOnce({
            Token: { ID: 'token-id', Account: 'user@gmail.com', Features: [EASY_SWITCH_FEATURES.IMPORT_DRIVE] },
        })
        .mockResolvedValueOnce({ ImporterID: 'importer-id' })
        .mockRejectedValueOnce({ status: 422, data: { Code, Error } });
};

describe('createImporterThunk, Drive pre-flight errors', () => {
    beforeEach(() => {
        mockApi.mockReset();
    });

    it('shows the server message for 2011, which the Drive importer uses for Google Workspace accounts', async () => {
        const serverMessage = 'Drive imports are supported from personal Google accounts only.';
        mockDrivePreflightError(IMPORT_ERROR.NOT_ALLOWED, serverMessage);

        const result = await runDriveImport();

        expect(result.type).toBe(createImporterThunk.fulfilled.type);
        expect((result.payload as any).drive.error).toEqual({ code: IMPORT_ERROR.NOT_ALLOWED, message: serverMessage });
    });

    it('shows the server message when the weekly import quota is exceeded', async () => {
        const serverMessage = 'You have imported too much data into Proton Drive recently. Please try again later.';
        mockDrivePreflightError(IMPORT_ERROR.USER_QUOTA_EXCEEDED, serverMessage);

        const result = await runDriveImport();

        expect((result.payload as any).drive.error).toEqual({
            code: IMPORT_ERROR.USER_QUOTA_EXCEEDED,
            message: serverMessage,
        });
    });

    it('keeps its own copy for authentication errors', async () => {
        mockDrivePreflightError(IMPORT_ERROR.AUTHENTICATION_ERROR, 'Invalid token');

        const result = await runDriveImport();

        expect((result.payload as any).drive.error).toEqual({
            code: IMPORT_ERROR.AUTHENTICATION_ERROR,
            message: "Proton can't connect to your external account",
        });
    });
});

describe('createImporterThunk, import address', () => {
    beforeEach(() => {
        mockApi.mockReset();
    });

    it('creates the token for a Drive-only import without an available address', async () => {
        mockApi.mockRejectedValueOnce(new Error('stop here'));

        await runImport([ImportType.DRIVE], []);

        expect(mockApi).toHaveBeenCalledTimes(1);
    });

    it.each([[[ImportType.MAIL]], [[ImportType.CALENDAR]], [[ImportType.DRIVE, ImportType.MAIL]]])(
        'rejects before any API call for products %j without an available address',
        async (products) => {
            const result = await runImport(products, []);

            expect(result.type).toBe(createImporterThunk.rejected.type);
            expect((result as any).error.message).toBe(MISSING_ADDRESS_ERROR_MESSAGE);
            expect(mockApi).not.toHaveBeenCalled();
        }
    );
});
