import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { escapeRegex } from '@proton/shared/lib/helpers/regex';

const region = (id: string) => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Region #${id} is not rendered`);
    return within(element);
};

export const sidebar = () => region('pass-sidebar');
export const itemList = () => region('pass-sub-sidebar');
export const itemView = () => region('content');

/** Sidebar entries render their item count after the name */
const selectSidebarEntry = async (name: string) =>
    userEvent.click(await sidebar().findByRole('button', { name: new RegExp(`^${escapeRegex(name)}`) }));

export const selectVault = selectSidebarEntry;
export const openTrash = () => selectSidebarEntry('Trash');

export const openItem = async (name: string) => {
    await userEvent.click(await itemList().findByText(name));
    await itemView().findByRole('heading', { name });
};

const getField = (label: string) => {
    const field = itemView().getByText(label).closest<HTMLElement>('[role="button"]');
    if (!field) throw new Error(`No copyable field labelled "${label}"`);
    return field;
};

export const copyField = (label: string) => userEvent.click(getField(label));

export const findNotification = (text: string) => screen.findByText(text);

/** Picks an entry in the item view "More options" menu */
export const runItemAction = async (action: string) => {
    await userEvent.click(itemView().getByRole('button', { name: 'More options' }));
    await userEvent.click(await screen.findByRole('button', { name: action }));
};

/** Fills form inputs by label, replacing any current value. Labels match
 * by prefix: some carry a computed suffix (`Password · Strong`) */
export const fillForm = async (values: Record<string, string>) => {
    for (const [label, value] of Object.entries(values)) {
        const input = await screen.findByLabelText(new RegExp(`^${escapeRegex(label)}`));
        await userEvent.clear(input);
        await userEvent.type(input, value);
    }
};

export const submitForm = async (action: string) => userEvent.click(screen.getByRole('button', { name: action }));

export type LoginFormValues = { name: string; email?: string; password?: string };

const intoLoginForm = ({ name, email, password }: Partial<LoginFormValues>) =>
    Object.fromEntries(
        Object.entries({ Title: name, 'Email or username': email, Password: password }).filter(
            ([, value]) => value !== undefined
        )
    ) as Record<string, string>;

export const openNewItemForm = async (type: string) => {
    await userEvent.click(screen.getByRole('button', { name: /Create item/ }));
    await userEvent.click(await screen.findByRole('button', { name: type }));
};

export const createLogin = async (values: LoginFormValues) => {
    await openNewItemForm('Login');
    await fillForm(intoLoginForm(values));
    await submitForm('Create login');
    await itemView().findByRole('heading', { name: values.name });
};

export const UNLOCK_PROMPT = /Unlock .* with your .* password/;

/** Lock screen asking for the account password. Offline, the submit button says so:
 * the screen is the user-visible outcome of an outage with offline mode enabled. */
export const findOfflinePasswordPrompt = async () => {
    await screen.findByText(UNLOCK_PROMPT, undefined, { timeout: 30_000 });
    return screen.findByRole('button', { name: 'Continue offline' });
};

const UNLOCK_ATTEMPTS = 3;

/** The password input has no label: it is the only password field of the lock screen.
 * `PasswordUnlock` remounts its form whenever connectivity changes while not online
 * (`useUnlockGuard` → `rerender`), which an outage does while the prompt is shown. Nodes
 * looked up earlier are then detached: typing or clicking on them does nothing. So the
 * input and the submit button are looked up right before use, and the sequence starts
 * over if the form was remounted meanwhile. */
export const unlockWithPassword = async (password: string) => {
    /** `user-event` waits on a timer between keystrokes: with fake timers it must advance them */
    const fakeTimers = 'clock' in setTimeout;
    const user = userEvent.setup(fakeTimers ? { advanceTimers: (ms) => vi.advanceTimersByTime(ms) } : {});

    for (let attempt = 0; attempt < UNLOCK_ATTEMPTS; attempt++) {
        const input = document.querySelector<HTMLInputElement>('input[name="password"]');
        if (!input) throw new Error('No password field rendered');

        await user.clear(input);
        await user.type(input, password);

        const submit = screen.getByRole('button', { name: /^Continue/ });
        if (!input.isConnected || !submit.isConnected) continue;

        await user.click(submit);
        return;
    }

    throw new Error(`The lock screen kept remounting: no unlock after ${UNLOCK_ATTEMPTS} attempts`);
};

export const editLogin = async (values: Partial<LoginFormValues>) => {
    await userEvent.click(itemView().getByRole('button', { name: 'Edit' }));
    await fillForm(intoLoginForm(values));
    await submitForm('Save');
    await itemView().findByRole('button', { name: 'Edit' });
};

const getPasswordGenerator = () => {
    const dialog = screen.queryByRole('button', { name: 'Fill password' })?.closest('dialog');
    if (!dialog) throw new Error('Password generator is not open');
    return dialog;
};

export const passwordGenerator = () => within(getPasswordGenerator());

export const getGeneratedPassword = () => getPasswordGenerator().querySelector('.text-monospace')?.textContent ?? '';

/** Resolves once the first password is generated */
export const openPasswordGenerator = async () => {
    await userEvent.click(screen.getByRole('button', { name: 'Generate password' }));
    await waitFor(() => expect(getGeneratedPassword()).not.toBe(''));
};

/** Resolves once the password is regenerated with the new option */
export const togglePasswordOption = async (label: string) => {
    const previous = getGeneratedPassword();
    await userEvent.click(passwordGenerator().getByLabelText(label));
    await waitFor(() => expect(getGeneratedPassword()).not.toBe(previous));
};

export const fillGeneratedPassword = () =>
    userEvent.click(passwordGenerator().getByRole('button', { name: 'Fill password' }));
