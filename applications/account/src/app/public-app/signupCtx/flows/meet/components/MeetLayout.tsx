import type { ReactNode } from 'react';

import { SignupLayout } from '../../../shared/layout/SignupLayout';

import './layout.scss';

const MeetLayout = ({ children }: { children: ReactNode }) => {
    return (
        <SignupLayout className="flex-1 min-h-0 w-full meet-signup meet-signup-variables meet-container-padding-x">
            {children}
        </SignupLayout>
    );
};

export default MeetLayout;
