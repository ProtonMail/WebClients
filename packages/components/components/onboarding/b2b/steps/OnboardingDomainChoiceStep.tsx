import { useState } from 'react';

import { c } from 'ttag';

import { createDomain } from '@proton/account/domains/actions';
import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import { InputFieldStacked } from '@proton/atoms/InputFieldStacked/InputFieldStacked';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import useLoading from '@proton/hooks/useLoading';
import { IcGlobe } from '@proton/icons/icons/IcGlobe';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { APPS, BRAND_NAME } from '@proton/shared/lib/constants';
import globeImg from '@proton/styles/assets/img/onboarding/b2b/img-b2b-globe.svg';

import useSettingsLink from '../../../link/useSettingsLink';

interface Props {
    /** Open the Proton subdomain claim step. */
    onClaimSubdomain: () => void;
    /** The admin skipped. */
    onNextStep: () => void;
    /** Closes the whole modal, for when the admin leaves to finish connecting a domain in the settings. */
    onExit: () => void;
}

/**
 * Asks a new organization whether it already owns a domain. Shown only to organizations that may claim a Proton
 * subdomain, so the previous flow is unchanged for everyone else.
 *
 * The domain the admin owns is created here and its DNS records are verified in the domain names settings, where
 * the admin lands next: the verification screens live in the organization package, which depends on this one.
 */
const OnboardingDomainChoiceStep = ({ onClaimSubdomain, onNextStep, onExit }: Props) => {
    const dispatch = useDispatch();
    const goToSettings = useSettingsLink();
    const [loading, withLoading] = useLoading();
    const [domainName, setDomainName] = useState('');
    const [error, setError] = useState('');

    const handleConnectDomain = async () => {
        setError('');

        try {
            await dispatch(createDomain({ name: domainName.trim().toLowerCase() }));
        } catch (e) {
            setError(getApiErrorMessage(e) || c('Error').t`Something went wrong. Please try again.`);
            return;
        }

        goToSettings('/domain-names', APPS.PROTONMAIL);
        onExit();
    };

    return (
        <>
            <ModalTwoHeader
                title={
                    <div className="text-center w-full">
                        <img src={globeImg} alt="" width={72} height={72} />
                        <div className="mt-2">{c('Title').t`Do you already own a domain?`}</div>
                    </div>
                }
                titleClassName="text-4xl"
                subline={c('Description').t`Your team's email addresses will use it, like you@yourdomain.com.`}
                sublineClassName="text-center color-weak mt-2"
                hasClose={false}
            />
            <ModalTwoContent>
                <Form
                    className="mt-8"
                    onSubmit={() => {
                        void withLoading(handleConnectDomain());
                    }}
                >
                    <InputFieldStacked icon={<IcGlobe />}>
                        <InputField
                            id="onboarding-domain-name"
                            unstyled
                            inputClassName="rounded-none"
                            autoFocus
                            autoComplete="off"
                            spellCheck={false}
                            label={c('Label').t`Domain name`}
                            placeholder={c('Placeholder').t`yourdomain.com`}
                            readOnly={loading}
                            value={domainName}
                            onValue={(value: string) => {
                                setDomainName(value);
                                setError('');
                            }}
                            error={error}
                        />
                    </InputFieldStacked>
                    <p className="mt-2 mb-4 text-sm color-weak">{c('Info')
                        .t`You must control this domain's DNS settings to verify ownership.`}</p>
                    <Button color="norm" fullWidth type="submit" loading={loading} disabled={!domainName.trim()}>
                        {c('Action').t`Connect your domain`}
                    </Button>
                </Form>
            </ModalTwoContent>
            <ModalTwoFooter>
                <div className="w-full">
                    <Button fullWidth onClick={onClaimSubdomain} disabled={loading}>
                        {c('Action').t`Use a ${BRAND_NAME} subdomain`}
                    </Button>
                    <Button
                        className="mt-2"
                        shape="ghost"
                        color="norm"
                        fullWidth
                        onClick={onNextStep}
                        disabled={loading}
                    >
                        {c('Action').t`Skip`}
                    </Button>
                    <div className="flex flex-nowrap items-start gap-2 mt-2 color-weak text-sm">
                        <IcInfoCircle className="shrink-0 mt-0.5" />
                        <span>{c('Info').t`You can add a domain or subdomain later in Settings.`}</span>
                    </div>
                </div>
            </ModalTwoFooter>
        </>
    );
};

export default OnboardingDomainChoiceStep;
