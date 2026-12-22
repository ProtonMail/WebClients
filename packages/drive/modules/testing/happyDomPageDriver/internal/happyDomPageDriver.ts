import { queryAllByLabelText, queryAllByRole } from '@testing-library/dom';
import { waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { chooseFilesInPage } from '../../internal/fileChooser';
import type { CheckOptions, PageDriver, PageLocator, PageRoot, RoleOptions } from '../../pageObjects';

// Under the 5 s test timeout, so a failure names the check instead of timing out the test.
const DEFAULT_TIMEOUT = 2_000;
const MAX_TIMEOUT = 4_000;

type TextMatch = string | RegExp;

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim();

// Same as Playwright: substring, case and whitespace insensitive, unless `exact`.
const matches = (actual: string | null, expected: TextMatch, exact = false) => {
    const text = normalize(actual ?? '');
    if (expected instanceof RegExp) {
        return expected.test(text);
    }
    return exact ? text === normalize(expected) : text.toLowerCase().includes(normalize(expected).toLowerCase());
};

// happy-dom doesn't load the app's CSS: these are the rules that decide what is shown (modal, `.hidden`).
// A closing modal never gets its animationend here, so it stays in the page: its exit class hides it.
// onExit never runs, so the modal stays mounted with its state.
const APP_STYLES = `
.modal-two-dialog { display: flex; }
.modal-two--out { display: none; }
.hidden { display: none; }
`;

const addAppStyles = () => {
    if (!document.head.querySelector('style[data-happy-dom-page-driver]')) {
        const style = document.createElement('style');
        style.dataset.happyDomPageDriver = '';
        style.textContent = APP_STYLES;
        document.head.append(style);
    }
};

// Best guess without layout: connected and not hidden by an attribute, a closed `<details>` or a known style.
// An element hidden by another app class still counts as visible.
const isVisible = (element: Element) => {
    if (!element.isConnected) {
        return false;
    }
    const style = window.getComputedStyle(element);
    if (style.visibility === 'hidden' || style.visibility === 'collapse') {
        return false;
    }
    for (let current: Element | null = element; current; current = current.parentElement) {
        if (current.hasAttribute('hidden') || window.getComputedStyle(current).display === 'none') {
            return false;
        }
        const parent = current.parentElement;
        if (parent instanceof HTMLDetailsElement && !parent.open && current.tagName !== 'SUMMARY') {
            return false;
        }
    }
    return true;
};

const isDisabled = (element: Element) =>
    element.matches(':disabled') || element.getAttribute('aria-disabled') === 'true';

const unique = (elements: Element[]) => [...new Set(elements)];

const inDocumentOrder = (elements: Element[]) =>
    unique(elements).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

// Like Playwright's `getByText`: the smallest elements with a matching text.
const byText = (scope: Element, text: TextMatch, exact?: boolean) => {
    const candidates = [scope, ...scope.querySelectorAll('*')].filter(
        (element) =>
            !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(element.tagName) && matches(element.textContent, text, exact)
    );
    return candidates.filter((element) => ![...element.children].some((child) => candidates.includes(child)));
};

const byAttribute = (scope: Element, attribute: string, text: TextMatch, exact?: boolean) =>
    [...scope.querySelectorAll(`[${attribute}]`)].filter((element) =>
        matches(element.getAttribute(attribute), text, exact)
    );

const byTestId = (scope: Element, testId: TextMatch) =>
    [...scope.querySelectorAll('[data-testid]')].filter((element) => {
        const value = element.getAttribute('data-testid') ?? '';
        return typeof testId === 'string' ? value === testId : testId.test(value);
    });

const byRole = (scope: Element, role: string, { name, exact, pressed, expanded, level }: RoleOptions = {}) =>
    queryAllByRole(scope as HTMLElement, role, {
        name: name === undefined ? undefined : (accessibleName: string) => matches(accessibleName, name, exact),
        pressed,
        expanded,
        level,
    });

// happy-dom has no XPath: just the subset the page objects use (`..`, `.`, `*`, tags, `[@attr]`, `[@attr="value"]`).
const byXPath = (scope: Element, selector: string) => {
    const tokens = selector.replace(/^xpath=/, '').match(/\/\/|\/|[^/]+/g) ?? [];
    let current: Element[] = [scope];
    let descendants = false;
    for (const token of tokens) {
        // nosemgrep: rules_lgpl_javascript_crypto_rule-node-timing-attack -- an XPath token of a test selector, not a secret
        if (token === '//') {
            descendants = true;
            continue;
        }
        // nosemgrep: rules_lgpl_javascript_crypto_rule-node-timing-attack -- an XPath token of a test selector, not a secret
        if (token === '/') {
            continue;
        }
        const step = /^(\.\.|\.|\*|[a-zA-Z][\w-]*)((?:\[@[\w-]+(?:="[^"]*")?\])*)$/.exec(token);
        if (!step) {
            throw new Error(`XPath step not supported by the DOM page driver: ${token} in ${selector}`);
        }
        const [, test, predicates] = step;
        const context = descendants
            ? current.flatMap((element) => [element, ...element.querySelectorAll('*')])
            : current;
        let next: Element[];
        if (test === '..') {
            next = context.flatMap((element) => (element.parentElement ? [element.parentElement] : []));
        } else if (test === '.') {
            next = context;
        } else {
            next = context.flatMap((element) =>
                [...element.children].filter(
                    (child) => test === '*' || child.tagName.toLowerCase() === test.toLowerCase()
                )
            );
        }
        for (const [, attribute, value] of predicates.matchAll(/\[@([\w-]+)(?:="([^"]*)")?\]/g)) {
            next = next.filter((element) =>
                value === undefined ? element.hasAttribute(attribute) : element.getAttribute(attribute) === value
            );
        }
        current = unique(next);
        descendants = false;
    }
    return current;
};

// Playwright's `locator`: CSS, the XPath above, `text=...` (quoted: whole text, case sensitive), chained with `>>`.
const bySelector = (scope: Element, selector: string): Element[] =>
    selector.split(/\s*>>\s*/).reduce<Element[]>(
        (roots, part) =>
            unique(
                roots.flatMap((root) => {
                    if (part.startsWith('text=')) {
                        const text = part.slice('text='.length);
                        const quoted = /^"(.*)"$/.exec(text);
                        return quoted ? byText(root, quoted[1], true) : byText(root, text);
                    }
                    if (part.startsWith('/') || part.startsWith('..') || part.startsWith('xpath=')) {
                        return byXPath(root, part);
                    }
                    return [...root.querySelectorAll(part)];
                })
            ),
        [scope]
    );

const user = userEvent.setup();

type Resolvable = { resolve(): Element[]; toString(): string };

const timeoutOf = ({ timeout = DEFAULT_TIMEOUT }: CheckOptions = {}) => Math.min(timeout, MAX_TIMEOUT);

// Retries until it passes, like the other runners.
const retry = async <T>(assertion: () => T, options?: CheckOptions) =>
    waitFor(assertion, {
        timeout: timeoutOf(options),
        onTimeout: (error) => new Error(options?.message ? `${options.message}: ${error.message}` : error.message),
    });

const singleOf = (locator: Resolvable) => {
    const elements = locator.resolve();
    if (elements.length !== 1) {
        throw new Error(`${locator} matches ${elements.length} elements, expected 1`);
    }
    return elements[0];
};

// Actionable, without layout: one element, visible and enabled.
const actionableOf = (locator: Resolvable, options?: CheckOptions) =>
    retry(() => {
        const element = singleOf(locator);
        if (!isVisible(element)) {
            throw new Error(`${locator} is not visible`);
        }
        if (isDisabled(element)) {
            throw new Error(`${locator} is disabled`);
        }
        return element;
    }, options);

// Lazy like Playwright's: resolved on each use, from a scope element.
class DomLocator implements PageLocator {
    constructor(
        readonly query: (scope: Element) => Element[],
        private readonly description: string
    ) {}

    resolve() {
        return this.query(document.body);
    }

    private derive(description: string, query: (elements: Element[], scope: Element) => Element[]) {
        return new DomLocator((scope) => query(this.query(scope), scope), `${this.description} >> ${description}`);
    }

    private within(description: string, query: (scope: Element) => Element[]) {
        return this.derive(description, (elements) => inDocumentOrder(elements.flatMap(query)));
    }

    toString() {
        return this.description;
    }

    getByRole(role: string, options?: RoleOptions) {
        return this.within(`role=${role}${options?.name ? `[name=${options.name}]` : ''}`, (scope) =>
            byRole(scope, role, options)
        );
    }

    getByTestId(testId: TextMatch) {
        return this.within(`testid=${testId}`, (scope) => byTestId(scope, testId));
    }

    getByText(text: TextMatch, options?: { exact?: boolean }) {
        return this.within(`text=${text}`, (scope) => byText(scope, text, options?.exact));
    }

    getByPlaceholder(text: TextMatch, options?: { exact?: boolean }) {
        return this.within(`placeholder=${text}`, (scope) => byAttribute(scope, 'placeholder', text, options?.exact));
    }

    filter({ hasText, hasNotText }: { hasText?: TextMatch; hasNotText?: TextMatch }) {
        return this.derive('filter', (elements) =>
            elements.filter(
                (element) =>
                    (hasText === undefined || matches(element.textContent, hasText)) &&
                    (hasNotText === undefined || !matches(element.textContent, hasNotText))
            )
        );
    }

    first() {
        return this.nth(0);
    }

    last() {
        return this.derive('last', (elements) => elements.slice(-1));
    }

    nth(index: number) {
        return this.derive(`nth=${index}`, (elements) => {
            const element = elements.at(index);
            return element ? [element] : [];
        });
    }

    has(inner: DomLocator) {
        return this.derive(`has=(${inner})`, (elements) =>
            elements.filter((element) => inner.query(element).length > 0)
        );
    }

    or(other: DomLocator) {
        return new DomLocator(
            (scope) => inDocumentOrder([...this.query(scope), ...other.query(scope)]),
            `${this} or ${other}`
        );
    }

    and(other: DomLocator) {
        return new DomLocator((scope) => {
            const others = other.query(scope);
            return this.query(scope).filter((element) => others.includes(element));
        }, `${this} and ${other}`);
    }

    under(description: string, query: (scope: Element) => Element[]) {
        return this.within(description, query);
    }

    async click() {
        await user.click(await actionableOf(this));
    }

    async fill(text: string) {
        const input = await actionableOf(this);
        await user.clear(input);
        if (text) {
            // `type` would read `{` and `[` as keys.
            await user.paste(text);
        }
    }

    async hover() {
        await user.hover(await actionableOf(this));
    }
}

const native = (locator: PageRoot) => {
    if (!(locator instanceof DomLocator)) {
        throw new Error('Not a DOM page driver locator');
    }
    return locator;
};

// Strict, like the other runners: exactly one element.
const single = (locator: PageLocator) => singleOf(native(locator));

// Strict too, but passes on no match: the element or undefined.
const atMostOne = (locator: PageLocator) => {
    const elements = native(locator).resolve();
    if (elements.length > 1) {
        throw new Error(`${native(locator)} matches ${elements.length} elements, expected 1`);
    }
    return elements.at(0);
};

const findElement = (locator: PageLocator, options?: CheckOptions) => retry(() => single(locator), options);

const actionable = (locator: PageLocator, options?: CheckOptions) => actionableOf(native(locator), options);

const valueOf = (element: Element) => {
    if (!(
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
    )) {
        throw new Error('Not an input');
    }
    return element.value;
};

const isChecked = (element: Element) =>
    element instanceof HTMLInputElement ? element.checked : element.getAttribute('aria-checked') === 'true';

const expectTrue = (condition: boolean, failure: string) => {
    if (!condition) {
        throw new Error(failure);
    }
};

/**
 * Runs the shared page objects on happy-dom, for component tests.
 * No layout or animations: a closing modal counts as hidden by its exit class, but it stays mounted and
 * onExit never runs. Exit logic, reopening a modal, layout, scrolling and virtualized lists need the browser.
 */
export const createHappyDomPageDriver = ({
    path = () => window.location.pathname,
}: { path?: () => string } = {}): PageDriver => {
    addAppStyles();
    const root = new DomLocator((scope) => [scope], 'page');
    const scopeOf = (scope: PageRoot) => (scope instanceof DomLocator ? scope : root);

    return {
        root,
        expect: {
            visible: async (locator, options) => {
                await retry(() => expectTrue(isVisible(single(locator)), `${native(locator)} is not visible`), options);
            },
            hidden: async (locator, options) => {
                await retry(() => {
                    const element = atMostOne(locator);
                    expectTrue(!element || !isVisible(element), `${native(locator)} is visible`);
                }, options);
            },
            text: async (locator, text, options) => {
                await retry(() => {
                    const actual = normalize(single(locator).textContent ?? '');
                    expectTrue(
                        typeof text === 'string' ? actual === normalize(text) : text.test(actual),
                        `${native(locator)} has the text "${actual}", expected ${text}`
                    );
                }, options);
            },
            enabled: async (locator, enabled, options) => {
                await retry(
                    () =>
                        expectTrue(
                            !isDisabled(single(locator)) === enabled,
                            `${native(locator)} is ${enabled ? 'disabled' : 'enabled'}`
                        ),
                    options
                );
            },
            checked: async (locator, checked, options) => {
                await retry(
                    () =>
                        expectTrue(
                            isChecked(single(locator)) === checked,
                            `${native(locator)} is ${checked ? 'not checked' : 'checked'}`
                        ),
                    options
                );
            },
            attribute: async (locator, name, value, options) => {
                await retry(() => {
                    const actual = single(locator).getAttribute(name);
                    expectTrue(
                        actual !== null && (typeof value === 'string' ? actual === value : value.test(actual)),
                        `${native(locator)} has ${name}="${actual}", expected ${value}`
                    );
                }, options);
            },
            count: async (locator, count, options) => {
                await retry(() => {
                    const actual = native(locator).resolve().length;
                    expectTrue(actual === count, `${native(locator)} matches ${actual} elements, expected ${count}`);
                }, options);
            },
            notAttribute: async (locator, name, value, options) => {
                await retry(() => {
                    const actual = single(locator).getAttribute(name);
                    expectTrue(
                        actual === null || (typeof value === 'string' ? actual !== value : !value.test(actual)),
                        `${native(locator)} has ${name}="${actual}"`
                    );
                }, options);
            },
            attached: async (locator, attached, options) => {
                await retry(
                    () =>
                        expectTrue(
                            !!atMostOne(locator) === attached,
                            `${native(locator)} is ${attached ? 'not ' : ''}in the page`
                        ),
                    options
                );
            },
            value: async (locator, value, options) => {
                await retry(() => {
                    const actual = valueOf(single(locator));
                    expectTrue(
                        typeof value === 'string' ? actual === value : value.test(actual),
                        `${native(locator)} has the value "${actual}", expected ${value}`
                    );
                }, options);
            },
            editable: async (locator, editable, options) => {
                await retry(() => {
                    const element = single(locator);
                    // Like Playwright: an enabled, writable field, or a contenteditable element.
                    const actual =
                        ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) &&
                            !element.disabled &&
                            !element.readOnly) ||
                        (element instanceof HTMLElement && element.isContentEditable);
                    expectTrue(actual === editable, `${native(locator)} is ${editable ? 'not ' : ''}editable`);
                }, options);
            },
        },
        actions: {
            doubleClick: async (locator) => user.dblClick(await actionable(locator)),
            rightClick: async (locator) => user.pointer({ keys: '[MouseRight]', target: await actionable(locator) }),
            forceClick: async (locator, { timeout } = {}) => {
                const element = await findElement(locator, { timeout });
                await userEvent.setup({ pointerEventsCheck: 0 }).click(element);
            },
            mouseOver: async (locator) => {
                (await findElement(locator)).dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
            },
            getAttribute: async (locator, name) => (await findElement(locator)).getAttribute(name),
            textContent: async (locator) => (await findElement(locator)).textContent,
            isVisible: async (locator) => {
                const element = atMostOne(locator);
                return element ? isVisible(element) : false;
            },
            count: async (locator) => native(locator).resolve().length,
            allTextContents: async (locator) =>
                native(locator)
                    .resolve()
                    .map((element) => element.textContent ?? ''),
            evaluateAll: async (locator, fn, arg) =>
                fn(
                    native(locator)
                        .resolve()
                        .filter((element) => element instanceof HTMLElement || element instanceof SVGElement),
                    arg
                ),
            has: (locator, inner) => native(locator).has(native(inner)),
            or: (locator, other) => native(locator).or(native(other)),
            and: (locator, other) => native(locator).and(native(other)),
            getByLabel: (scope, text, options) =>
                scopeOf(scope).under(`label=${text}`, (element) =>
                    queryAllByLabelText(element as HTMLElement, (content) => matches(content, text, options?.exact))
                ),
            getByTitle: (scope, text, options) =>
                scopeOf(scope).under(`title=${text}`, (element) => byAttribute(element, 'title', text, options?.exact)),
            getByAltText: (scope, text, options) =>
                scopeOf(scope).under(`alt=${text}`, (element) => byAttribute(element, 'alt', text, options?.exact)),
            dispatchClick: async (locator) => {
                (await findElement(locator)).dispatchEvent(
                    new MouseEvent('click', { bubbles: true, cancelable: true, composed: true })
                );
            },
            pressKey: (key) => user.keyboard(`{${key}}`),
            selectOption: async (locator, value) => {
                await user.selectOptions(await actionable(locator), value);
            },
            setChecked: async (locator, checked, { force } = {}) => {
                const checkbox = force ? await findElement(locator) : await actionable(locator);
                if (isChecked(checkbox) !== checked) {
                    await (force ? userEvent.setup({ pointerEventsCheck: 0 }) : user).click(checkbox);
                }
            },
            forceDoubleClick: async (locator) =>
                userEvent.setup({ pointerEventsCheck: 0 }).dblClick(await findElement(locator)),
            focus: async (locator) => {
                const element = await findElement(locator);
                if (element instanceof HTMLElement || element instanceof SVGElement) {
                    element.focus();
                }
            },
            press: async (locator, key) => {
                const element = await findElement(locator);
                if (element instanceof HTMLElement || element instanceof SVGElement) {
                    element.focus();
                }
                await user.keyboard(`{${key}}`);
            },
            uploadFiles: async (locator, files) => {
                await user.upload(
                    (await findElement(locator)) as HTMLInputElement,
                    files.map(({ name, content }) => new File([content], name))
                );
            },
            inputValue: async (locator) => valueOf(await findElement(locator)),
            isEnabled: async (locator) => !isDisabled(await findElement(locator)),
            css: (scope, selector) => scopeOf(scope).under(selector, (element) => bySelector(element, selector)),
            step: (_title, body) => body(),
            path,
            chooseFiles: chooseFilesInPage,
        },
    };
};
