import type { ReactNode } from 'react';

import { Pill } from '@proton/atoms/Pill/Pill';

/** Small rounded label of the free trial modals, for example "Limited-time offer". */
export const FreeTrialPill = ({ children }: { children: ReactNode }) => (
    <Pill color="var(--primary-major-2)" backgroundColor="var(--primary-minor-2)">
        {children}
    </Pill>
);
