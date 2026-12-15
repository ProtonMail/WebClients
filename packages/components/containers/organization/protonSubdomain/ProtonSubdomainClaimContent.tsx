import { c } from 'ttag';

import { Loader } from '@proton/atoms/Loader/Loader';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import ProtonSubdomainConfirmContent from './ProtonSubdomainConfirmContent';
import ProtonSubdomainCreateContent from './ProtonSubdomainCreateContent';
import ProtonSubdomainSuccessContent from './ProtonSubdomainSuccessContent';
import ProtonSubdomainUnavailableContent from './ProtonSubdomainUnavailableContent';
import type { ProtonSubdomainClaim } from './useProtonSubdomainClaim';

/** The modal title for the current state of the claim. The success screen has none: its illustration leads. */
export const getProtonSubdomainClaimTitle = (claim: ProtonSubdomainClaim) => {
    switch (true) {
        case claim.apexError || claim.step === 'create':
            return c('Title').t`Create your ${BRAND_NAME} subdomain`;
        case claim.step === 'confirm':
            return c('Title').t`Confirm your subdomain`;
        default:
            return undefined;
    }
};

interface Props {
    claim: ProtonSubdomainClaim;
    /** Id of the name field. Unique per entry point, because both can be mounted in the same document. */
    id: string;
    /** Extra classes for the lead-in on the name form, so each entry point keeps its own typography. */
    introClassName?: string;
}

/**
 * The body of the claim for its current state: the name form, the confirmation, the success screen, or the
 * explanation that subdomains are unavailable, followed by any organization-level refusal.
 *
 * It has no header, footer or form element: the settings modal and the B2B onboarding step frame it in their own
 * chrome (close button or not, horizontal or stacked buttons, where Back and Continue lead), and only that part
 * differs between them.
 */
const ProtonSubdomainClaimContent = ({ claim, id, introClassName }: Props) => {
    const { apex, label } = claim;

    const content = (() => {
        switch (true) {
            case claim.loadingApex:
                return <Loader />;
            case claim.apexError:
                return <ProtonSubdomainUnavailableContent />;
            case claim.step === 'confirm':
                return <ProtonSubdomainConfirmContent name={label} apex={apex} />;
            case claim.step === 'success':
                return <ProtonSubdomainSuccessContent name={label} apex={apex} />;
            default:
                return (
                    <ProtonSubdomainCreateContent
                        id={id}
                        apex={apex}
                        name={claim.name}
                        onName={claim.setName}
                        nameError={claim.nameError}
                        locked={claim.loading}
                        introClassName={introClassName}
                    />
                );
        }
    })();

    return (
        <>
            {content}
            {/* Organization-level refusals are shown wherever the admin is: retyping cannot clear them. */}
            {claim.organizationError && (
                <p className="mt-4 mb-0 color-danger" role="alert">
                    {claim.organizationError}
                </p>
            )}
        </>
    );
};

export default ProtonSubdomainClaimContent;
