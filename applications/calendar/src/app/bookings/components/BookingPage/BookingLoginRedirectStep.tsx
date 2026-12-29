import { useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { IcLock } from '@proton/icons/icons/IcLock';

const BOOKING_LOGIN_REDIRECT_SECONDS = 5;

interface Props {
    email: string;
    seconds?: number;
    onLogin: () => void;
    onCancel: () => void;
}

/**
 * Second step of the booking modal, shown to a guest who booked with an email address that needs a login.
 * It explains why, counts down to the redirect, and lets the booker go now or come back to the form.
 */
export const BookingLoginRedirectStep = ({
    email,
    seconds = BOOKING_LOGIN_REDIRECT_SECONDS,
    onLogin,
    onCancel,
}: Props) => {
    const [remaining, setRemaining] = useState(seconds);

    useEffect(() => {
        if (remaining <= 0) {
            onLogin();
            return;
        }

        const timeout = setTimeout(() => setRemaining((value) => value - 1), 1000);
        return () => clearTimeout(timeout);
        // oxlint-disable-next-line react-hooks/exhaustive-deps -- the countdown only depends on the time left
    }, [remaining]);

    const countdown = c('Info').ngettext(
        msgid`Redirecting you to the login in ${remaining} second`,
        `Redirecting you to the login in ${remaining} seconds`,
        remaining
    );

    return (
        <>
            <ModalTwoContent>
                <div className="flex flex-column items-center text-center mt-8 pt-4">
                    <div
                        className="booking-login-icon flex items-center justify-center rounded-full mb-5"
                        aria-hidden="true"
                    >
                        <IcLock size={7} />
                    </div>
                    <p className="m-0 text-lg text-semibold booking-color-title text-break">{email}</p>
                    <p className="mt-2 mb-0 color-weak">
                        {c('Info')
                            .t`To make sure nobody books in someone else's name, log in with the account that owns this address.`}
                    </p>
                    <div className="w-full mt-8">
                        <div className="booking-login-progress rounded-full overflow-hidden" aria-hidden="true">
                            <div
                                className="booking-login-progress-bar h-full rounded-full"
                                style={{ inlineSize: `${((seconds - remaining) / seconds) * 100}%` }}
                            />
                        </div>
                        <output className="block mt-3 text-sm color-weak">{countdown}</output>
                    </div>
                </div>
            </ModalTwoContent>
            <ModalTwoFooter className="sm:flex *:min-size-auto flex-column sm:flex-row sm:gap-5">
                <div className="flex-1">
                    <Button size="large" fullWidth className="text-semibold" onClick={onCancel} pill>{c('Action')
                        .t`Cancel`}</Button>
                </div>
                <div className="flex-1 booking-button-confirm-booking-container">
                    <Button
                        size="large"
                        className="text-semibold text-pre flex-1 booking-button-confirm-booking"
                        pill
                        color="norm"
                        fullWidth
                        onClick={onLogin}
                    >
                        {c('Action').t`Log in now`}
                    </Button>
                </div>
            </ModalTwoFooter>
        </>
    );
};
