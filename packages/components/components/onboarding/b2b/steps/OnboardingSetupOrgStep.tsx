import { type ChangeEvent, type KeyboardEvent, useState } from 'react';

import { c } from 'ttag';

import { MAX_CHARS_API } from '@proton/account/organization';
import { initOrganization } from '@proton/account/organization/actions';
import { Button } from '@proton/atoms/Button/Button';
import { InputField } from '@proton/atoms/InputField/InputField';
import { InputFieldStacked } from '@proton/atoms/InputFieldStacked/InputFieldStacked';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import { useModalTwoPromise } from '@proton/atoms/Modal/useModalTwo';
import { IcBuildings } from '@proton/icons/icons/IcBuildings';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { unlockPasswordChanges } from '@proton/shared/lib/api/user';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import b2bBuildings from '@proton/styles/assets/img/onboarding/b2b/img-b2b-buildings.svg';

import AuthModal from '../../../../containers/password/AuthModal';
import type { AuthModalResult } from '../../../../containers/password/interface';

interface Props {
    onNextStep: () => void;
}

const OnboardingSetupOrgStep = ({ onNextStep }: Props) => {
    const dispatch = useDispatch();

    const [loading, setLoading] = useState(false);

    const [orgName, setOrgName] = useState('');
    const [error, setError] = useState('');

    const [authModal, showAuthModal] = useModalTwoPromise<undefined, AuthModalResult>();

    const handleChange = ({ target }: ChangeEvent<HTMLInputElement>) => {
        setOrgName(target.value);
        if (error) {
            setError('');
        }
    };

    const handleSubmit = async () => {
        if (error) {
            setError('');
        }

        try {
            await showAuthModal();
            setLoading(true);
            await dispatch(initOrganization({ name: orgName }));
            onNextStep();
        } catch (err) {
            setError(c('Error').t`Something went wrong. Please try again.`);
        }
        setLoading(false);
    };

    return (
        <>
            <ModalTwoHeader
                title={
                    <div className="text-center w-full">
                        <img src={b2bBuildings} alt="" />{' '}
                        <div className="text-center mt-2">{c('Title').t`Welcome to ${BRAND_NAME} for Business`}</div>
                    </div>
                }
                titleClassName="text-4xl"
                subline={c('Description').t`To start, give your organization a name.`}
                sublineClassName="text-center text-2xl color-weak mt-2"
                hasClose={false}
            />
            <ModalTwoContent>
                <div className="py-8">
                    <InputFieldStacked icon={<IcBuildings />} classname="mb-2">
                        <InputField
                            id="organization-name"
                            unstyled
                            inputClassName="rounded-none"
                            autoFocus
                            label={c('Placeholder').t`Organization name`}
                            placeholder={c('Placeholder').t`Your organization name`}
                            disabled={loading}
                            required
                            value={orgName}
                            onChange={handleChange}
                            onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    if (loading) {
                                        return;
                                    }
                                    void handleSubmit();
                                }
                            }}
                            maxLength={MAX_CHARS_API.ORG_NAME}
                            error={error}
                        />
                    </InputFieldStacked>

                    <p className="color-weak mt-2">{c('Info')
                        .t`This is a name or nickname for your organization that your users will see. You can change it anytime.`}</p>
                </div>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button
                    color="norm"
                    fullWidth
                    onClick={handleSubmit}
                    disabled={orgName === '' || loading}
                    loading={loading}
                >
                    {c('Action').t`Continue`}
                </Button>
            </ModalTwoFooter>
            {authModal(({ onResolve, onReject, ...props }) => {
                return (
                    <AuthModal
                        {...props}
                        scope="password"
                        config={unlockPasswordChanges()}
                        onCancel={onReject}
                        onSuccess={onResolve}
                    />
                );
            })}
        </>
    );
};

export default OnboardingSetupOrgStep;
