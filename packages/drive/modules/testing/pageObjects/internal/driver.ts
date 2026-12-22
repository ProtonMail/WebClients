export type RoleOptions = {
    name?: string | RegExp;
    exact?: boolean;
    pressed?: boolean;
    expanded?: boolean;
    /** The heading level, as `level: 1` for an `h1`. */
    level?: number;
};

/** Where page objects start their queries: the page. */
export interface PageRoot {
    getByRole(role: string, options?: RoleOptions): PageLocator;
    getByTestId(testId: string | RegExp): PageLocator;
    getByText(text: string | RegExp, options?: { exact?: boolean }): PageLocator;
    getByPlaceholder(text: string | RegExp, options?: { exact?: boolean }): PageLocator;
}

/**
 * The part of a locator that Playwright and Vitest browser mode have in common: a page object written against it runs in
 * the e2e tests (Playwright `page`) and in the browser tests (Vitest browser `page`).
 */
export interface PageLocator extends PageRoot {
    filter(options: { hasText?: string | RegExp; hasNotText?: string | RegExp }): PageLocator;
    first(): PageLocator;
    last(): PageLocator;
    nth(index: number): PageLocator;
    click(): Promise<void>;
    fill(text: string): Promise<void>;
    hover(): Promise<void>;
}

/** `message` names the check when it fails, `timeout` overrides the runner's (in ms). */
export type CheckOptions = { message?: string; timeout?: number };

/** The checks a page object makes, each runner with its own `expect`. They wait, as both runners' assertions do. */
export interface PageAssertions {
    visible(locator: PageLocator, options?: CheckOptions): Promise<void>;
    /** Hidden or not in the page. */
    hidden(locator: PageLocator, options?: CheckOptions): Promise<void>;
    /** As Playwright's `toHaveText`: a string is the whole text. */
    text(locator: PageLocator, text: string | RegExp, options?: CheckOptions): Promise<void>;
    enabled(locator: PageLocator, enabled: boolean, options?: CheckOptions): Promise<void>;
    checked(locator: PageLocator, checked: boolean, options?: CheckOptions): Promise<void>;
    attribute(locator: PageLocator, name: string, value: string | RegExp, options?: CheckOptions): Promise<void>;
    count(locator: PageLocator, count: number, options?: CheckOptions): Promise<void>;
    /** As Playwright's `not.toHaveAttribute`: passes when the attribute is missing too. */
    notAttribute(locator: PageLocator, name: string, value: string | RegExp, options?: CheckOptions): Promise<void>;
    /** In the page (visible or not), or not in the page, as Playwright's `toBeAttached`. */
    attached(locator: PageLocator, attached: boolean, options?: CheckOptions): Promise<void>;
    /** The value of the input, as Playwright's `toHaveValue`. */
    value(locator: PageLocator, value: string | RegExp, options?: CheckOptions): Promise<void>;
    /** As Playwright's `toBeEditable`: an enabled input that is not read-only. */
    editable(locator: PageLocator, editable: boolean, options?: CheckOptions): Promise<void>;
}

/** A file chosen in the file chooser. `path` is its path in a chosen folder, as `folder/sub/file.txt`. */
export type ChosenFile = { name: string; content: string; path?: string };

/** What `evaluateAll` can pass to the page: Playwright serializes it. */
type EvaluateArg = string | number | boolean | null | undefined | Record<string, string | number | boolean | null>;

