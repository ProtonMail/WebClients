import type { MockedFunction } from 'vitest';

import { getActiveSessions, resumeSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { handleProtonFork } from './handleProtonFork';

vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/authentication/persistedSessionHelper')),
    getActiveSessions: vi.fn(),
    resumeSession: vi.fn(),
}));
const mockGetActiveSessions = getActiveSessions as MockedFunction<typeof getActiveSessions>;
const mockResumeSession = resumeSession as MockedFunction<typeof resumeSession>;

const getDelivery = async (search: string) => {
    window.history.replaceState(null, '', `/authorize?${search}`);
    const result = await handleProtonFork({ api: vi.fn() as unknown as Api });
    if (result.type === 'invalid') {
        throw new Error('Invalid fork');
    }
    return result.payload.fork.payload.delivery;
};

const mailHost = `mail.${window.location.host}`;

describe('handleProtonFork', () => {
    beforeEach(() => {
        mockGetActiveSessions.mockResolvedValue({ sessions: [] } as unknown as Awaited<
            ReturnType<typeof getActiveSessions>
        >);
        mockResumeSession.mockResolvedValue({} as Awaited<ReturnType<typeof resumeSession>>);
    });

    it('delivers to an extension by message, whatever the redirectUrl', async () => {
        expect(await getDelivery(`app=proton-pass-extension&redirectUrl=https://${mailHost}/`)).toEqual({
            type: 'extension',
            app: APPS.PROTONPASSBROWSEREXTENSION,
        });
    });

    it('delivers to the page the redirectUrl asks for', async () => {
        const delivery = await getDelivery(`app=proton-mail&redirectUrl=https://${mailHost}/`);
        expect(delivery).toMatchObject({ type: 'page', destination: { url: new URL(`https://${mailHost}/login`) } });
    });

    it('delivers to the fork page of the app instead of a page it may not land on', async () => {
        const delivery = await getDelivery('app=proton-mail&redirectUrl=https://evil.com/');
        expect(delivery).toMatchObject({
            type: 'page',
            destination: { url: new URL(`${window.location.protocol}//${mailHost}/login`) },
        });
    });

    it('keeps the delivery when it resumes the requested session', async () => {
        const delivery = await getDelivery(`app=proton-mail&u=0&redirectUrl=https://${mailHost}/`);
        expect(mockResumeSession).toHaveBeenCalled();
        expect(delivery).toMatchObject({ type: 'page', destination: { url: new URL(`https://${mailHost}/login`) } });
    });
});
