import { createRustWorkerProxy } from '@proton/pass/lib/rust/worker/proxy';
import { selectOrgTOTPDisabled } from '@proton/pass/store/selectors/organization';

import { WorkerMessageType } from '../../../types/messages';
import type * as ChannelMock from '../__mocks__/channel';
import { WorkerContext } from '../context/inject';
import { createOTPService } from './otp';

vi.mock('../channel');
vi.mock('@proton/pass/lib/rust/worker/proxy');
vi.mock('@proton/pass/store/selectors/organization', async () => ({
    ...(await vi.importActual('@proton/pass/store/selectors/organization')),
    selectOrgTOTPDisabled: vi.fn(),
}));

const { mockHandlers } = (await import('../channel')) as typeof ChannelMock;
const mockSelectOrgTOTPDisabled = vi.mocked(selectOrgTOTPDisabled);

const TOTP_URI = 'otpauth://totp/test?secret=JBSWY3DPEHPK3PXP&algorithm=SHA1&digits=6&period=30';

describe('OTP service - `OTP_CODE_GENERATE`', () => {
    const generate = () =>
        mockHandlers.get(WorkerMessageType.OTP_CODE_GENERATE)?.(
            { type: WorkerMessageType.OTP_CODE_GENERATE, payload: { type: 'uri', totpUri: TOTP_URI } },
            {}
        );

    beforeEach(() => {
        WorkerContext.set({
            service: { core: createRustWorkerProxy({} as any), store: { getState: vi.fn(() => ({})) } },
        } as any);
        createOTPService();
    });

    afterEach(() => {
        WorkerContext.clear();
        vi.clearAllMocks();
    });

    test('generates a 6-digit code when the organization allows TOTP', async () => {
        mockSelectOrgTOTPDisabled.mockReturnValue(false);
        const otp = await generate();
        expect(otp.token).toMatch(/^\d{6}$/);
    });

    test('refuses to generate a code when the organization disallows TOTP', async () => {
        mockSelectOrgTOTPDisabled.mockReturnValue(true);
        await expect(async () => generate()).rejects.toThrow('TOTP is disabled by the organization');
    });
});
