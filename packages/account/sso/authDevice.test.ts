// @vitest-environment happy-dom
import '../testing/setupCryptoProxy';
import {
    generateAuthDeviceSecretData,
    getDisplayedAuthDeviceConfirmationCode,
    producedConfirmationCodeVersion,
} from './authDevice';
import { ConfirmationCodeVersion, deserializeAuthDeviceSecretData, isValidAuthDeviceConfirmationCode } from './device';

// 32 zero bytes, base64 encoded
const serializedSecret = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
const v1Code = '6MRK';
const v2Code = 'A5J3';

describe('auth device confirmation code', () => {
    it('displays the version the API recorded for the device', async () => {
        const deviceSecretData = await deserializeAuthDeviceSecretData('deviceID', serializedSecret);

        // A device enrolled before the client moved on still displays what its verifiers derive
        expect(
            getDisplayedAuthDeviceConfirmationCode({
                deviceOutput: { ConfirmationCodeVersion: ConfirmationCodeVersion.V1 },
                deviceSecretData,
            })
        ).toBe(v1Code);
        expect(
            getDisplayedAuthDeviceConfirmationCode({
                deviceOutput: { ConfirmationCodeVersion: ConfirmationCodeVersion.V2 },
                deviceSecretData,
            })
        ).toBe(v2Code);
    });

    it('displays a code a verifier accepts', async () => {
        const deviceSecretData = await deserializeAuthDeviceSecretData('deviceID', serializedSecret);
        const authDevice = { ConfirmationCodeVersion: producedConfirmationCodeVersion };

        expect(
            isValidAuthDeviceConfirmationCode({
                authDevice,
                deviceSecretData,
                confirmationCode: getDisplayedAuthDeviceConfirmationCode({
                    deviceOutput: authDevice,
                    deviceSecretData,
                }),
            })
        ).toBe(true);
    });

    it('generates a 4 character code for every version', async () => {
        const { confirmationCodes } = await generateAuthDeviceSecretData();

        expect(confirmationCodes[ConfirmationCodeVersion.V1]).toHaveLength(4);
        expect(confirmationCodes[ConfirmationCodeVersion.V2]).toHaveLength(4);
    });
});
