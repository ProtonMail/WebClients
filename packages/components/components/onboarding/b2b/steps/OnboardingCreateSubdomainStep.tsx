import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';

import ProtonSubdomainClaimContent, {
    getProtonSubdomainClaimTitle,
} from '../../../../containers/organization/protonSubdomain/ProtonSubdomainClaimContent';
import useProtonSubdomainClaim from '../../../../containers/organization/protonSubdomain/useProtonSubdomainClaim';

/**
 * The step owns the form but its primary button lives in the modal footer, outside it, so the button is tied back
 * to the form by id. The modal itself belongs to `B2BOnboardingModal` and cannot be the form element here.
 */
const FORM_ID = 'onboarding-create-subdomain-form';

interface Props {
    /** Return to the domain choice step. */
    onBack: () => void;
    /** Continue to the feature list, whether or not a subdomain was claimed. */
    onNextStep: () => void;
}

/**
 * The B2B onboarding entry point for claiming a Proton subdomain: no close button and a stacked, full-width
 * footer, following the other steps of `B2BOnboardingModal`. The steps and their bodies are shared with the
 * settings modal through {@link useProtonSubdomainClaim} and {@link ProtonSubdomainClaimContent}; only the footer
 * and where its buttons lead are specific to this step.
 */
const OnboardingCreateSubdomainStep = ({ onBack, onNextStep }: Props) => {
    const claim = useProtonSubdomainClaim();
    // The success screen's illustration runs edge to edge, so it has no header and no content margins.
    const isSuccess = claim.step === 'success' && !claim.apexError;

    const onSubmit = (() => {
        switch (true) {
            case claim.apexError:
                return onBack;
            case claim.step === 'confirm':
                return claim.confirm;
            case claim.step === 'success':
                return onNextStep;
            default:
                return claim.submitName;
        }
    })();

    const footer = (() => {
        switch (true) {
            case claim.apexError:
                return (
                    <Button color="norm" fullWidth onClick={onBack}>
                        {c('Action').t`Back`}
                    </Button>
                );
            case claim.step === 'confirm':
                return (
                    <>
                        <Button color="norm" fullWidth type="submit" form={FORM_ID} loading={claim.loading}>
                            {c('Action').t`Confirm`}
                        </Button>
                        <Button className="mt-2" fullWidth onClick={claim.back} disabled={claim.loading}>
                            {c('Action').t`Back`}
                        </Button>
                    </>
                );
            case claim.step === 'success':
                return (
                    <Button color="norm" fullWidth onClick={onNextStep}>
                        {c('Action').t`Continue`}
                    </Button>
                );
            default:
                return (
                    <>
                        <Button
                            color="norm"
                            fullWidth
                            type="submit"
                            form={FORM_ID}
                            loading={claim.loading}
                            disabled={!claim.canSubmit}
                        >
                            {c('Action').t`Create subdomain`}
                        </Button>
                        <Button className="mt-2" fullWidth onClick={onBack} disabled={claim.loading}>
                            {c('Action').t`Back`}
                        </Button>
                    </>
                );
        }
    })();

    return (
        <>
            {!isSuccess && (
                <ModalTwoHeader
                    title={getProtonSubdomainClaimTitle(claim)}
                    titleClassName="text-4xl"
                    hasClose={false}
                />
            )}
            <ModalTwoContent unstyled={isSuccess}>
                <Form id={FORM_ID} onSubmit={onSubmit}>
                    <ProtonSubdomainClaimContent
                        claim={claim}
                        id="onboarding-proton-subdomain-name"
                        introClassName="mt-0 mb-6 color-weak"
                    />
                </Form>
            </ModalTwoContent>
            <ModalTwoFooter className="flex-column">{footer}</ModalTwoFooter>
        </>
    );
};

export default OnboardingCreateSubdomainStep;
