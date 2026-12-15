import { useState } from 'react';

import { domainsThunk } from '@proton/account/domains';
import { createDomain } from '@proton/account/domains/actions';
import { useOrganization } from '@proton/account/organization/hooks';
import { useSilentApi } from '@proton/app-context/useSilentApi';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { CacheType } from '@proton/redux-utilities/interface';
import { querySubdomainAvailable } from '@proton/shared/lib/api/domains';

import useErrorHandler from '../../../hooks/useErrorHandler';
import { getProtonSubdomainLabelSuggestion } from './getProtonSubdomainLabelSuggestion';
import { isValidProtonSubdomainLabel } from './isValidProtonSubdomainLabel';
import { getInvalidProtonSubdomainNameMessage, getProtonSubdomainRejection } from './protonSubdomainErrors';
import useProtonSubdomainApex from './useProtonSubdomainApex';

type ProtonSubdomainClaimStep = 'create' | 'confirm' | 'success';

/**
 * Every step of claiming a subdomain, with no modal chrome of its own: the field state, the format check, the
 * advisory availability call, the claim, and the mapping from API refusals to what the admin is shown.
 *
 * Settings and B2B onboarding run exactly these steps but render them in two different modal shells, so the shells
 * own their own titles, footers and close buttons and share this hook.
 */
const useProtonSubdomainClaim = () => {
    const dispatch = useDispatch();
    const api = useSilentApi();
    const handleError = useErrorHandler();
    const { apex, loading: loadingApex, error: apexError } = useProtonSubdomainApex();

    const [organization] = useOrganization();

    const [step, setStep] = useState<ProtonSubdomainClaimStep>('create');
    const [name, setNameState] = useState(() => getProtonSubdomainLabelSuggestion(organization?.Name ?? ''));
    const [nameError, setNameError] = useState('');
    const [organizationError, setOrganizationError] = useState('');
    const [loading, withLoading] = useLoading();

    /** The server lowercases names itself, so capital letters and stray spaces are not worth refusing. */
    const label = name.trim().toLowerCase();

    const setName = (value: string) => {
        setNameState(value);
        setNameError('');
    };

    /**
     * Returns the level the server refused at, or `undefined` when the error is not an answer about this name:
     * a transport failure, a rate limit, `2502 IS_LOCKED`, `2026` or a 5xx, which the caller handles itself.
     */
    const handleRejection = (error: unknown) => {
        const rejection = getProtonSubdomainRejection(error);

        switch (rejection?.level) {
            case 'name':
                setNameError(rejection.message);
                return rejection.level;
            case 'organization':
                setOrganizationError(rejection.message);
                // A co-admin may have claimed the organization's one subdomain in the meantime.
                void dispatch(domainsThunk({ cache: CacheType.None }));
                return rejection.level;
            default:
                return undefined;
        }
    };

    /**
     * Checks the format, then asks the server once whether the name is free. A request that never completes
     * (offline, 5xx, rate limited) is not an answer, so the flow moves on and lets the claim decide.
     */
    const submitName = async () => {
        // Clearing both first, so neither the refusal of a previous attempt nor one the admin has already come
        // back from can be read as the answer to this request.
        setNameError('');
        setOrganizationError('');

        if (!isValidProtonSubdomainLabel(label)) {
            setNameError(getInvalidProtonSubdomainNameMessage());
            return;
        }

        try {
            await api(querySubdomainAvailable(`${label}.${apex}`));
        } catch (error) {
            if (handleRejection(error)) {
                return;
            }
        }

        setStep('confirm');
    };

    /**
     * The claim is the authority: availability took no lock, so the name can have gone between the two steps.
     *
     * Only a refusal about the *name* sends the admin back to the form, because only a different name can fix it.
     * An organization-level refusal, a locked organization (`2502`, retryable) or a 5xx leave the confirmation in
     * place, so confirming again is one click rather than retyping a name that was never the problem. A failure of
     * any kind never reaches the success step.
     */
    const confirm = async () => {
        setOrganizationError('');

        try {
            await dispatch(createDomain({ name: `${label}.${apex}` }));
        } catch (error) {
            switch (handleRejection(error)) {
                case 'name':
                    setStep('create');
                    break;
                case 'organization':
                    // Already shown at modal level; the confirmation stays in place.
                    break;
                default:
                    handleError(error);
            }
            return;
        }

        setStep('success');
    };

    return {
        apex,
        loadingApex,
        apexError,
        step,
        /** What the admin typed, for the field. */
        name,
        /** The normalized label that is checked and claimed, for everything that reads the name back. */
        label,
        setName,
        nameError,
        organizationError,
        loading,
        canSubmit: label.length > 0 && apex.length > 0,
        submitName: () => {
            void withLoading(submitName());
        },
        confirm: () => {
            void withLoading(confirm());
        },
        back: () => setStep('create'),
    };
};

export type ProtonSubdomainClaim = ReturnType<typeof useProtonSubdomainClaim>;

export default useProtonSubdomainClaim;
