import type { ReactNode } from 'react';

import type { SignUpFeature } from '../hooks/useGuestPlanChoice';
import { getSignUpMessage, useGuestPlanChoice } from '../hooks/useGuestPlanChoice';
import { getPlanPairNote } from '../lib/planPairs';
import { DropPanel } from './DropPanel';
import { PlanChoice } from './PlanChoice';

interface Props {
    feature: SignUpFeature;
    title: string;
    icon: ReactNode;
}

/**
 * In place of a mode a visitor can't use yet: the plans, recommended first, and the free account, right there rather
 * than behind a button that opens them in a dialog.
 */
export const SignUpPanel = ({ feature, title, icon }: Props) => {
    const choice = useGuestPlanChoice({ canUseFreeAccount: true });
    return (
        <DropPanel icon={icon} title={title} description={getSignUpMessage(feature)} isWide>
            <p className="m-0 lumo-body-small lumo-color-glyph-mid">{getPlanPairNote('paid')}</p>
            <PlanChoice {...choice} />
        </DropPanel>
    );
};
