import type { ReactNode } from 'react';

import { SignupLayout } from '../../../shared/layout/SignupLayout';

import './layout.scss';

const MailLayout = ({ children }: { children: ReactNode }) => {
    return <SignupLayout className="mail-signup mail-signup-bg-gradient">{children}</SignupLayout>;
};

export default MailLayout;
