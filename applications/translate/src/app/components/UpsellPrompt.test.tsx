import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import { CYCLE, PLANS } from '@proton/payments/core/constants';

import type { AccountContextValue } from '../providers/AccountProvider';
import { AccountContext } from '../providers/AccountProvider';
import { TierProvider } from '../providers/TierProvider';
import type { UpsellReason } from './UpsellPrompt';
import { UpsellPrompt } from './UpsellPrompt';

const api = vi.fn();
vi.mock('@proton/app-context/useSilentApi', () => ({ useSilentApi: () => api }));

const plan = (Name: PLANS, Title: string, monthly: number, yearly: number) => ({
    Name,
    Title,
    Currency: 'CHF',
    Type: 1,
    MaxSpace: 0,
    Pricing: { [CYCLE.MONTHLY]: monthly, [CYCLE.YEARLY]: yearly },
});

const answerPlans = () =>
    api.mockImplementation(({ url }: { url: string }) =>
        Promise.resolve(
            url.endsWith('status')
                ? { CountryCode: 'CH', VendorStates: {} }
                : {
                      Plans: [
                          plan(PLANS.LUMO_BASIC, 'Lumo Basic', 1299, 11988),
                          plan(PLANS.BUNDLE, 'Proton Unlimited', 1299, 11988),
                      ],
                  }
        )
    );

let root: Root;
let container: HTMLDivElement;
const account = { isSignedIn: false, signIn: vi.fn(), signUp: vi.fn() } satisfies AccountContextValue;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    api.mockReset();
    account.signIn.mockReset();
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

const render = async (reason: UpsellReason) => {
    const onClose = vi.fn();
    await act(async () =>
        root.render(
            <AccountContext.Provider value={account}>
                <TierProvider tier="free">
                    <UpsellPrompt reason={reason} open onClose={onClose} />
                </TierProvider>
            </AccountContext.Provider>
        )
    );
    const buttons = [...document.body.querySelectorAll('button')];
    const getButton = (label: string) => buttons.find((button) => button.textContent === label);
    const cards = [...document.body.querySelectorAll('.lumo-plan-tier-card')];
    return { onClose, getButton, cards: cards.map((card) => card.textContent ?? '') };
};

describe('UpsellPrompt for a visitor', () => {
    it('leads with Lumo Basic, recommended, and Proton Unlimited at their yearly prices, then the free account', async () => {
        answerPlans();
        const { cards } = await render('images');
        expect(cards).toHaveLength(3);
        expect(cards[0]).toContain('Recommended');
        expect(cards[0]).toContain('Lumo Basic');
        expect(cards[0]).toContain('119.88 billed yearly');
        expect(cards[1]).toContain('Proton Unlimited');
        // What each plan may translate, without its limits.
        for (const card of cards.slice(0, 2)) {
            expect(card).toContain('Longer texts and more translations');
            expect(card).toContain('Careful translations');
            expect(card).not.toMatch(/\d+ (translations|images|documents) a month/);
        }
        expect(cards[2]).toContain('Translate text, images and documents');
        expect(cards[2]).not.toMatch(/characters|a month/);
        expect(cards[2]).toContain('No payment needed');
    });

    it('signs up for a free account, or with the plan chosen and its billing cycle', async () => {
        answerPlans();
        const { getButton, onClose } = await render('images');
        act(() => getButton('Start for free')?.click());
        expect(account.signUp).toHaveBeenLastCalledWith();
        act(() => getButton('Get Proton Unlimited')?.click());
        expect(account.signUp).toHaveBeenLastCalledWith(PLANS.BUNDLE, CYCLE.YEARLY);
        expect(onClose).toHaveBeenCalled();
    });

    it('switches the prices to monthly, and signs up for monthly billing', async () => {
        answerPlans();
        const { getButton } = await render('images');
        act(() => [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Monthly')?.click());
        const cards = [...document.body.querySelectorAll('.lumo-plan-tier-card')].map((card) => card.textContent);
        expect(cards[0]).toContain('12.99');
        expect(cards[0]).not.toContain('billed yearly');
        act(() => getButton('Get Lumo Basic')?.click());
        expect(account.signUp).toHaveBeenLastCalledWith(PLANS.LUMO_BASIC, CYCLE.MONTHLY);
    });

    it('leaves out the free account where only a paid plan helps', async () => {
        answerPlans();
        const { cards } = await render('careful');
        expect(cards).toHaveLength(2);
    });

    it('has no sign-in link', async () => {
        answerPlans();
        const { getButton } = await render('images');
        expect(getButton('Sign in')).toBeUndefined();
    });

    it('still offers the plans, without prices, when they cannot be loaded', async () => {
        api.mockRejectedValue(new Error('offline'));
        const { cards } = await render('documents');
        expect(cards).toHaveLength(3);
        expect(cards[0]).toContain('Lumo Basic');
        expect(cards[0]).toContain('Price unavailable');
    });
});
