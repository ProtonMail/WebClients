import { act, renderHook, waitFor } from '@testing-library/react';

import { CacheType } from '@proton/redux-utilities/interface';

import useProtonSubdomainClaim from './useProtonSubdomainClaim';

const mockApi = vi.fn();
const mockDispatch = vi.fn();
const mockHandleError = vi.fn();
const mockCreateDomain = vi.fn();
const mockDomainsThunk = vi.fn();
let mockApex = { apex: 'onproton.me', loading: false, error: false };
let mockOrganization: { Name: string } | undefined;

vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: () => [mockOrganization] }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => mockDispatch,
}));
vi.mock('@proton/app-context/useSilentApi', () => ({ useSilentApi: () => mockApi }));
vi.mock('../../../hooks/useErrorHandler', () => ({ default: () => mockHandleError }));
vi.mock('./useProtonSubdomainApex', () => ({ default: () => mockApex }));
vi.mock('@proton/account/domains/actions', () => ({
    createDomain: (...args: unknown[]) => mockCreateDomain(...args),
}));
vi.mock('@proton/account/domains', () => ({
    domainsThunk: (...args: unknown[]) => mockDomainsThunk(...args),
}));

/** The shape `getApiError` reads: a rejection from the silent API, not a thrown `Error`. */
const apiError = (status: number, Code: number, Error: string) => ({
    status,
    data: { Code, Error, Details: {} },
});

const renderClaim = (name = 'acme') => {
    const hook = renderHook(() => useProtonSubdomainClaim());
    act(() => {
        hook.result.current.setName(name);
    });
    return hook;
};

/** Takes the flow as far as the confirm step with availability answering "free". */
const renderAtConfirmStep = async (name = 'acme') => {
    const hook = renderClaim(name);
    mockApi.mockResolvedValueOnce({ Code: 1000 });
    await act(async () => {
        hook.result.current.submitName();
    });
    expect(hook.result.current.step).toBe('confirm');
    return hook;
};

