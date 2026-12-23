import { vi } from 'vitest';

import { EASY_SWITCH_FEATURES, EASY_SWITCH_SOURCES, ImportType, OAUTH_PROVIDER } from '../../interface';
import { SyncTokenStrategy, createSyncItem, createTokenItem } from './sync.actions';

const mockApi = vi.fn();
const mockCreateNotification = vi.fn();

const errorNotification = { type: 'error', text: 'Address could not be added.' } as const;

const run = (props: { expectedEmailAddress?: string; silent?: boolean }) =>
    createTokenItem({
        Code: 'code',
        Provider: OAUTH_PROVIDER.GOOGLE,
        RedirectUri: 'https://account.proton.me/lite',
        Source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS,
        Features: [EASY_SWITCH_FEATURES.BYOE],
        errorNotification,
        ...props,
    })(vi.fn(), vi.fn(), {
        api: mockApi,
        notificationManager: { createNotification: mockCreateNotification },
        eventManager: {},
    } as any);

describe('createTokenItem', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.mockResolvedValue({ Token: { ID: 'token-id', Account: 'test@gmail.com' } });
    });

    it('should return the token', async () => {
        const result = await run({});

        expect(result.type).toBe('token/create/fulfilled');
        expect(result.payload).toEqual({ ID: 'token-id', Account: 'test@gmail.com' });
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    describe('when the api fails', () => {
        beforeEach(() => {
            mockApi.mockRejectedValue({ status: 422, data: { Code: 2000, Error: 'Invalid code' } });
        });

        it('should show the error notification', async () => {
            const result = await run({});

            expect(result.type).toBe('token/create/rejected');
            expect(mockCreateNotification).toHaveBeenCalledWith(errorNotification);
        });

        it('should not show any notification when silent', async () => {
            const result = await run({ silent: true });

            expect(result.type).toBe('token/create/rejected');
            expect(result.payload).toEqual({ Code: 2000, Error: 'Invalid code', httpStatus: 422 });
            expect(mockApi).toHaveBeenCalledWith(expect.objectContaining({ silence: true }));
            expect(mockCreateNotification).not.toHaveBeenCalled();
        });
    });

    describe('when the token is for another address than the expected one', () => {
        it('should reject with wrong_account and show a notification', async () => {
            const result = await run({ expectedEmailAddress: 'other@gmail.com' });

            expect(result.type).toBe('token/create/rejected');
            expect(result.payload).toEqual({ Code: 0, Error: 'wrong_account' });
            expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
        });

        it('should reject with wrong_account and no notification when silent', async () => {
            const result = await run({ expectedEmailAddress: 'other@gmail.com', silent: true });

            expect(result.payload).toEqual({ Code: 0, Error: 'wrong_account' });
            expect(mockCreateNotification).not.toHaveBeenCalled();
        });
    });
});

describe('createSyncItem', () => {
    const account = 'test@gmail.com';

    // The sync of the account already exists, so only the importer is created
    const runCreateSync = () =>
        createSyncItem({
            type: SyncTokenStrategy.create,
            Code: 'code',
            Provider: OAUTH_PROVIDER.GOOGLE,
            RedirectUri: 'https://account.proton.me/lite',
            Source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_RECONNECT_BYOE,
            Features: [EASY_SWITCH_FEATURES.BYOE],
            expectedEmailAddress: account,
        })(vi.fn(), () => ({ sync: { syncs: { 'sync-id': { account } } } }) as any, {
            api: mockApi,
            notificationManager: { createNotification: mockCreateNotification },
            eventManager: { call: vi.fn() },
        } as any);

    const getImporterPayload = () => {
        const call = mockApi.mock.calls.find(([config]) => config.url === 'importer/v1/importers');
        return call?.[0].data;
    };

    const mockApiWithTokenFeatures = (Features: EASY_SWITCH_FEATURES[]) => {
        mockApi.mockImplementation(async ({ url }: { url: string }) => {
            if (url === 'oauth-token/v1/tokens') {
                return { Token: { ID: 'token-id', Account: account, Features } };
            }
            return { ImporterID: 'importer-id' };
        });
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should import the mail when the created token only has the byoe feature', async () => {
        mockApiWithTokenFeatures([EASY_SWITCH_FEATURES.BYOE]);

        const result = await runCreateSync();

        expect(result.type).toBe('sync/create/fulfilled');
        expect(getImporterPayload()).toEqual({
            TokenID: 'token-id',
            Source: EASY_SWITCH_SOURCES.ACCOUNT_WEB_RECONNECT_BYOE,
            [ImportType.MAIL]: { Account: account, Sasl: expect.anything() },
        });
    });

    it('should import the mail when the token has the import_mail feature', async () => {
        mockApiWithTokenFeatures([EASY_SWITCH_FEATURES.IMPORT_MAIL]);

        await runCreateSync();

        expect(getImporterPayload()).toHaveProperty(ImportType.MAIL);
    });

    it('should not import the mail when the token has no mail feature', async () => {
        mockApiWithTokenFeatures([EASY_SWITCH_FEATURES.IMPORT_CONTACTS]);

        await runCreateSync();

        expect(getImporterPayload()).not.toHaveProperty(ImportType.MAIL);
    });
});
