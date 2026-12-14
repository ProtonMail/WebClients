import { c } from 'ttag';

import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';
import { IcCross } from '@proton/icons/icons/IcCross';
import clsx from '@proton/utils/clsx';

import type { GatewayNameRule } from './gatewayNameRules';

interface Props {
    rules: readonly GatewayNameRule[];
}

export const GatewayNameChecklist = ({ rules }: Props) => (
    <ul className="unstyled m-0 text-sm" aria-label={c('Label').t`Gateway name requirements`}>
        {rules.map(({ id, label, met }) => (
            <li
                key={id}
                className={clsx('flex flex-nowrap items-center gap-2', met ? 'color-success' : 'color-danger')}
            >
                {met ? <IcCheckmark className="shrink-0" /> : <IcCross className="shrink-0" />}
                <span>{label}</span>
            </li>
        ))}
    </ul>
);
