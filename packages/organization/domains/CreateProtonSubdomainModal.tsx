import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import Form from '@proton/components/components/form/Form';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import ProtonSubdomainClaimContent, {
    getProtonSubdomainClaimTitle,
} from '@proton/components/containers/organization/protonSubdomain/ProtonSubdomainClaimContent';
import useProtonSubdomainClaim from '@proton/components/containers/organization/protonSubdomain/useProtonSubdomainClaim';

/**
 * The settings entry point for claiming a Proton subdomain: a standard settings modal with a close button, a
 * one-line title and a horizontal footer, following `DomainModal`. The steps and their bodies are shared with the
 * B2B onboarding entry point through {@link useProtonSubdomainClaim} and {@link ProtonSubdomainClaimContent}; only
 * the footer and where its buttons lead are specific to this modal.
 */
const CreateProtonSubdomainModal = ({ onClose, ...rest }: ModalProps) => {
    const claim = useProtonSubdomainClaim();
    // The success screen's illustration runs edge to edge, so it has no header and no content margins.
    const isSuccess = claim.step === 'success' && !claim.apexError;

    const onSubmit = (() => {
        switch (true) {
            case claim.apexError:
                return onClose;
            case claim.step === 'confirm':
                return claim.confirm;
            case claim.step === 'success':
                return onClose;
            default:
                return claim.submitName;
        }
    })();

    const footer = (() => {
        switch (true) {
            case claim.apexError:
                return (
                    <Button color="norm" fullWidth onClick={onClose}>
                        {c('Action').t`Close`}
                    </Button>
                );
            case claim.step === 'confirm':
                return (
                    <>
                        {/* "Back", not "Cancel": this returns to the form rather than closing the modal. */}
                        <Button onClick={claim.back} disabled={claim.loading}>
                            {c('Action').t`Back`}
                        </Button>
                        <Button color="norm" type="submit" loading={claim.loading}>
                            {c('Action').t`Confirm`}
                        </Button>
                    </>
                );
            case claim.step === 'success':
                return (
                    <Button color="norm" fullWidth type="submit">
                        {c('Action').t`Continue`}
                    </Button>
                );
            default:
                return (
                    <>
                        <Button onClick={onClose} disabled={claim.loading}>
                            {c('Action').t`Cancel`}
                        </Button>
                        <Button color="norm" type="submit" loading={claim.loading} disabled={!claim.canSubmit}>
                            {c('Action').t`Create subdomain`}
                        </Button>
                    </>
                );
        }
    })();

    return (
        <ModalTwo as={Form} onSubmit={onSubmit} onClose={onClose} {...rest}>
            {!isSuccess && <ModalTwoHeader title={getProtonSubdomainClaimTitle(claim)} />}
            <ModalTwoContent unstyled={isSuccess}>
                <ProtonSubdomainClaimContent claim={claim} id="proton-subdomain-name" introClassName="mt-0 mb-6" />
            </ModalTwoContent>
            <ModalTwoFooter>{footer}</ModalTwoFooter>
        </ModalTwo>
    );
};

export default CreateProtonSubdomainModal;
