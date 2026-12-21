import { useEffect, useState } from 'react';

import { addMinutes } from 'date-fns';
import { format } from 'date-fns/format';
import { c } from 'ttag';

import { useGetAddresses } from '@proton/account/addresses/hooks';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import Form from '@proton/components/components/form/Form';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import useLoading from '@proton/hooks/useLoading';
import { getTimezoneAndOffset } from '@proton/shared/lib/date/timezone';
import { findUserAddress } from '@proton/shared/lib/helpers/address';
import { canonicalizeInternalEmail } from '@proton/shared/lib/helpers/email';
import { emailValidator, requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import { dateLocale } from '@proton/shared/lib/i18n';
import type { Address } from '@proton/shared/lib/interfaces/Address';

import { type BookingTimeslot, useBookingStore } from '../../booking.store';
import { useBookingsProvider } from '../../entryPoints/BookingsExternalProvider';
import { useExternalBookingActions } from '../../useExternalBookingActions';
import { clearBookingPendingDraft } from '../../utils/bookingPendingDraft';
import { BookingLoginRedirectStep } from './BookingLoginRedirectStep';

interface BookingSlotModalProps extends ModalProps {
    timeslot: BookingTimeslot;
    // Values restored after a login, so the booker does not have to type them again
    initialValues?: { name: string; email: string };
}

const NAME_MAX_LENGTH = 100;
const EMAIL_MAX_LENGTH = 320;

export const BookSlotModal = ({ timeslot, initialValues, ...rest }: BookingSlotModalProps) => {
    const { submitBooking, redirectToLogin, switchAccount, bookingDetails } = useExternalBookingActions();
    const selectedTimezone = useBookingStore((state) => state.selectedTimezone);

    const [name, setName] = useState<string>(initialValues?.name ?? '');
    const restoredEmail = initialValues?.email;
    const [email, setEmail] = useState<string>(restoredEmail ?? '');
    const [step, setStep] = useState<'form' | 'login'>('form');
    const [addresses, setAddresses] = useState<Address[]>();
    // The address the backend refused for this account, typed by a logged in booker
    const [refusedEmail, setRefusedEmail] = useState<string>();

    const [isLoading, withLoading] = useLoading();
    const { validator, onFormSubmit } = useFormErrors();

    const { isGuest } = useBookingsProvider();
    const getAddresses = useGetAddresses();

    useEffect(() => {
        if (isGuest) {
            return;
        }

        const fetchAddresses = async () => {
            const addresses = await getAddresses();
            setAddresses(addresses ?? []);

            // A restored email is kept as is, the warning below tells the user when it is not theirs
            const firstAddress = addresses?.[0]?.Email;
            if (firstAddress && !restoredEmail) {
                setEmail(firstAddress);
            }
        };

        void fetchAddresses();
    }, [isGuest, getAddresses, restoredEmail]);

    // The booker may have logged in with another account than the address they typed before the login
    const isRestoredEmailMismatch =
        !!restoredEmail && email === restoredEmail && !!addresses && !findUserAddress(email, addresses);
    // The backend refuses a Proton address the logged in account does not own
    const isRefusedEmail = !!refusedEmail && email === refusedEmail;
    const showEmailMismatch = isRestoredEmailMismatch || isRefusedEmail;

    const organizerEmailValidator = (email: string) => {
        const isOrganizerEmail =
            canonicalizeInternalEmail(email) === canonicalizeInternalEmail(bookingDetails?.inviterEmail || '');

        return isOrganizerEmail ? c('Error').t`You cannot enter the organizer's email` : '';
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        // Enter on the login step means "Log in now"
        if (step === 'login') {
            redirectToLogin();
            return;
        }
        if (showEmailMismatch || !onFormSubmit()) {
            return;
        }

        const result = await submitBooking(timeslot, { name, email });

        if (result === 'success') {
            rest.onClose?.();
        }
        if (result === 'login-required') {
            setStep('login');
        }
        if (result === 'wrong-account') {
            setRefusedEmail(email);
        }
    };

    const cancelLogin = () => {
        clearBookingPendingDraft();
        setStep('form');
    };

    // Escape and the backdrop also close the modal, and the entered data must not stay behind
    const handleClose = () => {
        if (step === 'login') {
            clearBookingPendingDraft();
        }
        rest.onClose?.();
    };

    // Coming back from the login with the back button restores the page as it was, so offer the form again
    useEffect(() => {
        const onPageShow = (event: PageTransitionEvent) => {
            if (event.persisted) {
                cancelLogin();
            }
        };
        window.addEventListener('pageshow', onPageShow);
        return () => window.removeEventListener('pageshow', onPageShow);
    }, []);

    // To check later: if case where start/end time is not on the same day
    const subtitle = (
        <>
            <div className="booking-color-title text-xl booking-color-title ">
                {format(timeslot.tzDate, 'PPPP', { locale: dateLocale })}
                <span aria-hidden="true" className="pointer-events-none mx-2">
                    •
                </span>
                {format(timeslot.tzDate, 'p', { locale: dateLocale })}
                {' - '}
                {format(addMinutes(timeslot.tzDate, bookingDetails?.duration || 0), 'p', { locale: dateLocale })}
            </div>
            <div className="color-weak">{getTimezoneAndOffset(selectedTimezone, timeslot.tzDate)}</div>
        </>
    );

    const switchAccountButton = (
        <Button
            key="switch-account"
            shape="underline"
            className="p-0 text-semibold color-inherit"
            onClick={() => {
                switchAccount(timeslot, { name, email });
            }}
        >
            {/* translator: Inline action at the start of "Switch accounts to use it." It refers to the email. */}
            {c('Action').t`Switch accounts`}
        </Button>
    );

    return (
        <ModalTwo
            as={Form}
            onSubmit={(e: React.FormEvent) => withLoading(handleSubmit(e))}
            {...rest}
            onClose={handleClose}
            className="booking-modal-slot p-5"
        >
            <ModalTwoHeader
                title={step === 'login' ? c('Form').t`Log in to confirm` : c('Form').t`Confirm your booking`}
                titleClassName="text-4xl text-normal booking-color-title font-arizona booking-modal-slot-title"
                subline={step === 'login' ? undefined : subtitle}
                sublineClassName="mt-2"
                hasClose={false}
            />
            {step === 'login' ? (
                <BookingLoginRedirectStep email={email} onLogin={redirectToLogin} onCancel={cancelLogin} />
            ) : (
                <>
                    <ModalTwoContent>
                        {showEmailMismatch && (
                            <Banner variant={BannerVariants.WARNING} className="mt-4">
                                {c('Info')
                                    .jt`This email doesn't belong to the account you're signed in to. ${switchAccountButton} to use it.`}
                            </Banner>
                        )}
                        <div className={showEmailMismatch ? 'mt-4' : 'mt-8 pt-4'}>
                            <InputFieldTwo
                                autoFocus
                                label={c('Label').t`Full name`}
                                placeholder={c('Placeholder').t`Name of attendee`}
                                type="text"
                                bigger
                                value={name}
                                className="rounded-lg booking-modal-slot-input"
                                onChange={(e) => setName(e.target.value)}
                                maxLength={NAME_MAX_LENGTH}
                                error={validator([requiredValidator(name)])}
                            />
                            <InputFieldTwo
                                label={c('Label').t`Email address`}
                                placeholder={c('Placeholder').t`Email for booking confirmation`}
                                type="email"
                                bigger
                                value={email}
                                className="rounded-lg booking-modal-slot-input"
                                maxLength={EMAIL_MAX_LENGTH}
                                onChange={(e) => setEmail(e.target.value)}
                                error={validator([
                                    requiredValidator(email),
                                    emailValidator(email),
                                    organizerEmailValidator(email),
                                ])}
                            />
                        </div>
                    </ModalTwoContent>
                    <ModalTwoFooter className="sm:flex *:min-size-auto flex-column sm:flex-row sm:gap-5">
                        <div className="flex-1">
                            <Button size="large" fullWidth className="text-semibold" onClick={rest.onClose} pill>{c(
                                'Action'
                            ).t`Cancel`}</Button>
                        </div>
                        <div className="flex-1 booking-button-confirm-booking-container">
                            <Button
                                size="large"
                                className="text-semibold text-pre flex-1 booking-button-confirm-booking"
                                disabled={!name.trim() || !email.trim() || showEmailMismatch}
                                loading={isLoading}
                                pill
                                color="norm"
                                type="submit"
                                fullWidth
                            >
                                <span className="relative booking-button-confirm-booking-inner">{c('Action')
                                    .t`Confirm booking`}</span>
                            </Button>
                        </div>
                    </ModalTwoFooter>
                </>
            )}
        </ModalTwo>
    );
};
