import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';

import Content from '../../../layout/Content';
import Header from '../../../layout/Header';
import type { ForgotPasswordStepProps } from '../../wizard/forgotPasswordStep';

export const MemberResumingReset = ({ onBack }: ForgotPasswordStepProps) => {
    return (
        <>
            <Header title={c('Title').t`Recover account`} onBack={onBack} />
            <Content>
                <div className="flex flex-column gap-4" aria-busy="true">
                    <SkeletonLoader width="80%" height="1.25rem" index={0} />
                    <SkeletonLoader width="100%" height="3rem" index={1} />
                    <SkeletonLoader width="100%" height="3rem" index={2} />
                    <SkeletonLoader width="100%" height="3rem" index={3} className="mt-2" />
                </div>
            </Content>
        </>
    );
};
