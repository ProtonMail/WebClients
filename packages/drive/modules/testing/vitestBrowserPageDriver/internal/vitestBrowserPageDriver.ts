import { expect } from 'vitest';
import { type Locator, locators, page, userEvent } from 'vitest/browser';

import { chooseFilesInPage } from '../../internal/fileChooser';
import type { CheckOptions, PageDriver, PageLocator, PageRoot } from '../../pageObjects';

declare module 'vitest/browser' {
    interface LocatorSelectors {
        /**
         * Playwright's `locator` (CSS, XPath, `>>` chains). Not named `locator`: Vitest uses that name internally.
         * NOTE: not for new code, see `driver.actions.css`.
         */
        getBySelector(selector: string): Locator;
    }
}

locators.extend({
    getBySelector(selector: string) {
        return selector;
    },
});

const isVitestLocator = (locator: PageRoot): locator is Locator => 'elements' in locator;

const native = (locator: PageLocator) => {
    if (!isVitestLocator(locator)) {
        throw new Error('Not a Vitest locator');
    }
    return locator;
};

// Strict like Playwright: none or one element.
const atMostOne = (locator: PageLocator) => {
    const elements = native(locator).elements();
    if (elements.length > 1) {
        throw new Error(`${native(locator).selector} matches ${elements.length} elements, expected 1`);
    }
    return elements.at(0);
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Under Vitest's 15 s test timeout, so a failure names the check instead of timing out the test.
const DEFAULT_TIMEOUT = 5_000;
const MAX_TIMEOUT = 10_000;

const check = ({ message, timeout = DEFAULT_TIMEOUT }: CheckOptions = {}) => ({
    message,
    timeout: Math.min(timeout, MAX_TIMEOUT),
});

const element = (locator: PageLocator, options?: CheckOptions) => expect.element(native(locator), check(options));

// Fails fast like Playwright's actions, instead of waiting for the test timeout.
const find = (locator: PageLocator) => native(locator).findElement({ timeout: DEFAULT_TIMEOUT });

// Visible as Playwright sees it: rendered, not `visibility: hidden`, and with a non-empty box.
const isElementVisible = (match: Element) => {
    const box = match.getBoundingClientRect();
    return match.checkVisibility({ visibilityProperty: true }) && box.width > 0 && box.height > 0;
};

/**
 * Runs the shared page objects in a real browser (Vitest browser mode), for what happy-dom can't show: closing
 * modals, layout, scrolling, workers. `path` is the current route, the address bar's by default.
 */
export const createVitestBrowserPageDriver = ({
    path = () => window.location.pathname,
}: { path?: () => string } = {}): PageDriver => ({
    vitestBrowserOrigin: window.location.origin,
    root: page,
    expect: {
        visible: async (locator, options) => {
            await element(locator, options).toBeVisible();
        },
        hidden: async (locator, options) => {
            await expect
                .poll(() => {
                    const match = atMostOne(locator);
                    return !match || !isElementVisible(match);
                }, check(options))
                .toBe(true);
        },
        text: async (locator, text, options) => {
            await element(locator, options).toMatchTextContent(
                typeof text === 'string' ? new RegExp(`^\\s*${escape(text)}\\s*$`) : text
            );
        },
        enabled: async (locator, enabled, options) => {
            await (enabled ? element(locator, options).toBeEnabled() : element(locator, options).toBeDisabled());
        },
        checked: async (locator, checked, options) => {
            await (checked ? element(locator, options).toBeChecked() : element(locator, options).not.toBeChecked());
        },
        attribute: async (locator, name, value, options) => {
            await element(locator, options).toHaveAttribute(
                name,
                typeof value === 'string' ? value : expect.stringMatching(value)
            );
        },
        count: async (locator, count, options) => {
            await expect.poll(() => native(locator).elements().length, check(options)).toBe(count);
        },
        attached: async (locator, attached, options) => {
            await expect.poll(() => !!atMostOne(locator), check(options)).toBe(attached);
        },
        value: async (locator, value, options) => {
            // `toHaveValue` doesn't take a RegExp, `toHaveDisplayValue` does.
            await (typeof value === 'string'
                ? element(locator, options).toHaveValue(value)
                : element(locator, options).toHaveDisplayValue(value));
        },
        editable: async (locator, editable, options) => {
            await expect
                .poll(() => {
                    const match = native(locator).query();
                    // Fails on a missing element, like Playwright, for `editable: false` too.
                    if (!match) {
                        throw new Error(`${native(locator).selector} matches no element`);
                    }
                    // Like Playwright: an enabled, writable field, or a contenteditable element.
                    return (
                        ((match instanceof HTMLInputElement || match instanceof HTMLTextAreaElement) &&
                            !match.disabled &&
                            !match.readOnly) ||
                        (match instanceof HTMLElement && match.isContentEditable)
                    );
                }, check(options))
                .toBe(editable);
        },
        notAttribute: async (locator, name, value, options) => {
            await element(locator, options).not.toHaveAttribute(
                name,
                typeof value === 'string' ? value : expect.stringMatching(value)
            );
        },
    },
    actions: {
        doubleClick: (locator) => native(locator).dblClick(),
        rightClick: (locator) => native(locator).click({ button: 'right' }),
        forceClick: (locator, { timeout } = {}) => native(locator).click({ force: true, timeout }),
        mouseOver: async (locator) => {
            (await find(locator)).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        },
        getAttribute: async (locator, name) => (await find(locator)).getAttribute(name),
        textContent: async (locator) => (await find(locator)).textContent,
        isVisible: async (locator) => {
            const match = atMostOne(locator);
            return !!match && isElementVisible(match);
        },
        count: async (locator) => native(locator).elements().length,
        allTextContents: async (locator) =>
            native(locator)
                .elements()
                .map((match) => match.textContent ?? ''),
        evaluateAll: async (locator, fn, arg) => fn(native(locator).elements(), arg),
        has: (locator, inner) => native(locator).filter({ has: native(inner) }),
        inputValue: async (locator) => {
            const match = await find(locator);
            if (!(match instanceof HTMLInputElement || match instanceof HTMLTextAreaElement)) {
                throw new Error('Not an input');
            }
            return match.value;
        },
        isEnabled: async (locator) => {
            const match = await find(locator);
            return !match.matches(':disabled') && match.getAttribute('aria-disabled') !== 'true';
        },
        or: (locator, other) => native(locator).or(native(other)),
        and: (locator, other) => native(locator).and(native(other)),
        getByLabel: (scope, text, options) => (isVitestLocator(scope) ? scope : page).getByLabelText(text, options),
        getByTitle: (scope, text, options) => (isVitestLocator(scope) ? scope : page).getByTitle(text, options),
        getByAltText: (scope, text, options) => (isVitestLocator(scope) ? scope : page).getByAltText(text, options),
        dispatchClick: async (locator) => {
            (await find(locator)).dispatchEvent(
                new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
            );
        },
        pressKey: (key) => userEvent.keyboard(`{${key}}`),
        selectOption: async (locator, value) => {
            await native(locator).selectOptions(value);
        },
        setChecked: async (locator, checked, { force } = {}) => {
            const checkbox = await find(locator);
            const isChecked =
                checkbox instanceof HTMLInputElement
                    ? checkbox.checked
                    : checkbox.getAttribute('aria-checked') === 'true';
            if (isChecked !== checked) {
                await native(locator).click({ force });
            }
        },
        forceDoubleClick: (locator) => native(locator).dblClick({ force: true }),
        focus: async (locator) => {
            (await find(locator)).focus();
        },
        press: async (locator, key) => {
            (await find(locator)).focus();
            await userEvent.keyboard(`{${key}}`);
        },
        uploadFiles: (locator, files) =>
            userEvent.upload(
                native(locator),
                files.map(({ name, content }) => new File([content], name))
            ),
        css: (scope, selector) => (isVitestLocator(scope) ? scope : page).getBySelector(selector),
        step: (_title, body) => body(),
        path,
        chooseFiles: chooseFilesInPage,
    },
});
