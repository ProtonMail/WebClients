import RecoveryStepContent from '../../../containers/recovery/RecoveryStepContent';
import { SignupHeader } from '../../../shared/layout/SignupHeader';
import ReferralLayout from '../components/ReferralLayout';

const RecoveryPhraseStep = ({ onContinue }: { onContinue: () => void }) => {
    return (
        <ReferralLayout>
            <SignupHeader />
            <div
                className="flex flex-column flex-nowrap accountDetailsStep min-h-custom justify-center"
                style={{ '--min-h-custom': 'calc(100vh - 4.25rem - 3.75rem)' }}
            >
                <div className="flex items-center justify-center h-full">
                    <div className="flex flex-column md:flex-row flex-nowrap items-center justify-center w-full p-4">
                        <div className="mx-auto w-full max-w-custom" style={{ '--max-w-custom': '27rem' }}>
                            <RecoveryStepContent onContinue={onContinue} />
                        </div>
                    </div>
                </div>
            </div>
        </ReferralLayout>
    );
};

export default RecoveryPhraseStep;
