import { APPS } from '@proton/shared/lib/constants';

import RecoveryStepContent from '../../../containers/recovery/RecoveryStepContent';
import { SignupHeader } from '../../../shared/layout/SignupHeader';
import MailLayout from '../components/MailLayout';

const RecoveryPhraseStep = ({ onContinue }: { onContinue: () => void }) => {
    return (
        <MailLayout>
            <SignupHeader app={APPS.PROTONMAIL} />
            <div
                className="flex flex-column flex-nowrap min-h-custom justify-center"
                style={{ '--min-h-custom': 'calc(100vh - 9rem)' }}
            >
                <div className="flex items-center justify-center h-full">
                    <div className="flex flex-column md:flex-row flex-nowrap items-center justify-center w-full p-4">
                        <div className="mx-auto w-full max-w-custom" style={{ '--max-w-custom': '27rem' }}>
                            <RecoveryStepContent onContinue={onContinue} />
                        </div>
                    </div>
                </div>
            </div>
        </MailLayout>
    );
};

export default RecoveryPhraseStep;
