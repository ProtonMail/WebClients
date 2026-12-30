import type { ReactNode } from 'react';

import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import AwaitingTouchBanner from '@proton/components/containers/account/fido/AwaitingTouchBanner';
import { IcExclamationCircle } from '@proton/icons/icons/IcExclamationCircle';
import physicalKey from '@proton/styles/assets/img/illustrations/physical-key.svg';

interface Props {
    loading?: boolean;
    error?: string | null;
    checkbox: ReactNode;
    awaitingTouch: boolean;
}

const RegisterSecurityKeyContent = ({ loading, awaitingTouch, error, checkbox }: Props) => {
    return (
        <>
            <div className="flex justify-center mt-4 mb-6 relative">
                {loading && (
                    <div className="text-center absolute inset-center">
                        <CircleLoader className="color-primary" />
                    </div>
                )}
                <img
                    className={loading ? 'visibility-hidden' : undefined}
                    src={physicalKey}
                    alt={c('fido2: Info').t`Security key`}
                />
            </div>
            <div>
                {c('fido2: Info').t`Insert your security key into your device.`}

                {awaitingTouch && <AwaitingTouchBanner />}
            </div>
            {checkbox && <div className="mt-2">{checkbox}</div>}
            {error && (
                <div className="mt-4">
                    <Banner className="mb-3" variant="norm" icon={<IcExclamationCircle />}>
                        {(() => {
                            if (error === 'InvalidStateError') {
                                return c('fido2: Error').t`This security key is already registered to your account.`;
                            }
                            if (error === 'NotSupportedError') {
                                return c('fido2: Error')
                                    .t`This browser doesn't support security keys. Please try a different browser.`;
                            }
                            // Chrome on Android, when the device's credential manager fails; retrying alone rarely helps
                            if (error === 'NotReadableError') {
                                return c('fido2: Error')
                                    .t`Your device couldn't complete the security key request. Try again, or register the key from another device.`;
                            }
                            // Browsers report a cancel and a timeout with the same name
                            if (error === 'NotAllowedError') {
                                return c('fido2: Error')
                                    .t`The security key request was cancelled or timed out. Please try again.`;
                            }
                            return c('fido2: Error')
                                .t`Something went wrong registering your security key. Please try again.`;
                        })()}
                    </Banner>
                </div>
            )}
        </>
    );
};

export default RegisterSecurityKeyContent;
