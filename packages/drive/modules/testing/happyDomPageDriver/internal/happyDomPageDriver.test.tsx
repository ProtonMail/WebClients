import { useEffect, useState } from 'react';

import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ModalTwo from '@proton/components/components/modalTwo/Modal';

import { createHappyDomPageDriver } from './happyDomPageDriver';

const driver = createHappyDomPageDriver();
const { root, actions } = driver;

const fast = { timeout: 200 };

describe('createHappyDomPageDriver', () => {
    it('selects a native option by value and fires change', async () => {
        const changed = vi.fn();
        render(
            <select aria-label="Speed" onChange={changed}>
                <option value="1">Normal</option>
                <option value="2">Double</option>
            </select>
        );
        const speed = root.getByRole('combobox', { name: 'Speed' });
        await actions.selectOption(speed, '2');
        await driver.expect.value(speed, '2');
        expect(changed).toHaveBeenCalledOnce();
    });

    it('finds a role by a substring of its name, ignoring case, or by its whole name when exact', async () => {
        render(<button>Move to folder</button>);

        await driver.expect.visible(root.getByRole('button', { name: 'move to' }));
        expect(await actions.count(root.getByRole('button', { name: 'Move', exact: true }))).toBe(0);
        expect(await actions.count(root.getByRole('button', { name: 'Move to folder', exact: true }))).toBe(1);
    });

    it('finds the smallest element holding a text, as Playwright', async () => {
        render(
            <div>
                <button>
                    <span>Open</span>
                </button>
                <p>
                    Total <b>3 items</b>
                </p>
            </div>
        );

        expect(await actions.evaluateAll(root.getByText('Open'), (elements) => elements[0].tagName, null)).toBe('SPAN');
        expect(
            await actions.evaluateAll(root.getByText('Total 3 items'), (elements) => elements[0].tagName, null)
        ).toBe('P');
    });

    it('filters, combines and chains locators', async () => {
        render(
            <ul>
                <li data-testid="row">
                    a.txt <button>Share</button>
                </li>
                <li data-testid="row">b.txt</li>
            </ul>
        );
        const rows = root.getByTestId('row');

        expect(await actions.allTextContents(rows.filter({ hasText: 'b.txt' }))).toEqual(['b.txt']);
        expect(await actions.count(rows.filter({ hasNotText: 'b.txt' }))).toBe(1);
        expect(await actions.count(actions.has(rows, root.getByRole('button')))).toBe(1);
        // `has` runs from each row, like Playwright.
        expect(await actions.count(actions.has(rows, root.getByText('txt').first().getByText('b.txt')))).toBe(1);
        expect(await actions.count(actions.or(rows.first(), rows.last()))).toBe(2);
        expect(await actions.count(actions.and(rows, rows.nth(1)))).toBe(1);
        expect(await actions.count(actions.css(rows.first(), 'button >> text=share'))).toBe(1);
        // Quoted, like Playwright: the whole text, case sensitive.
        expect(await actions.count(actions.css(rows.first(), 'button >> text="share"'))).toBe(0);
        expect(await actions.count(actions.css(rows.first(), 'button >> text="Shar"'))).toBe(0);
        expect(await actions.count(actions.css(rows.first(), 'button >> text="Share"'))).toBe(1);
    });

    it('runs the XPath the page objects use, relative to the scope', async () => {
        render(
            <div>
                <span>Total size</span>
                <b>12 KB</b>
                <img src="a.png" alt="" />
                <div style={{ marginLeft: '0.625rem' }}>child</div>
            </div>
        );

        await driver.expect.text(actions.css(root.getByText('Total size'), '//..//b'), '12 KB');
        expect(await actions.count(actions.css(root, '//img[@src]'))).toBe(1);
        expect(await actions.count(actions.css(root.getByText('Total size'), '..'))).toBe(1);
        await expect(actions.count(actions.css(root, '//div[contains(., "x")]'))).rejects.toThrow('not supported');
    });

    it('treats the hidden attribute, a closed dialog and display none as hidden, and shows the modal dialog', async () => {
        render(
            <>
                <p hidden>gone</p>
                <dialog>
                    <p>closed</p>
                </dialog>
                <p style={{ display: 'none' }}>none</p>
            </>
        );

        await driver.expect.hidden(root.getByText('gone'));
        await driver.expect.hidden(root.getByText('closed'));
        await driver.expect.hidden(root.getByText('none'));
        expect(await actions.isVisible(root.getByText('gone'))).toBe(false);
    });

    it("shows the shared modal, whose dialog the app's stylesheet displays without showModal()", async () => {
        render(
            <dialog className="modal-two-dialog" aria-label="Rename">
                <p>shown</p>
            </dialog>
        );

        await driver.expect.visible(root.getByRole('dialog', { name: 'Rename' }));
        await driver.expect.visible(root.getByText('shown'));
    });

    it('treats a closing modal as hidden, though it stays in the page without its exit animation', async () => {
        const { rerender } = render(
            <ModalTwo open>
                <p>content</p>
            </ModalTwo>
        );
        await driver.expect.visible(root.getByRole('dialog'));

        rerender(
            <ModalTwo open={false}>
                <p>content</p>
            </ModalTwo>
        );

        await driver.expect.attached(root.getByText('content'), true);
        await driver.expect.hidden(root.getByText('content'));
        await driver.expect.hidden(root.getByRole('dialog'));
    });

    it('fills text as is, braces included, and checks the value', async () => {
        function Field() {
            const [value, setValue] = useState('old');
            return <input aria-label="Name" value={value} onChange={(event) => setValue(event.target.value)} />;
        }
        render(<Field />);
        const input = actions.getByLabel(root, 'Name');

        await input.fill('a{b}[c].txt');

        await driver.expect.value(input, 'a{b}[c].txt');
        expect(await actions.inputValue(input)).toBe('a{b}[c].txt');
    });

    it('treats a writable field or a contenteditable element as editable, as Playwright', async () => {
        render(
            <>
                <input aria-label="Writable" />
                <input aria-label="Read only" readOnly />
                <div aria-label="Rich text" contentEditable suppressContentEditableWarning />
            </>
        );

        await driver.expect.editable(actions.getByLabel(root, 'Writable'), true, fast);
        await driver.expect.editable(actions.getByLabel(root, 'Read only'), false, fast);
        await driver.expect.editable(actions.getByLabel(root, 'Rich text'), true, fast);
    });

    it('waits for an element to be enabled before clicking it, and names the check that fails', async () => {
        const onClick = vi.fn();
        function EnabledLater() {
            const [enabled, setEnabled] = useState(false);
            useEffect(() => {
                const timer = setTimeout(() => setEnabled(true), 100);
                return () => clearTimeout(timer);
            }, []);
            return (
                <button disabled={!enabled} onClick={onClick}>
                    Save
                </button>
            );
        }
        render(<EnabledLater />);
        const save = root.getByRole('button', { name: 'Save' });

        await expect(driver.expect.enabled(save, true, { timeout: 10, message: 'Save on' })).rejects.toThrow('Save on');
        await save.click();

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('is strict: an action or a check on several matches fails', async () => {
        const onClick = vi.fn();
        render(
            <>
                <button onClick={onClick}>Delete</button>
                <button onClick={onClick}>Delete</button>
                <p hidden>gone</p>
                <p hidden>gone</p>
            </>
        );

        await expect(root.getByRole('button').click()).rejects.toThrow('matches 2 elements');
        expect(onClick).not.toHaveBeenCalled();
        await expect(driver.expect.visible(root.getByRole('button'), fast)).rejects.toThrow('matches 2 elements');
        // As Playwright's `toBeHidden`, `toBeAttached` and `isVisible`.
        await expect(driver.expect.hidden(root.getByText('gone'), fast)).rejects.toThrow('matches 2 elements');
        await expect(driver.expect.attached(root.getByText('gone'), true, fast)).rejects.toThrow('matches 2 elements');
        await expect(actions.isVisible(root.getByText('gone'))).rejects.toThrow('matches 2 elements');
        await driver.expect.hidden(root.getByText('missing'), fast);
    });
});
