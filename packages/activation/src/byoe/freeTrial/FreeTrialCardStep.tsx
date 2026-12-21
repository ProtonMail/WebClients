import { type FormEvent, useEffect, useState } from 'react';

import { c, msgid } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { Button } from '@proton/atoms/Button/Button';
import useLoading from '@proton/hooks/useLoading';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import { ChargebeeCreditCardWrapper } from '@proton/payments-ui/ui/components/ChargebeeWrapper';
import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import { PAYMENT_METHOD_TYPES, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { isV5PaymentToken } from '@proton/payments/core/type-guards';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

import { FreeTrialPill } from './FreeTrialPill';
import { FreeTrialPriceNote } from './FreeTrialPriceNote';
import { BYOE_FREE_TRIAL_DAYS } from './constants';
import { isHandledPaymentError } from './isHandledPaymentError';
import type { ActivateFreeTrial, FreeTrialActivation } from './types';
import { useFreeTrialPlan } from './useFreeTrialPlan';

/** The billing address of the card: the country and postal code the card form collected. */
const getBillingAddress = (countryCode: string, postalCode: string): BillingAddress => ({
    CountryCode: countryCode,
    State: null,
    ZipCode: postalCode || null,
});

interface Props {
    app: ProductParam;
    /** Starts the trial with the verified payment token. Rejects when the activation fails. */
    onActivate: (payment: Parameters<ActivateFreeTrial>[0]) => Promise<FreeTrialActivation>;
    /** What "Not now" does: the flow starts the trial without a card, the standalone modal closes. May reject. */
    onNotNow: () => Promise<void>;
    /** Reports whether the close button must be locked: the card is processed or the trial is activating. */
    onBusyChange?: (busy: boolean) => void;
}

/** Content of the card step of the free trial: the user adds a card, nothing is charged today. */
export const FreeTrialCardStep = ({ app, onActivate, onNotNow, onBusyChange }: Props) => {
    const [user] = useUser();
    const plan = useFreeTrialPlan();
    const [processing, withProcessing] = useLoading();
    // The payment processor does not wait for `onChargeable`: the activation has its own loading state
    const [activating, withActivating] = useLoading();
    const busy = processing || activating;
    const [error, setError] = useState<string>();
    const [chargebeeFormInitialized, setChargebeeFormInitialized] = useState(false);
    const mailPlusName = PLAN_NAMES[PLANS.MAIL];

    useEffect(() => {
        onBusyChange?.(busy);
    }, [busy]);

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
                        billingAddress: getBillingAddress(
                            paymentFacade.chargebeeCard.countryCode,
                            paymentFacade.chargebeeCard.postalCode
                        ),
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

    const handleNotNow = async () => {
        setError(undefined);

        try {
            await withProcessing(() => onNotNow());
        } catch (e) {
            setError(getApiErrorMessage(e) || c('Error').t`We couldn't start your free trial. Please try again.`);
        }
    };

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
        <form
            className="flex flex-column items-center gap-4 w-full"
            onSubmit={(event) => (busy ? event.preventDefault() : withProcessing(handleSubmit(event)).catch(noop))}
        >
            <FreeTrialPill>{c('Label').t`Limited-time offer`}</FreeTrialPill>
            <div className="flex flex-column items-center gap-2 text-center">
                <h1 className="text-break text-4xl text-wrap-balance">
                    <strong>{c('Title').t`Start your free trial`}</strong>
                </h1>
                <p className="m-0 color-weak text-wrap-balance">
                    {c('Description').ngettext(
                        msgid`${BYOE_FREE_TRIAL_DAYS} day of ${mailPlusName}, free. ${plan.todayPrice} today.`,
                        `${BYOE_FREE_TRIAL_DAYS} days of ${mailPlusName}, free. ${plan.todayPrice} today.`,
                        BYOE_FREE_TRIAL_DAYS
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
                    layout="expanded"
                    onInitialized={() => setChargebeeFormInitialized(true)}
                    iframeHandles={paymentFacade.iframeHandles}
                    chargebeeCard={paymentFacade.chargebeeCard}
                    themeCode={paymentFacade.themeCode}
                    initialCountryCode={paymentFacade.methods.status?.CountryCode}
                    showCountry={false}
                />
            </div>
            {error && (
                <p role="alert" className="m-0 color-danger text-sm text-center" data-testid="FreeTrialCardModal:error">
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
                    onClick={() => handleNotNow().catch(noop)}
                    data-testid="FreeTrialCardModal:notNow"
                >
                    {c('Action').t`Not now`}
                </Button>
                <FreeTrialPriceNote monthlyPrice={plan.monthlyPrice} />
            </div>
        </form>
    );
};
