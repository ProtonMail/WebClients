import type { FC } from 'react';

import clsx from '@proton/utils/clsx';

import { CardContent } from '../Layout/Card/CardContent';
import type { FeatureType } from './types';

/** Lists switch to two columns past this many features */
export const PLAN_FEATURES_GRID_THRESHOLD = 5;

type Props = { features: FeatureType[] };

export const UpsellPlanFeatures: FC<Props> = ({ features }) => (
    <div
        className={clsx(
            'border border-weak p-4 w-full rounded-xl',
            features.length > PLAN_FEATURES_GRID_THRESHOLD && 'grid grid-cols-1 md:grid-cols-2'
        )}
    >
        {features.map(({ label, icon: Icon }) => (
            <CardContent
                key={label}
                className="p-2 text-lg color-primary"
                icon={Icon && <Icon size={5} />}
                title={label}
                ellipsis
            />
        ))}
    </div>
);
