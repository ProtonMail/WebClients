import { c } from 'ttag';

import { usePlans } from '@proton/account/plans/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import Price from '@proton/components/components/price/Price';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { getPlanByName } from '@proton/payments/core/subscription/plans-map-wrapper';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { getIsB2BAudienceFromPlan } from '@proton/shared/lib/payments/plan/helpers';

/** Which paywall offers the plans: to a free account, paid plans; to a paid account, plans with the Lumo API. */
export type PlanPair = 'paid' | 'api';

const PLAN_PAIRS: Record<PlanPair, readonly [PLANS, PLANS]> = {
    paid: [PLANS.LUMO_BASIC, PLANS.BUNDLE],
    api: [PLANS.LUMO_ULTRA, PLANS.LUMO_BUSINESS],
};

interface Props {
    modalProps: ModalStateProps;
    pair: PlanPair;
}

/**
 * Two plans side by side, each with its price a month on a yearly plan, and the shared checkout for the one chosen.
 * A plan that isn't on sale for the account is left out.
 */
export const PlanPairModal = ({ modalProps, pair }: Props) => {
    const [openSubscriptionModal, isOpening] = useSubscriptionModal();
    const [plansResult] = usePlans();
    const { plansMap, plansMapLoading, preferredCurrency } = usePreferredPlansMap(true);

    const getPlan = (name: PLANS) =>
        plansMap[name] ??
        (plansResult?.plans
            ? getPlanByName(plansResult.plans, name, preferredCurrency, CYCLE.YEARLY, true)
            : undefined);

    const openCheckout = (plan: PLANS) => {
        modalProps.onClose();
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            disablePlanSelection: true,
            maximumCycle: CYCLE.YEARLY,
            plan,
        });
    };

    const offers = PLAN_PAIRS[pair].flatMap((name) => {
        const plan = getPlan(name);
        return plan ? [{ name, plan }] : [];
    });

    const renderOffers = () => {
        if (plansMapLoading) {
            return <Loader />;
        }
        if (!offers.length) {
            return (
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                    {c('Info').t`No plan can be bought here for this account right now.`}
                </p>
            );
        }
        return (
            <div className="flex flex-column md:flex-row flex-nowrap gap-4">
                {offers.map(({ name, plan }) => {
                    const title = plan.Title || PLAN_NAMES[name];
                    const monthly = Math.round((plan.Pricing[CYCLE.YEARLY] ?? 0) / CYCLE.YEARLY);
                    return (
                        <section
                            key={name}
                            className="md:flex-1 flex flex-column flex-nowrap gap-3 p-4 rounded-lg border lumo-border"
                        >
                            <h3 className="m-0 lumo-title-small lumo-color-glyph">{title}</h3>
                            <div>
                                <Price
                                    currency={plan.Currency}
                                    suffix={
                                        getIsB2BAudienceFromPlan(name)
                                            ? c('Suffix').t`/user/month`
                                            : c('Suffix').t`/month`
                                    }
                                >
                                    {monthly}
                                </Price>
                                <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('Info').t`Billed yearly`}</p>
                            </div>
                            <Button
                                color="norm"
                                className="mt-auto"
                                loading={isOpening}
                                onClick={() => openCheckout(name)}
                            >
                                {
                                    // translator: ${title} is the name of a plan, such as "Proton Unlimited"
                                    c('Action').t`Choose ${title}`
                                }
                            </Button>
                        </section>
                    );
                })}
            </div>
        );
    };

    return (
        <ModalTwo {...modalProps} size="medium">
            <ModalTwoHeader title={c('Title').t`Choose a plan`} />
            <ModalTwoContent className="pb-6">{renderOffers()}</ModalTwoContent>
        </ModalTwo>
    );
};