describe('useProtonSubdomainClaim', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockApi.mockReset();
        mockApex = { apex: 'onproton.me', loading: false, error: false };
        mockOrganization = undefined;
        mockDispatch.mockImplementation((action) => action);
        mockCreateDomain.mockReturnValue(Promise.resolve({ ID: 'domain-id' }));
    });

    it('pre-fills the name from the organization name', () => {
        mockOrganization = { Name: 'Acme & Co. GmbH' };

        const { result } = renderHook(() => useProtonSubdomainClaim());

        expect(result.current.name).toBe('acme-co-gmbh');
    });

    describe('availability', () => {
        it('refuses a malformed name without asking the server', async () => {
            const hook = renderClaim('not a label');

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(mockApi).not.toHaveBeenCalled();
            expect(hook.result.current.step).toBe('create');
            expect(hook.result.current.nameError).toBe('Use lowercase letters, numbers, and hyphens.');
        });

        it('lowercases and trims the name instead of refusing capital letters, as the server does', async () => {
            const hook = await renderAtConfirmStep('  NewTec-Solutions ');

            expect(hook.result.current.label).toBe('newtec-solutions');
            expect(mockApi).toHaveBeenCalledWith(
                expect.objectContaining({ params: { Name: 'newtec-solutions.onproton.me' } })
            );
        });

        it('asks about the full name, not the label', async () => {
            await renderAtConfirmStep('acme');

            expect(mockApi).toHaveBeenCalledWith(expect.objectContaining({ params: { Name: 'acme.onproton.me' } }));
        });

        it('proceeds to the confirm step when the request itself fails, and lets the claim decide', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce(new Error('Network error'));

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.step).toBe('confirm');
            // Never "that subdomain is taken": a request that did not complete is not an answer.
            expect(hook.result.current.nameError).toBe('');
            expect(hook.result.current.organizationError).toBe('');
        });

        it('proceeds to the confirm step on a 5xx', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce({ status: 500, data: undefined });

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.step).toBe('confirm');
            expect(hook.result.current.nameError).toBe('');
        });

        it('proceeds to the confirm step when the availability route is rate limited', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce(apiError(429, 2028, 'Too many subdomains tested recently'));

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.step).toBe('confirm');
            expect(hook.result.current.nameError).toBe('');
        });

        it('stays on the form and shows the inline error when the name is refused', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce(apiError(409, 2500, 'Domain setup failed or domain is already in use'));

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.step).toBe('create');
            expect(hook.result.current.nameError).toBe('That subdomain is taken. Choose a different one.');
        });

        it('shows an invalid-format answer from the server under the field', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce(apiError(422, 2059, 'Invalid domain name'));

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.step).toBe('create');
            expect(hook.result.current.nameError).toBe('Use lowercase letters, numbers, and hyphens.');
        });

        it('shows an organization-level refusal at modal level and stays on the form', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce(apiError(422, 2011, 'Your organization already has a Proton subdomain'));

            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.step).toBe('create');
            expect(hook.result.current.nameError).toBe('');
            expect(hook.result.current.organizationError).toBe('Your organization already has a Proton subdomain');
        });

        it('clears a previous refusal before asking again, so a stale message cannot be read as the answer', async () => {
            const hook = renderClaim();
            mockApi.mockRejectedValueOnce(apiError(409, 2500, 'Domain setup failed or domain is already in use'));
            await act(async () => {
                hook.result.current.submitName();
            });
            expect(hook.result.current.nameError).not.toBe('');

            mockApi.mockImplementationOnce(async () => {
                // The stale error is gone while the request is in flight, not only once it has answered.
                expect(hook.result.current.nameError).toBe('');
                return { Code: 1000 };
            });
            await act(async () => {
                hook.result.current.submitName();
            });

            expect(hook.result.current.nameError).toBe('');
            expect(hook.result.current.step).toBe('confirm');
        });
    });

    describe('claim', () => {
        it('claims the full, normalized name and reaches the success step', async () => {
            const hook = await renderAtConfirmStep('Acme');

            await act(async () => {
                hook.result.current.confirm();
            });

            expect(mockCreateDomain).toHaveBeenCalledWith({ name: 'acme.onproton.me' });
            expect(hook.result.current.step).toBe('success');
            expect(mockHandleError).not.toHaveBeenCalled();
        });

        it('reports a successful claim as a success even if nothing is returned', async () => {
            // The thunk resolves once the domain exists; whatever it refreshes afterwards is not the claim.
            const hook = await renderAtConfirmStep();
            mockCreateDomain.mockReturnValue(Promise.resolve(undefined));

            await act(async () => {
                hook.result.current.confirm();
            });

            expect(hook.result.current.step).toBe('success');
        });

        it('sends the admin back to the form when the name is refused at the claim', async () => {
            const hook = await renderAtConfirmStep();
            mockCreateDomain.mockReturnValue(
                Promise.reject(apiError(409, 2500, 'Domain setup failed or domain is already in use'))
            );

            await act(async () => {
                hook.result.current.confirm();
            });

            expect(hook.result.current.step).toBe('create');
            expect(hook.result.current.nameError).toBe('That subdomain is taken. Choose a different one.');
        });

        it('never reaches the success step when the claim fails in transport', async () => {
            const hook = await renderAtConfirmStep();
            mockCreateDomain.mockReturnValue(Promise.reject(new Error('Network error')));

            await act(async () => {
                hook.result.current.confirm();
            });

            expect(hook.result.current.step).toBe('confirm');
            expect(mockHandleError).toHaveBeenCalled();
        });

        it('keeps a locked organization on the confirm step, because retyping cannot fix it', async () => {
            const hook = await renderAtConfirmStep();
            mockCreateDomain.mockReturnValue(Promise.reject(apiError(409, 2502, 'Organization is locked')));

            await act(async () => {
                hook.result.current.confirm();
            });

            expect(hook.result.current.step).toBe('confirm');
            expect(hook.result.current.nameError).toBe('');
            expect(mockHandleError).toHaveBeenCalled();
        });

        it('keeps an organization-level refusal on the confirm step and shows the server message', async () => {
            const hook = await renderAtConfirmStep();
            mockCreateDomain.mockReturnValue(Promise.reject(apiError(422, 2011, 'Number of domains exceeds limit')));

            await act(async () => {
                hook.result.current.confirm();
            });

            expect(hook.result.current.step).toBe('confirm');
            expect(hook.result.current.organizationError).toBe('Number of domains exceeds limit');
            expect(mockHandleError).not.toHaveBeenCalled();
        });

        it('refreshes the domains list on an organization-level refusal, as a co-admin may have claimed first', async () => {
            const hook = await renderAtConfirmStep();
            mockCreateDomain.mockReturnValue(
                Promise.reject(apiError(422, 2011, 'Your organization already has a Proton subdomain'))
            );

            await act(async () => {
                hook.result.current.confirm();
            });

            await waitFor(() => expect(mockDomainsThunk).toHaveBeenCalledWith({ cache: CacheType.None }));
            expect(hook.result.current.step).toBe('confirm');
        });
    });

    describe('apex', () => {
        it('cannot submit before the apex is known', () => {
            mockApex = { apex: '', loading: true, error: false };
            const hook = renderHook(() => useProtonSubdomainClaim());
            act(() => {
                hook.result.current.setName('acme');
            });

            expect(hook.result.current.canSubmit).toBe(false);
            expect(hook.result.current.loadingApex).toBe(true);
        });

        it('reports an unusable apex, rather than offering a form that can never be submitted', () => {
            mockApex = { apex: '', loading: false, error: true };
            const hook = renderHook(() => useProtonSubdomainClaim());

            expect(hook.result.current.apexError).toBe(true);
        });
    });
});
