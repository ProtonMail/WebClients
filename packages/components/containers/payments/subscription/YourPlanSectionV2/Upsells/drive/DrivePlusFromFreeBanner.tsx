import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { PlanIcon } from '../../PlanIcon';
import PlanIconName from '../../PlanIconName';
import UpsellMultiBox from '../UpsellMultiBox';

const DrivePlusFromFreeBanner = () => {
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();
    const { plansMap } = usePreferredPlansMap();

    const plan = PLANS.DRIVE;

    const handleGetPlan = () => {
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            plan: plan,
        });
    };

    const drivePlusPlanMaxSpace = humanSize({
        bytes: plansMap[plan]?.MaxSpace ?? 214748364800,
        unit: 'GB',
        fraction: 0,
    });

    const planName = PLAN_NAMES[plan];

    return (
        <UpsellMultiBox
            header={
                <PlanIconName
                    logo={<PlanIcon planName={plan} />}
                    topLine={planName}
                    bottomLine={c('Upsell')
                        .t`Get ${drivePlusPlanMaxSpace} storage for your files, photos and documents, and recover file versions with 10-year file recovery.`}
                />
            }
            headerActionArea={
                <Button color="norm" shape="outline" loading={loadingSubscriptionModal} onClick={handleGetPlan}>
                    {c('Action').t`Upgrade`}
                </Button>
            }
            style="card"
        />
    );
};

export default DrivePlusFromFreeBanner;
