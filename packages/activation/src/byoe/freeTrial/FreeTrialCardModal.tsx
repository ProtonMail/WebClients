import { type FormEvent, useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import useLoading from '@proton/hooks/useLoading';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import { ChargebeeCreditCardWrapper } from '@proton/payments-ui/ui/components/ChargebeeWrapper';
import { PAYMENT_METHOD_TYPES, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { isV5PaymentToken } from '@proton/payments/core/type-guards';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

import { FreeTrialCardNote } from './FreeTrialCardNote';
import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import { FreeTrialPill } from './FreeTrialPill';
import { FreeTrialPriceNote } from './FreeTrialPriceNote';
import { BYOE_FREE_TRIAL_MONTHS } from './constants';
import { isHandledPaymentError } from './isHandledPaymentError';
import type { FreeTrialPayment } from './types';
import { useFreeTrialPlan } from './useFreeTrialPlan';

interface Props extends Omit<ModalProps, 'onSubmit'> {
    app: ProductParam;
    /** Called with the verified payment token. Rejects when the activation fails. */
    onActivate: (payment: FreeTrialPayment) => Promise<void>;
    onNotNow: () => void;
}

/** Card step of the free trial: the user adds a card, nothing is charged today. */
export const FreeTrialCardModal = ({ app, onActivate, onNotNow, ...rest }: Props) => {
    const [user] = useUser();
    const plan = useFreeTrialPlan();
    const [processing, withProcessing] = useLoading();
    // The payment processor does not wait for `onChargeable`: the activation has its own loading state
    const [activating, withActivating] = useLoading();
    const busy = processing || activating;
    const [error, setError] = useState<string>();
    const [chargebeeFormInitialized, setChargebeeFormInitialized] = useState(false);
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];

    const paymentFacade = usePaymentFacade({
        amount: 0,
        currency: plan.currency,
        flow: 'add-card',
        user,
        product: app,
        telemetryContext: 'other',
        onChargeable: async (_, { chargeablePaymentParameters }) => {
            if (!isV5PaymentToken(chargeablePaymentParameters)) {
                return;
            }

            await withActivating(async () => {
                try {
                    await onActivate({
                        paymentToken: chargeablePaymentParameters.PaymentToken,
                        currency: plan.currency,
                    });
                } catch (e) {
                    setError(
                        getApiErrorMessage(e) || c('Error').t`We couldn't start your free trial. Please try again.`
                    );
                }
            });
        },
    });

    const loadingMethods = paymentFacade.methods.loading;
    useEffect(() => {
        if (loadingMethods) {
            return;
        }

        if (paymentFacade.methods.isMethodTypeEnabled(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD)) {
            paymentFacade.methods.selectMethod(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
        }
    }, [loadingMethods]);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setError(undefined);

        try {
            await paymentFacade.selectedProcessor?.processPaymentToken();
        } catch (e) {
            // Expected user errors (invalid fields, declined card) are already shown by the form or by a notification
            if (isHandledPaymentError(e)) {
                return;
            }

            tracePaymentError(e, {
                component: 'free-trial-card-modal',
                extra: { processorType: paymentFacade.selectedProcessor?.meta.type },
            });
            setError(
                getApiErrorMessage(e) ||
                    c('Error').t`We couldn't verify your card. Check the details or try another card.`
            );
        }
    };

    return (
        <FreeTrialModalLayout
            {...rest}
            // The modal cannot be closed while the card is processed or the trial activated, or the user would miss the result
            onClose={busy ? undefined : rest.onClose}
            closeDisabled={busy}
            disableCloseOnEscape={busy}
            data-testid="EasySwitch:FreeTrialCardModal"
            left={
                <form
                    className="flex flex-column items-center gap-4 w-full"
                    onSubmit={(event) =>
                        busy ? event.preventDefault() : withProcessing(handleSubmit(event)).catch(noop)
                    }
                >
                    <FreeTrialPill>{c('Label').t`Limited-time offer`}</FreeTrialPill>
                    <div className="flex flex-column items-center gap-2 text-center">
                        <h1 className="text-break text-4xl text-wrap-balance">
                            <strong>{c('Title').t`Start your free trial`}</strong>
                        </h1>
                        <p className="m-0 color-weak text-wrap-balance">
                            {c('Description').ngettext(
                                msgid`${BYOE_FREE_TRIAL_MONTHS} month of ${mailPlusName}, free. ${plan.todayPrice} today.`,
                                `${BYOE_FREE_TRIAL_MONTHS} months of ${mailPlusName}, free. ${plan.todayPrice} today.`,
                                BYOE_FREE_TRIAL_MONTHS
                            )}
                        </p>
                    </div>
                    <div
                        className={clsx(
                            'w-full free-trial-card-form',
                            !chargebeeFormInitialized && 'free-trial-card-form--loading'
                        )}
                    >
                        <ChargebeeCreditCardWrapper
                            onInitialized={() => setChargebeeFormInitialized(true)}
                            iframeHandles={paymentFacade.iframeHandles}
                            chargebeeCard={paymentFacade.chargebeeCard}
                            themeCode={paymentFacade.themeCode}
                            initialCountryCode={paymentFacade.methods.status?.CountryCode}
                            showCountry={false}
                        />
                    </div>
                    {error && (
                        <p
                            role="alert"
                            className="m-0 color-danger text-sm text-center"
                            data-testid="FreeTrialCardModal:error"
                        >
                            {error}
                        </p>
                    )}
                    <div className="flex flex-column items-center gap-2 w-full">
                        <Button
                            type="submit"
                            color="norm"
                            fullWidth
                            loading={busy}
                            disabled={!chargebeeFormInitialized}
                            data-testid="FreeTrialCardModal:activate"
                        >
                            {c('Action').t`Activate free trial`}
                        </Button>
                        <Button
                            type="button"
                            shape="ghost"
                            fullWidth
                            disabled={busy}
                            onClick={onNotNow}
                            data-testid="FreeTrialCardModal:notNow"
                        >
                            {c('Action').t`Not now`}
                        </Button>
                        <FreeTrialPriceNote monthlyPrice={plan.monthlyPrice} />
                    </div>
                </form>
            }
            right={<FreeTrialCardNote {...plan} />}
        />
    );
};
