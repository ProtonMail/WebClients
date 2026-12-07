import { AuthDeviceConfirmationCode } from '@proton/account-security/sso/AuthDeviceConfirmationCode';
import { getDisplayedAuthDeviceConfirmationCode } from '@proton/shared/lib/keys/device';

import type { SSODataTypes } from '../../../auth/interface';

interface Props {
    ssoData: SSODataTypes | undefined;
    /** The request was approved: the code shows it, and stays for reference while the sign-in runs. */
    approved?: boolean;
}

const SSOConfirmationCode = ({ ssoData, approved = false }: Props) => {
    const code =
        ssoData && ssoData.type && ssoData.type !== 'set-password'
            ? getDisplayedAuthDeviceConfirmationCode(ssoData.deviceData)
            : '';
    return <AuthDeviceConfirmationCode code={code} approved={approved} />;
};

export default SSOConfirmationCode;
