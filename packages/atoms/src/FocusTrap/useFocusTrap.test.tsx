// @vitest-environment jsdom

import type { ReactNode } from 'react';
import { useRef, useState } from 'react';

import { fireEvent, render, waitFor } from '@testing-library/react';

import { useFocusTrap } from './useFocusTrap';

vi.mock(import('tabbable'), async (importOriginal) => {
    const actual = await importOriginal();
    return {
        ...actual,
        tabbable: (node: Element, options?: Parameters<typeof actual.tabbable>[1]) =>
            actual.tabbable(node, { ...options, displayCheck: 'none' }),
        isFocusable: (node: Element, options?: Parameters<typeof actual.isFocusable>[1]) =>
            actual.isFocusable(node, { ...options, displayCheck: 'none' }),
    };
});

describe('FocusTrap', () => {
    let initialFocus: HTMLElement;

    beforeEach(() => {
        initialFocus = document.createElement('button');
        document.body.appendChild(initialFocus);
        initialFocus.focus();
    });

    afterEach(() => {
        document.body.removeChild(initialFocus);
    });

    it('should not focus the first focusable element', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef });
            return (
                <div ref={rootRef} {...props}>
                    <input data-testid="auto-focus" />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('auto-focus')).not.toHaveFocus();
    });

    it('should focus the root element if initial setting is off', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, enableInitialFocus: false });
            return (
                <div ref={rootRef} {...props} data-testid="root-focus">
                    <input data-testid="auto-focus" />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('root-focus')).toHaveFocus();
    });

    it('should respect autoFocus in children', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef });
            return (
                <div ref={rootRef} {...props}>
                    <input />
                    <input autoFocus data-testid="auto-focus" />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('auto-focus')).toHaveFocus();
    });

    it('should set tabIndex on root if there are focusable elements', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef });
            return (
                <div ref={rootRef} {...props} data-testid="root">
                    <button type="button" aria-label="Button" autoFocus />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('root')).toHaveAttribute('tabIndex', '-1');
    });

    it('should focus first fallback if requested', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef });
            return (
                <div ref={rootRef} {...props} data-testid="root">
                    <div data-testid="div" data-focus-trap-fallback="0" tabIndex={-1} />
                    <button type="button" aria-label="Button" data-testid="button" />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('div')).toHaveFocus();
    });

    it('should set tabIndex on root when active', () => {
        const Component = () => {
            const [active, setActive] = useState(false);
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ active, rootRef });
            return (
                <div ref={rootRef} {...props} data-testid="root">
                    <button
                        type="button"
                        aria-label="Button"
                        data-testid="button"
                        autoFocus
                        onClick={() => setActive(!active)}
                    />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('root')).not.toHaveAttribute('tabIndex', '-1');
        const openerButton = getByTestId('button');
        fireEvent.click(openerButton);
        expect(getByTestId('root')).toHaveAttribute('tabIndex', '-1');
        fireEvent.click(openerButton);
        expect(getByTestId('root')).not.toHaveAttribute('tabIndex', '-1');
    });

    it('should set tabIndex on root if there are no focusable elements', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef });
            return (
                <div ref={rootRef} {...props} data-testid="root">
                    <div>No focusable element</div>
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('root')).toHaveAttribute('tabIndex', '-1');
    });

    it('should not restore focus if closed by click', async () => {
        const Component = () => {
            const [open, setOpen] = useState(false);
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, active: open });
            return (
                <div>
                    <button type="button" aria-label="Button" data-testid="button" onClick={() => setOpen(true)} />
                    {open && (
                        <div {...props} ref={rootRef}>
                            <button
                                type="button"
                                aria-label="Button"
                                data-testid="close"
                                onClick={() => setOpen(false)}
                            />
                            <input autoFocus data-testid="input" />
                        </div>
                    )}
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        const openerButton = getByTestId('button');
        openerButton.focus();
        fireEvent.mouseUp(openerButton);
        fireEvent.click(openerButton);
        expect(getByTestId('input')).toHaveFocus();
        const closeButton = getByTestId('close');
        fireEvent.mouseUp(closeButton);
        fireEvent.click(closeButton);
        await waitFor(() => {
            expect(openerButton).not.toHaveFocus();
        });
    });

    it('should restore focus if closed by keyboard', async () => {
        const Component = () => {
            const [open, setOpen] = useState(false);
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, active: open });
            return (
                <div>
                    <button type="button" aria-label="Button" data-testid="button" onClick={() => setOpen(true)} />
                    {open && (
                        <div {...props} ref={rootRef}>
                            <input autoFocus data-testid="input" onKeyDown={() => setOpen(false)} />
                        </div>
                    )}
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        const openerButton = getByTestId('button');
        openerButton.focus();
        fireEvent.mouseUp(openerButton);
        fireEvent.click(openerButton);
        expect(getByTestId('input')).toHaveFocus();
        fireEvent.keyDown(getByTestId('input'), { key: 'Esc' });
        await waitFor(() => {
            expect(openerButton).toHaveFocus();
        });
    });

    // TODO: Broken with latest jsdom
    it.skip('should not restore focus when another trap overrides it', async () => {
        const Dropdown = ({ open, children }: { open: boolean; children: ReactNode }) => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, active: open });
            return (
                <>
                    {open && (
                        <div {...props} ref={rootRef}>
                            {children}
                        </div>
                    )}
                </>
            );
        };
        const Component = () => {
            const [open, setOpen] = useState(false);
            const [open2nd, setOpen2nd] = useState(false);
            return (
                <div>
                    <button type="button" aria-label="Button" data-testid="button1" onClick={() => setOpen(!open)} />
                    <Dropdown open={open}>
                        <input autoFocus data-testid="input1" />
                    </Dropdown>
                    <button
                        type="button"
                        aria-label="Button"
                        data-testid="button2"
                        onClick={() => setOpen2nd(!open2nd)}
                    />
                    <Dropdown open={open2nd}>
                        <input autoFocus data-testid="input2" />
                    </Dropdown>
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        const openerButton = getByTestId('button1');
        openerButton.focus();
        fireEvent.click(openerButton);
        await waitFor(() => {
            expect(getByTestId('input1')).toHaveFocus();
        });
        const openerButton2 = getByTestId('button2');
        openerButton2.focus();
        openerButton2.click();
        await waitFor(() => {
            expect(getByTestId('input2')).toHaveFocus();
        });
        openerButton.click();
        await waitFor(() => {
            expect(getByTestId('input2')).toHaveFocus();
        });
        openerButton2.click();
        await waitFor(() => {
            expect(openerButton2).toHaveFocus();
        });
    });

    it('should move focus back into the root when an element outside it is focused', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef });
            return (
                <div {...props} ref={rootRef} data-testid="root">
                    <button type="button" aria-label="Button" autoFocus />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);

        initialFocus.focus();

        expect(getByTestId('root')).toHaveFocus();
    });

    it('should leave focus on an element outside the root when allowFocusOutside is set', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, allowFocusOutside: true });
            return (
                <div {...props} ref={rootRef}>
                    <button type="button" aria-label="Button" autoFocus />
                </div>
            );
        };
        render(<Component />);

        initialFocus.focus();

        expect(initialFocus).toHaveFocus();
    });

    it.each([{ allowFocusOutside: false }, { allowFocusOutside: true }])(
        'should contain focus when tabbing (%o)',
        ({ allowFocusOutside }) => {
            const Component = () => {
                const rootRef = useRef<HTMLDivElement>(null);
                const props = useFocusTrap({ rootRef, allowFocusOutside });
                return (
                    <div>
                        <button type="button" aria-label="Button" data-testid="outside-1" />
                        <div {...props} ref={rootRef} data-testid="root">
                            <button type="button" aria-label="Button" data-testid="1" />
                            <button type="button" aria-label="Button" data-testid="2" autoFocus />
                        </div>
                        <button type="button" aria-label="Button" data-testid="outside-2" />
                    </div>
                );
            };
            const { getByTestId } = render(<Component />);
            expect(getByTestId('2')).toHaveFocus();
            fireEvent.keyDown(getByTestId('2'), {
                key: 'Tab',
            });
            expect(getByTestId('1')).toHaveFocus();
            fireEvent.keyDown(getByTestId('1'), {
                key: 'Tab',
                shiftKey: true,
            });
            expect(getByTestId('2')).toHaveFocus();
        }
    );

    it('should contain focus when tabbing between controls in an open shadow root', () => {
        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, includeShadowRoots: true });
            return (
                <div {...props} ref={rootRef}>
                    <div data-testid="host" />
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        const shadowRoot = getByTestId('host').attachShadow({ mode: 'open' });
        const firstShadowButton = document.createElement('button');
        const lastShadowButton = document.createElement('button');
        shadowRoot.append(firstShadowButton, lastShadowButton);

        lastShadowButton.focus();
        fireEvent.keyDown(lastShadowButton, { key: 'Tab' });
        expect(shadowRoot.activeElement).toBe(firstShadowButton);

        fireEvent.keyDown(firstShadowButton, { key: 'Tab', shiftKey: true });
        expect(shadowRoot.activeElement).toBe(lastShadowButton);
    });

    it('should contain focus when elements are deleted', async () => {
        vi.useFakeTimers();

        const Component = () => {
            const rootRef = useRef<HTMLDivElement>(null);
            const [hidden, setHidden] = useState(false);
            const props = useFocusTrap({ rootRef });
            return (
                <div {...props} ref={rootRef} data-testid="root">
                    {!hidden && (
                        <button
                            type="button"
                            aria-label="Button"
                            data-testid="1"
                            autoFocus
                            onClick={() => setHidden(true)}
                        />
                    )}
                </div>
            );
        };
        const { getByTestId } = render(<Component />);
        expect(getByTestId('1')).toHaveFocus();
        fireEvent.click(getByTestId('1'));
        vi.runOnlyPendingTimers();
        expect(getByTestId('root')).toHaveFocus();

        vi.useRealTimers();
    });

    describe('with several traps open', () => {
        const Trap = ({ label, ownerDocument }: { label: string; ownerDocument?: Document }) => {
            const rootRef = useRef<HTMLDivElement>(null);
            const props = useFocusTrap({ rootRef, ownerDocument });
            return (
                <div ref={rootRef} {...props} data-testid={label}>
                    <button type="button">{`${label} first`}</button>
                    <button type="button">{`${label} last`}</button>
                </div>
            );
        };

        const getButton = (ownerDocument: Document, text: string) =>
            Array.from(ownerDocument.querySelectorAll('button')).find((button) => button.textContent === text)!;

        const expectTabWraps = (ownerDocument: Document, label: string) => {
            const last = getButton(ownerDocument, `${label} last`);
            last.focus();
            fireEvent.keyDown(last, { key: 'Tab' });
            expect(ownerDocument.activeElement).toBe(getButton(ownerDocument, `${label} first`));
        };

        let frame: HTMLIFrameElement;
        let otherDocument: Document;

        const renderInOtherDocument = (label: string) =>
            render(<Trap label={label} ownerDocument={otherDocument} />, {
                container: otherDocument.body.appendChild(otherDocument.createElement('div')),
            });

        const renderInDocument = (label: string) =>
            render(<Trap label={label} />, { container: document.body.appendChild(document.createElement('div')) });

        beforeEach(() => {
            frame = document.body.appendChild(document.createElement('iframe'));
            otherDocument = frame.contentDocument as Document;
        });

        afterEach(() => {
            frame.remove();
        });

        it('should only keep the last trap of the same document active', () => {
            renderInDocument('Below');
            const { getByTestId } = renderInDocument('Above');

            getButton(document, 'Below last').focus();

            expect(getByTestId('Above')).toHaveFocus();
        });

        it('should move focus in and back to the opener in the document it is given, such as a picture-in-picture window', () => {
            otherDocument.body.innerHTML = '<button type="button">Opener</button>';
            const opener = getButton(otherDocument, 'Opener');
            opener.focus();

            const { unmount } = renderInOtherDocument('Window');

            expect(otherDocument.activeElement).toBe(otherDocument.querySelector('[data-testid="Window"]'));

            unmount();

            expect(otherDocument.activeElement).toBe(opener);
        });

        it('should leave focus on a control inside a trap in another document', () => {
            renderInOtherDocument('Window');
            const last = getButton(otherDocument, 'Window last');

            last.focus();

            expect(otherDocument.activeElement).toBe(last);
        });

        it('should keep the trap of another document active when a trap opens later in the global document', () => {
            renderInOtherDocument('Window');
            renderInDocument('Main');

            expectTabWraps(otherDocument, 'Window');
            expectTabWraps(document, 'Main');
        });
    });
});
