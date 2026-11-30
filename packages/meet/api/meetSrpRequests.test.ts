import { beforeEach, describe, expect, it, vi } from 'vitest';

import { srpAuth } from '@proton/shared/lib/srp';

import { requestAccessToken, requestSessionToken } from './meetSrpRequests';

vi.mock('@proton/shared/lib/srp', () => ({ srpAuth: vi.fn() }));

const srpAuthMock = vi.mocked(srpAuth);

describe('requestAccessToken', () => {
    const api = vi.fn();

    beforeEach(() => {
        api.mockReset();
        api.mockResolvedValue({});
    });

    it('asks the API layer not to notify the given error codes', async () => {
        await requestAccessToken(api, {
            meetingLinkName: 'meeting-abc',
            encryptedDisplayName: 'encrypted-name',
            silence: [2502],
        });

        expect(api).toHaveBeenCalledWith(expect.objectContaining({ silence: [2502] }));
    });

    it('leaves every error to the API layer notification when no codes are given', async () => {
        await requestAccessToken(api, { meetingLinkName: 'meeting-abc', encryptedDisplayName: 'encrypted-name' });

        expect(api.mock.calls[0][0]).not.toHaveProperty('silence');
    });
});

describe('requestSessionToken', () => {
    const handshakeInfo = {
        Code: 1000,
        Modulus: 'modulus',
        ServerEphemeral: 'server-ephemeral',
        Salt: 'salt',
        SRPSession: 'srp-session',
        Version: 4 as const,
    };

    beforeEach(() => {
        srpAuthMock.mockReset();
        srpAuthMock.mockResolvedValue({ json: async () => ({}) } as unknown as Response);
    });

    it.each([
        ['only the wrong password by default', undefined, [2026]],
        ['every error when asked', true, true],
    ])('asks the API layer not to notify %s', async (_, silence, expectedSilence) => {
        await requestSessionToken(vi.fn(), { token: 'meeting-abc', password: 'pw', handshakeInfo, silence });

        expect(srpAuthMock).toHaveBeenCalledWith(
            expect.objectContaining({ config: expect.objectContaining({ silence: expectedSilence }) })
        );
    });
});
