import type { ReactNode } from 'react';

import { SignupLayout } from '../../../shared/layout/SignupLayout';

import './layout.scss';

const DriveLayout = ({ children }: { children: ReactNode }) => {
    return <SignupLayout className="drive-signup drive-signup-bg-gradient">{children}</SignupLayout>;
};

export default DriveLayout;
