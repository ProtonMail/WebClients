import { c } from 'ttag';

import { AuthDeviceConfirmationCode } from '@proton/account-security/sso/AuthDeviceConfirmationCode';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

interface Props {
    confirmationCode: string | undefined;
    failed: boolean;
    onRetry: () => void;
}

/**
 * The member shares the device's confirmation code with an administrator, who approves the password reset. Without a
 * heading or layout, for the reset from the sign-in page and from a signed-in session.
 */
export const MemberAdminApprovalContent = ({ confirmationCode, failed, onRetry }: Props) => {
    return (
        <>
            <p className="mt-0">
                {c('Info')
                    .t`Your organization manages your account. Share this confirmation code with an administrator of your organization so they can approve your password reset.`}
            </p>
            {confirmationCode ? (
                <AuthDeviceConfirmationCode code={confirmationCode} />
            ) : (
                <div className="flex justify-center py-6">
                    <CircleLoader size="medium" />
                </div>
            )}
            {failed && (
                <Button size="large" color="norm" fullWidth className="mt-6" onClick={onRetry}>
                    {c('Action').t`Try again`}
                </Button>
            )}
            {!failed && confirmationCode && (
                <p className="color-weak text-center mt-6 mb-0">
                    {c('Info').t`Keep this page open. Once your administrator approves, you can set your new password.`}
                </p>
            )}
        </>
    );
};