/** What the runners name or type differently, or only one of them has. */
export interface PageActions {
    doubleClick(locator: PageLocator): Promise<void>;
    rightClick(locator: PageLocator): Promise<void>;
    /** A click that skips the actionability checks (visible, stable, not covered), as Playwright's `force`. */
    forceClick(locator: PageLocator, options?: { timeout?: number }): Promise<void>;
    /** A synthetic `mouseover`, which a disabled button still gets (for its tooltip). */
    mouseOver(locator: PageLocator): Promise<void>;
    /** The attribute of the element, once it is in the page. */
    getAttribute(locator: PageLocator, name: string): Promise<string | null>;
    /** The text of the element, once it is in the page. */
    textContent(locator: PageLocator): Promise<string | null>;
    /** Whether it is visible now, without waiting. */
    isVisible(locator: PageLocator): Promise<boolean>;
    /** How many elements match now, without waiting. */
    count(locator: PageLocator): Promise<number>;
    /** The text of every element that matches now, without waiting. */
    allTextContents(locator: PageLocator): Promise<string[]>;
    /**
     * Runs `fn` in the page on the elements that match now, as Playwright's `evaluateAll`. `fn` must be self-contained
     * (Playwright serializes it): it only gets `elements` and `arg`, no closure.
     */
    evaluateAll<R>(
        locator: PageLocator,
        fn: (elements: (HTMLElement | SVGElement)[], arg: EvaluateArg) => R | Promise<R>,
        arg: EvaluateArg
    ): Promise<R>;
    /** `locator` filtered to the elements holding `inner`, as `filter({ has })`. `inner` is relative to each of them. */
    has(locator: PageLocator, inner: PageLocator): PageLocator;
    /** The elements matching `locator` or `other`, as Playwright's `or`. */
    or(locator: PageLocator, other: PageLocator): PageLocator;
    /** The elements matching both `locator` and `other`, as Playwright's `and`. */
    and(locator: PageLocator, other: PageLocator): PageLocator;
    /** By label, `aria-label` or `aria-labelledby` under `scope`, as Playwright's `getByLabel`. */
    getByLabel(scope: PageRoot, text: string | RegExp, options?: { exact?: boolean }): PageLocator;
    /** By `title` attribute under `scope`, as Playwright's `getByTitle`. */
    getByTitle(scope: PageRoot, text: string | RegExp, options?: { exact?: boolean }): PageLocator;
    /** By `alt` text (images) under `scope`, as Playwright's `getByAltText`. */
    getByAltText(scope: PageRoot, text: string | RegExp, options?: { exact?: boolean }): PageLocator;
    /** A synthetic `click` event, as Playwright's `dispatchEvent('click')`: no pointer, no actionability checks. */
    dispatchClick(locator: PageLocator): Promise<void>;
    /** Presses `key` (a key name, as `ArrowRight`) on whatever has the focus, as Playwright's `page.keyboard.press`. */
    pressKey(key: string): Promise<void>;
    /** Choose a native select option by its value. */
    selectOption(locator: PageLocator, value: string): Promise<void>;
    /** Checks or unchecks a checkbox (clicks it only when its state differs), as Playwright's `setChecked`. */
    setChecked(locator: PageLocator, checked: boolean, options?: { force?: boolean }): Promise<void>;
    /** Double clicks, skipping the actionability checks (as Playwright's `force: true`). */
    forceDoubleClick(locator: PageLocator): Promise<void>;
    focus(locator: PageLocator): Promise<void>;
    /** Focuses the element and presses `key` (a key name, as `Enter`). */
    press(locator: PageLocator, key: string): Promise<void>;
    /** Gives the files to a file input, even a hidden one, as the browser's file dialog does. */
    uploadFiles(locator: PageLocator, files: { name: string; content: string }[]): Promise<void>;
    /** The value of the input, once it is in the page. */
    inputValue(locator: PageLocator): Promise<string>;
    /** Whether the element is enabled, once it is in the page. */
    isEnabled(locator: PageLocator): Promise<boolean>;
    /**
     * A CSS selector, XPath (`//...`, `..`) or `>>` chain under `scope`, as Playwright's `locator`.
     *
     * NOTE: do not use in new code. This exists only so the e2e page objects' CSS/XPath selectors can move to the shared
     * page objects unchanged. Every call should eventually be migrated away, to a role and accessible name, a text, or a
     * test id (adding the test id or ARIA attribute to the app when needed): layout and state classes first, as they break
     * on any restyle.
     */
    css(scope: PageRoot, selector: string): PageLocator;
    /** A named step in the report (Playwright `test.step`); just runs `body` elsewhere. */
    step<T>(title: string, body: () => Promise<T>): Promise<T>;
    /** The path of the current route, as `/photos`. */
    path(): string;
    /**
     * Runs `open`, which opens the browser's file chooser, and chooses `files` in it, as Playwright's `filechooser`
     * event. Files with a `path` are the content of a chosen folder.
     */
    chooseFiles(open: () => Promise<void>, files: ChosenFile[]): Promise<void>;
}

/**
 * What a page object runs on: implemented for Playwright (e2e tests), Vitest browser mode (browser tests) and
 * happy-dom (happy-dom tests, `createHappyDomPageDriver`).
 */
export interface PageDriver {
    readonly vitestBrowserOrigin?: string;
    root: PageRoot;
    expect: PageAssertions;
    actions: PageActions;
}
