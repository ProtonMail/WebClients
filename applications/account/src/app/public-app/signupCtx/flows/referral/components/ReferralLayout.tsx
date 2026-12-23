import type { ReactNode } from 'react';

import { SignupLayout } from '../../../shared/layout/SignupLayout';

import './layout.scss';

const ReferralLayout = ({ children }: { children: ReactNode }) => {
    return <SignupLayout className="referral-signup referral-signup-bg-gradient">{children}</SignupLayout>;
};

export default ReferralLayout;
