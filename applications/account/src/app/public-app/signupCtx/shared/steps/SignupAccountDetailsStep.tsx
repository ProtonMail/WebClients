import type { ComponentType, ReactNode } from 'react';

import type { APP_NAMES } from '@proton/shared/lib/constants';

import { useSignup } from '../../context/SignupContext';
import { SignupAside } from '../layout/SignupAside';
import { SignupFooter } from '../layout/SignupFooter';
import { SignupHeader } from '../layout/SignupHeader';
import { SignupMain } from '../layout/SignupMain';
import { SignupWrapper } from '../layout/SignupWrapper';

import '../styles/arizona.scss';

interface SignupAccountDetailsStepProps {
    /** The flow's layout, which applies its own classes to `SignupLayout` */
    layout: ComponentType<{ children: ReactNode }>;
    /** The product shown in the header and used by the footer links. Without it, the generic Proton ones are shown */
    app?: APP_NAMES;
    /** Minimum height of the centred content, that is the viewport minus the header and the footer */
    minHeight: string;
    /** What goes next to the form, e.g. the pricing card */
    aside?: ReactNode;
    /** The account details form */
    children: ReactNode;
}

export const SignupAccountDetailsStep = ({
    layout: Layout,
    app,
    minHeight,
    aside,
    children,
}: SignupAccountDetailsStepProps) => {
    const { loginUrl } = useSignup();

    return (
        <Layout>
            <SignupHeader app={app} signInHref={loginUrl} />

            <SignupWrapper minHeight={minHeight}>
                <SignupMain>{children}</SignupMain>
                {aside && <SignupAside>{aside}</SignupAside>}
            </SignupWrapper>

            <SignupFooter app={app} />
        </Layout>
    );
};
