import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

interface Props {
    /** Loads the plans again. Omit to hide the retry button. */
    onRetry?: () => void;
    /** Alignment and spacing for the surrounding layout. */
    className?: string;
}

/** Shown wherever Lumo plans and prices failed to load: the plan picker, Settings, and the API page. */
export const PlansLoadError = ({ onRetry, className }: Props) => (
    <div className={clsx('flex flex-column gap-3', className)}>
        <p className="m-0 lumo-body-medium">{c('collider_2025:Error').t`Unable to load plans.`}</p>
        {onRetry && <Button onClick={onRetry}>{c('collider_2025:Action').t`Try again`}</Button>}
    </div>
);
