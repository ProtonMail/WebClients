import type { ReactNode } from 'react';

import { SignupLayout } from '../../../shared/layout/SignupLayout';

import './layout.scss';

const GenericStartLayout = ({ children }: { children: ReactNode }) => {
    return <SignupLayout className="generic-signup generic-signup-bg-gradient">{children}</SignupLayout>;
};

export default GenericStartLayout;
