import type { ReactNode } from 'react';

/** Small rounded label of the free trial modals, for example "Limited-time offer". */
export const FreeTrialPill = ({ children }: { children: ReactNode }) => (
    <span className="free-trial-byoe-pill text-sm text-bold rounded-full px-2 py-1">{children}</span>
);
