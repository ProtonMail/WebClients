import type { ComponentType, ReactNode } from 'react';

import type { APP_NAMES } from '@proton/shared/lib/constants';

import RecoveryStepContent from '../../containers/recovery/RecoveryStepContent';
import { SignupHeader } from '../layout/SignupHeader';

interface SignupRecoveryPhraseStepProps {
    /** The flow's layout, which applies its own classes to `SignupLayout` */
    layout: ComponentType<{ children: ReactNode }>;
    /** The product shown in the header. Without it, the header shows the Proton logo */
    app?: APP_NAMES;
    /** Minimum height of the centred content, that is the viewport minus the header and the footer */
    minHeight: string;
    onContinue: () => void;
}

export const SignupRecoveryPhraseStep = ({
    layout: Layout,
    app,
    minHeight,
    onContinue,
}: SignupRecoveryPhraseStepProps) => {
    return (
        <Layout>
            <SignupHeader app={app} />
            <div
                className="flex flex-column flex-nowrap min-h-custom justify-center"
                style={{ '--min-h-custom': minHeight }}
            >
                <div className="flex items-center justify-center h-full">
                    <div className="flex flex-column md:flex-row flex-nowrap items-center justify-center w-full p-4">
                        <div className="mx-auto w-full max-w-custom" style={{ '--max-w-custom': '27rem' }}>
                            <RecoveryStepContent onContinue={onContinue} />
                        </div>
                    </div>
                </div>
            </div>
        </Layout>
    );
};
