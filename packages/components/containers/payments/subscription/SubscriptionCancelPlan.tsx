import { c } from 'ttag';

import { IcArrowDown } from '@proton/icons/icons/IcArrowDown';
import { IcArrowUp } from '@proton/icons/icons/IcArrowUp';
import type { PlanCardFeatureDefinition } from '@proton/payments-hooks/features/interface';
import clsx from '@proton/utils/clsx';

import { PlanCardFeatureList } from './PlanCardFeatures';

import './SubscriptionCancelPlan.scss';

interface Props {
    name: string;
    features: PlanCardFeatureDefinition[];
    downgrade?: boolean;
    className?: string;
}

const SubscriptionCancelPlan = ({ name, features, downgrade = false, className }: Props) => {
    return (
        <div className={clsx('rounded border p-6', className)}>
            <div className="mb-2">
                <h3 className="text-bold text-capitalize" id={`desc_${name}`}>
                    {name}
                </h3>
                <span className="color-weak text-sm">
                    {downgrade ? c('Info').t`Current plan` : c('Info').t`Downgrade`}
                </span>
            </div>
            <PlanCardFeatureList
                icon={downgrade ? <IcArrowUp className="color-success" /> : <IcArrowDown />}
                features={features}
            />
        </div>
    );
};

export default SubscriptionCancelPlan;
