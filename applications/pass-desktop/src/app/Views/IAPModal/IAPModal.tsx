import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { PassModal } from '@proton/pass/components/Layout/Modal/PassModal';
import type { IapPlanOverride } from '@proton/pass/components/Onboarding/OnboardingUpgrade';
import * as OnboardingUpgrade from '@proton/pass/components/Onboarding/OnboardingUpgrade';
import type { AvailablePlans } from '@proton/pass/components/Onboarding/Provider/OnboardingContext';
import { OnboardingContext, OnboardingType } from '@proton/pass/components/Onboarding/Provider/OnboardingContext';
import { authStore } from '@proton/pass/lib/auth/store';
import { getUserAccessIntent } from '@proton/pass/store/actions/creators/user';
import { withRevalidate } from '@proton/pass/store/request/enhancers';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import noop from '@proton/utils/noop';

import { store } from 'proton-pass-web/app/Store/store';

const PLAN_TYPE_MAP: Record<string, AvailablePlans> = {
    pass: PLANS.PASS,
    bundle: PLANS.BUNDLE,
};

type IapPlan = {
    id: string;
    displayPrice: string;
    planType: string;
};

type Props = {
    open: boolean;
    onClose: () => void;
};

type State = { status: 'loading' } | { status: 'ready'; plans: IapPlan[] } | { status: 'error' };

type PurchaseOutcome = { status: 'success' | 'cancelled' | 'error'; message?: string };

const parsePlansResponse = (json: string): IapPlan[] => {
    const parsed = JSON.parse(json);
    if (parsed && typeof parsed.error === 'string') throw new Error(parsed.error);
    return parsed as IapPlan[];
};

export const IAPModal: FC<Props> = ({ open, onClose }) => {
    const { createNotification } = useNotifications();
    const [state, setState] = useState<State>({ status: 'loading' });
    const [processing, setProcessing] = useState(false);
    const [selected, setSelected] = useState<AvailablePlans>(PLANS.BUNDLE);

    useEffect(() => {
        if (!open) return;
        setState({ status: 'loading' });

        window
            .ctxBridge!.macos!.fetchIAPPlans()
            .then((json) => {
                const plans = parsePlansResponse(json);
                const knownValues = plans.flatMap((p) => {
                    const v = PLAN_TYPE_MAP[p.planType];
                    return v ? [v] : [];
                });
                if (
                    plans.length !== 2 ||
                    knownValues.length !== 2 ||
                    !knownValues.includes(PLANS.PASS) ||
                    !knownValues.includes(PLANS.BUNDLE)
                ) {
                    throw new Error('Unexpected IAP plans response');
                }
                setState({ status: 'ready', plans });
            })
            .catch((err: Error) => {
                createNotification({ type: 'error', text: err.message });
                setState({ status: 'error' });
                onClose();
            });
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const macos = window.ctxBridge?.macos;
        if (!macos) return;

        void macos.setPaymentSessionStateStreaming(true);
        const unsubscribe = macos.onPaymentSessionStateChanged(setProcessing);

        return () => {
            unsubscribe();
            void macos.setPaymentSessionStateStreaming(false);
            setProcessing(false);
        };
    }, [open]);

    const iapPlans = useMemo<IapPlanOverride[]>(() => {
        if (state.status !== 'ready') return [];
        return state.plans.flatMap((p): IapPlanOverride[] => {
            const value = PLAN_TYPE_MAP[p.planType];
            if (!value) return [];
            return [{ value, displayPrice: p.displayPrice }];
        });
    }, [state]);

    const onboardingContext = useMemo(
        () => ({
            acknowledge: noop,
            launch: noop,
            markCompleted: noop,
            completed: [],
            enabled: true,
            isActive: true,
            steps: [],
            type: OnboardingType.WELCOME,
            selected,
            setSelected,
        }),
        [selected]
    );

    const onPurchase = async () => {
        if (state.status !== 'ready' || processing) return;
        const plan = state.plans.find((p) => PLAN_TYPE_MAP[p.planType] === selected);
        if (!plan) return;

        try {
            const raw = await window.ctxBridge!.macos!.purchaseIAPPlan(plan.id);
            const outcome = JSON.parse(raw) as PurchaseOutcome;

            if (outcome.status === 'success') {
                const userID = authStore.getUserID();
                if (userID) store.dispatch(withRevalidate(getUserAccessIntent(userID)));

                createNotification({ type: 'success', text: c('Info').t`Your purchase was successful` });
                onClose();
            } else if (outcome.status === 'cancelled') {
                createNotification({ type: 'info', text: c('Info').t`Payment cancelled` });
            } else if (outcome.status === 'error') {
                createNotification({
                    type: 'error',
                    text: outcome.message || c('Error').t`Something went wrong. Please try again.`,
                });
            }
        } catch (err) {
            createNotification({ type: 'error', text: err instanceof Error ? err.message : String(err) });
        }
    };

    const planName = PLAN_NAMES[selected];
    const actionText = c('Upsell').t`Get ${planName}`;
    const dismiss = processing ? noop : onClose;

    return (
        <PassModal
            open={open}
            onClose={dismiss}
            onReset={dismiss}
            size="xlarge"
            className="pass-onboarding-modal pass-onboarding-modal-header-background relative"
        >
            {processing && (
                <div
                    className="absolute top-0 left-0 w-full h-full flex items-center justify-center"
                    style={{
                        inset: 0,
                        zIndex: 10,
                        backgroundColor: 'rgba(0, 0, 0, 0.6)',
                        backdropFilter: 'blur(1px)',
                    }}
                >
                    <CircleLoader size="large" />
                </div>
            )}
            <ModalTwoHeader
                closeButtonProps={{ pill: true, icon: true, disabled: processing }}
                className="flex-column"
            />
            <ModalTwoContent>
                <OnboardingContext.Provider value={onboardingContext}>
                    <div className="pass-onboarding-modal--content flex flex-nowrap items-start md:items-center text-left w-full flex-column md:flex-row gap-2 md:gap-6">
                        <div className="md:flex-1 w-full md:w-auto">
                            <p className="text-4xl text-bold m-0 mb-3">{c('Label').t`Unlock premium features`}</p>
                            <div className="color-weak text-pre-wrap m-0">
                                {state.status === 'loading' ? (
                                    <div className="flex justify-center py-4">
                                        <CircleLoader size="medium" />
                                    </div>
                                ) : (
                                    <OnboardingUpgrade.Description iapPlans={iapPlans} />
                                )}
                            </div>
                        </div>
                        <div className="md:flex-1 w-full md:w-auto">
                            <OnboardingUpgrade.Content />
                        </div>
                    </div>
                </OnboardingContext.Provider>
            </ModalTwoContent>
            <ModalTwoFooter className="mt-0">
                <div className="flex justify-end w-full pt-2">
                    <Button
                        className="button-invert"
                        pill
                        shape="solid"
                        onClick={onPurchase}
                        disabled={state.status !== 'ready' || processing}
                        loading={processing}
                    >
                        {actionText}
                    </Button>
                </div>
            </ModalTwoFooter>
        </PassModal>
    );
};
