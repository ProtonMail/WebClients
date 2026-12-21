import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import type { AccountContextValue } from '../providers/AccountProvider';
import { AccountContext } from '../providers/AccountProvider';
import { SignUpPanel } from './SignUpPanel';

let root: Root;
let container: HTMLDivElement;
const account = { isSignedIn: false, signIn: vi.fn(), signUp: vi.fn() } satisfies AccountContextValue;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    account.signIn.mockReset();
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
    it('asks for a free account and opens the plans in a dialog, instead of showing them in place', async () => {
        const onShowPlans = vi.fn();
        await act(async () =>
            root.render(
                <AccountContext.Provider value={account}>
                    <SignUpPanel
                        feature="images"
                        title="Translate the text in an image"
                        icon={null}
                        onShowPlans={onShowPlans}
                    />
                </AccountContext.Provider>
            )
        );
        expect(container.textContent).toContain('Image translation requires registering with a free account');
        expect(container.querySelector('.lumo-plan-tier-card')).toBeNull();

        const getButton = (label: string) =>
            [...container.querySelectorAll('button')].find((button) => button.textContent === label);
        act(() => getButton('Get a free account')?.click());
        expect(onShowPlans).toHaveBeenCalled();
        act(() => getButton('Sign in')?.click());
        expect(account.signIn).toHaveBeenCalled();
    });
});
