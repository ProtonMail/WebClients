import { format, fromUnixTime } from 'date-fns';
import { c } from 'ttag';

import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import { useCancellationReminder } from '@proton/payments-hooks/subscription/cancellationReminder/useCancellationReminder';
import { REACTIVATE_SOURCE } from '@proton/payments-hooks/telemetry/useCancellationTelemetry';
import { dateLocale } from '@proton/shared/lib/i18n';
import subscriptionEnding from '@proton/styles/assets/img/illustrations/subscription_ending.svg';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import SettingsLink from '../../../../components/link/SettingsLink';
import StripedItem from '../../../../components/stripedList/StripedItem';
import { StripedList } from '../../../../components/stripedList/StripedList';
import { getReminderPageConfig } from '../cancellationFlow/reminderPageConfig';

const CancellationReminderModal = (props: ModalProps) => {
    const { subscriptionToRemindAbout, loading, markAsSeen: markRemindersAsSeen } = useCancellationReminder();

    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);

    const config = subscriptionToRemindAbout
        ? getReminderPageConfig({ subscription: subscriptionToRemindAbout, scribeToLumo })
        : null;

    const markAsSeen = () => {
        markRemindersAsSeen();
        props?.onClose?.();
    };

    if (!subscriptionToRemindAbout || loading) {
        return;
    }

    const formattedEndDate = format(fromUnixTime(subscriptionToRemindAbout.PeriodEnd), 'PPP', { locale: dateLocale });

    return (
        <ModalTwo {...props} onClose={markAsSeen}>
            <ModalTwoHeader />
            <ModalTwoContent>
                <section className="flex justify-center mb-4">
                    <img src={subscriptionEnding} alt="" className="mb-4" />
                    <p className="m-0 text-2xl text-bold">{c('Cancellation reminder')
                        .t`Your subscription is ending soon`}</p>
                    <p className="m-0 color-weak">{c('Cancellation reminder')
                        .t`Reactivate by ${formattedEndDate} to keep these features:`}</p>
                </section>
                <StripedList className="my-0" alternate="odd">
                    {config?.features.features.map(({ icon: FeatureIcon, text }) => (
                        <StripedItem key={text} left={<FeatureIcon className="color-primary" />}>
                            {text}
                        </StripedItem>
                    ))}
                </StripedList>
            </ModalTwoContent>
            <ModalTwoFooter>
                <ButtonLike
                    as={SettingsLink}
                    path={`/dashboard?source=${REACTIVATE_SOURCE.reminderModal}#your-subscriptions`}
                    target="_blank"
                    fullWidth
                    color="norm"
                    onClick={markAsSeen}
                >{c('Cancellation reminder').t`Reactivate subscription`}</ButtonLike>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default CancellationReminderModal;
