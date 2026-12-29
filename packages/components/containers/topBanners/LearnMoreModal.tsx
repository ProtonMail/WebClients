import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useOrganization } from '@proton/account/organization/hooks';
import { useGetPaymentMethods } from '@proton/account/paymentMethods/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useCanUpdateBilling } from '@proton/account/userPermissions/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { Time } from '@proton/atoms/Time/Time';
import { getPlanTitle } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import chronometerSvg from '@proton/styles/assets/img/onboarding/b2b/img-b2b-chronometer.svg';
import hourglassSvg from '@proton/styles/assets/img/onboarding/b2b/img-b2b-hourglass.svg';
import paymentMethodSvg from '@proton/styles/assets/img/onboarding/b2b/img-b2b-payment-method.svg';
import clsx from '@proton/utils/clsx';

import SettingsLink from '../../components/link/SettingsLink';
import TimeRemaining from '../../components/timeRemaining/TimeRemaining';
import getBoldFormattedText from '../../helpers/getBoldFormattedText';
import useActiveBreakpoint from '../../hooks/useActiveBreakpoint';
import { useCancelSubscriptionFlow } from '../payments/subscription/cancelSubscription/useCancelSubscriptionFlow';

interface TrialElement {
    id: string;
    description: ReactNode;
    img: string;
}

const getTrialInfo = (planTitle: string | undefined, hasPaymentMethod: boolean): TrialElement[] => {
    if (!planTitle) {
        return [];
    }

    // translator: text between ** ** is displayed in bold
    const cancelAnytime = getBoldFormattedText(
        c('Onboarding Trial')
            .t`**Cancel anytime before then.** You’ll be able to use ${planTitle} until the trial ends, free of charge.`
    );

    // translator: text between ** ** is displayed in bold
    const addPaymentMethod = getBoldFormattedText(
        c('Onboarding Trial').t`**Add a payment method** to keep using all of the features after your trial ends.`
    );

    // translator: text between ** ** is displayed in bold
    const refund = getBoldFormattedText(
        c('Onboarding Trial')
            .t`**Once your full subscription starts...** You can still cancel within 30 days and get a prorated refund.`
    );

    // translator: text between ** ** is displayed in bold
    const continueAfterTrial = getBoldFormattedText(
        c('Onboarding Trial')
            .t`**Changed your mind after the trial?** Cancel within 30 days of your first payment and we’ll refund the unused time.`
    );

    return [
        hasPaymentMethod
            ? {
                  id: 'cancelAnytime',
                  description: cancelAnytime,
                  img: hourglassSvg,
              }
            : {
                  id: 'addPaymentMethod',
                  description: addPaymentMethod,
                  img: paymentMethodSvg,
              },
        {
            id: 'refund',
            description: hasPaymentMethod ? refund : continueAfterTrial,
            img: chronometerSvg,
        },
    ];
};

const TrialFeature = ({ description, imgSrc }: { description: ReactNode; imgSrc: string }) => {
    const { viewportWidth } = useActiveBreakpoint();
    const isSmallViewPort = viewportWidth['<=small'];
    return (
        <div className="flex flex-row gap-4 items-center">
            <img
                className={clsx('w-custom', isSmallViewPort && 'self-start')}
                style={{ '--w-custom': isSmallViewPort ? '3rem' : '5rem' }}
                src={imgSrc}
                alt=""
            />
            <div className="flex-1 flex gap-0">
                <p className="m-0 text-weak">{description}</p>
            </div>
        </div>
    );
};

const LearnMoreModal = ({ subscription, ...modalProps }: ModalStateProps & { subscription: Subscription }) => {
    const { onClose, onExit, open } = modalProps;
    const { APP_NAME } = useConfig();
    const { cancelSubscription, cancelSubscriptionModals } = useCancelSubscriptionFlow({ app: APP_NAME });
    const [organization] = useOrganization();
    const [user] = useUser();
    const [canUpdateBilling] = useCanUpdateBilling();
    const getPaymentMethods = useGetPaymentMethods();
    const [hasPaymentMethod, setHasPaymentMethod] = useState<boolean>();
    const [showModal, setShowModal] = useState(open);
    useEffect(() => {
        setShowModal(true);
    }, [open]);

    const trialEndsOn = subscription.PeriodEnd;
    const planTitle = getPlanTitle(subscription);
    const loading = !organization || !user;
    const loadingPaymentMethods = hasPaymentMethod === undefined;

    useEffect(() => {
        if (loading) {
            return;
        }

        void getPaymentMethods()
            .then((paymentMethods) => setHasPaymentMethod(paymentMethods.length > 0))
            // Close the modal so its state is reset and a retry is possible
            .catch(() => onClose());
    }, [loading, getPaymentMethods, onClose]);

    if (loading || loadingPaymentMethods) {
        return null;
    }

    const trialInfo = canUpdateBilling ? getTrialInfo(planTitle, hasPaymentMethod) : [];
    const timeRemaining = <TimeRemaining expiry={trialEndsOn} key="time-remaining" />;

    // translator: full sentence is: "Your free trial ends in 14 days" or "Your free trial ends in 14 hours" or "Your free trial ends in 14 minutes"
    // translator: the most common case is "days"
    const title = c('b2b_trials_Title').jt`Your free trial ends in ${timeRemaining}`;

    const boldEndDate = (
        <span className="text-bold" key="end-date">
            <Time>{trialEndsOn}</Time>
        </span>
    );

    return (
        <>
            {cancelSubscriptionModals}
            <ModalTwo {...modalProps} rootClassName={clsx(!showModal && 'modal-two--out')}>
                <ModalTwoHeader title={title} />
                <ModalTwoContent>
                    {hasPaymentMethod && (
                        <p>{c('Onboarding Trial').jt`Your full ${planTitle} subscription starts on ${boldEndDate}.`}</p>
                    )}
                    {!canUpdateBilling && !hasPaymentMethod && (
                        <p>{c('Onboarding Trial').jt`Your ${planTitle} trial ends on ${boldEndDate}.`}</p>
                    )}
                    {trialInfo.length > 0 && (
                        <div className="flex flex-column gap-y-4 mt-12">
                            {trialInfo.map(({ id, description, img }) => (
                                <TrialFeature key={id} description={description} imgSrc={img} />
                            ))}
                        </div>
                    )}
                    {canUpdateBilling && !hasPaymentMethod && (
                        <ButtonLike
                            as={SettingsLink}
                            color="norm"
                            size="large"
                            fullWidth
                            className="mt-6"
                            path="/dashboard#payment-methods"
                            onClick={onClose}
                        >
                            {c('Action').t`Add payment method`}
                        </ButtonLike>
                    )}
                </ModalTwoContent>
                <ModalTwoFooter className={clsx(!hasPaymentMethod && 'border-top border-norm pt-4')}>
                    {canUpdateBilling && (
                        <Button
                            shape={hasPaymentMethod ? undefined : 'ghost'}
                            onClick={async () => {
                                setShowModal(false);
                                try {
                                    await cancelSubscription({ subscription });
                                } finally {
                                    // Once `cancelSubscription` shows a modal instead of a notification,
                                    // we can call onClose instead of onExit to display a closing animation
                                    onExit();
                                }
                            }}
                        >
                            {hasPaymentMethod ? c('Action').t`Cancel subscription` : c('Action').t`Cancel trial`}
                        </Button>
                    )}
                    <Button color={hasPaymentMethod ? 'norm' : undefined} onClick={onClose}>{c('Action')
                        .t`Got it`}</Button>
                </ModalTwoFooter>
            </ModalTwo>
        </>
    );
};

export default LearnMoreModal;
