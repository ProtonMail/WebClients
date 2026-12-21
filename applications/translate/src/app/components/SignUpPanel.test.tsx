import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import { CYCLE, PLANS } from '@proton/payments/core/constants';

import type { AccountContextValue } from '../providers/AccountProvider';
import { AccountContext } from '../providers/AccountProvider';
import { SignUpPanel } from './SignUpPanel';

const api = vi.fn();
vi.mock('@proton/app-context/useSilentApi', () => ({ useSilentApi: () => api }));

let root: Root;
let container: HTMLDivElement;
const account = { isSignedIn: false, signIn: vi.fn(), signUp: vi.fn() } satisfies AccountContextValue;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    api.mockRejectedValue(new Error('offline'));
    account.signUp.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

describe('SignUpPanel', () => {
    it('shows the plans and the free account in place, without a dialog', async () => {
        await act(async () =>
            root.render(
                <AccountContext.Provider value={account}>
                    <SignUpPanel feature="images" title="Translate the text in an image" icon={null} />
                </AccountContext.Provider>
            )
        );
        expect(container.textContent).toContain('Image translation requires a Proton account.');
        const cards = [...container.querySelectorAll('.lumo-plan-tier-card')].map((card) => card.textContent);
        expect(cards).toEqual([
            expect.stringContaining('Lumo Basic'),
            expect.stringContaining('Proton Unlimited'),
            expect.stringContaining('No payment needed'),
        ]);
        expect(document.body.querySelector('[role="dialog"]')).toBeNull();

        const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Get Lumo Basic');
        act(() => button?.click());
        expect(account.signUp).toHaveBeenCalledWith(PLANS.LUMO_BASIC, CYCLE.YEARLY);
    });

    it('shows a placeholder for each card while the prices load', async () => {
        api.mockReturnValue(new Promise(() => {}));
        await act(async () =>
            root.render(
                <AccountContext.Provider value={account}>
                    <SignUpPanel feature="documents" title="Translate a document" icon={null} />
                </AccountContext.Provider>
            )
        );
        const skeleton = container.querySelector('[data-testid="plan-cards-skeleton"]');
        expect(skeleton?.querySelectorAll('.translate-plan-cards > *')).toHaveLength(3);
        expect(container.querySelector('.lumo-plan-tier-card')).toBeNull();
    });
});
