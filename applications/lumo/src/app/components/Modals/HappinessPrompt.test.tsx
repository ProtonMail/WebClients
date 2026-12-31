import { StrictMode, createRef } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { trackHappinessPromptParticipation } from '../../services/feedback/lastRequestStore';
import type { Message } from '../../types';
import { Role } from '../../types-api';
import type * as HappinessPromptModule from '../../util/happinessPrompt';
import { claimHappinessPrompt } from '../../util/happinessPrompt';
import { MessageChainComponent } from '../Conversation/messageChain/MessageChainComponent';
import HappinessPrompt from './HappinessPrompt';

interface MockMessageProps {
    message: Message;
}

const message: Message = {
    id: 'answer',
    conversationId: 'conversation',
    role: Role.Assistant,
    content: 'Answer',
    createdAt: '2026-12-22T12:00:00Z',
    status: 'succeeded',
};

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('@proton/unleash/useVariant', () => ({
    useVariant: () => ({
        name: 'Config',
        enabled: true,
        payload: { value: '{"survey":"baseline-v1","surveyArm":"baseline"}' },
    }),
}));
vi.mock('../../services/feedback/lastRequestStore', () => ({
    trackHappinessPromptParticipation: vi.fn(),
    getHappinessPromptConfigForMessage: () => ({
        survey: 'baseline-v1',
        surveyArm: 'baseline',
        oneIn: 100,
        maxPrompts: 1,
        periodHours: 24,
        cooldownHours: 3,
    }),
}));
vi.mock('../../util/happinessPrompt', async (importOriginal) => ({
    ...(await importOriginal<typeof HappinessPromptModule>()),
    claimHappinessPrompt: vi.fn(),
}));
vi.mock('../Conversation/messageChain/ScrollToBottomButton/ScrollToBottomButton', () => ({
    ScrollToBottomButton: () => null,
}));
vi.mock('../Conversation/messageChain/message/MessageComponent', () => ({
    MessageComponent: ({ message }: MockMessageProps) => (
        <HappinessPrompt
            message={message}
            eligible={message.status === 'succeeded'}
            disabled={false}
            onShown={vi.fn()}
            onSubmit={vi.fn()}
            onRequestDetails={vi.fn()}
        />
    ),
}));

beforeEach(() => vi.clearAllMocks());

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it.each([false, true])(
    'reveals an asynchronous poll after generation without interrupting an upward scroll (scrolled up: %s)',
    async (scrolledUp) => {
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', vi.fn());
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const pending = Promise.withResolvers<boolean>();
        vi.mocked(claimHappinessPrompt).mockReturnValue(pending.promise);
        const messageChainRef = createRef<HTMLDivElement>();
        const otherRef = createRef<HTMLDivElement>();
        const scrollTo = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (
            this: HTMLElement,
            options?: ScrollToOptions | number
        ) {
            if (typeof options === 'object') {
                this.scrollTop = Math.min(options.top ?? 0, this.scrollHeight - this.clientHeight);
            }
        });
        const props = {
            messageChainRef,
            sourcesContainerRef: otherRef,
            composerContainerRef: otherRef,
            messageChain: [message],
            conversationId: 'conversation',
            handleRegenerateMessage: vi.fn(),
            handleEditMessage: vi.fn(),
            getSiblingInfo: () => ({ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() }),
            handleOpenSources: vi.fn(),
            handleOpenFiles: vi.fn(),
            handleOpenFilePreview: vi.fn(),
        };
        const view = render(
            <MessageChainComponent
                {...props}
                messageChain={props.messageChain.map((entry) => ({ ...entry, status: undefined }))}
                isGenerating
            />
        );
        const container = messageChainRef.current!;
        let contentHeight = 800;
        Object.defineProperties(container, {
            scrollHeight: { configurable: true, get: () => contentHeight },
            clientHeight: { configurable: true, value: 100 },
        });
        container.scrollTop = 700;
        act(() => vi.advanceTimersByTime(1501));
        view.rerender(<MessageChainComponent {...props} isGenerating={false} />);

        if (scrolledUp) {
            fireEvent.wheel(container, { deltaY: -100 });
            container.scrollTop = 500;
            fireEvent.scroll(container);
        }
        scrollTo.mockClear();
        contentHeight = 1000;
        await act(async () => pending.resolve(true));

        expect(screen.getByRole('button', { name: 'Rate 5 out of 5' })).toBeVisible();
        expect(container.scrollTop).toBe(scrolledUp ? 500 : 900);
        if (scrolledUp) {
            expect(scrollTo).not.toHaveBeenCalled();
        } else {
            expect(scrollTo).toHaveBeenLastCalledWith({ top: 1000, behavior: 'instant' });
        }

        contentHeight = 1100;
        fireEvent.click(screen.getByRole('button', { name: 'Rate 1 out of 5' }));

        expect(screen.getByText('Your rating: 1 / 5')).toBeVisible();
        expect(container.scrollTop).toBe(scrolledUp ? 500 : 1000);
        view.unmount();
    }
);

it.each(['shown', 'skipped', 'failed'] as const)('renders only a successful poll decision (%s)', async (outcome) => {
    const pending = Promise.withResolvers<boolean>();
    vi.mocked(claimHappinessPrompt).mockReturnValue(pending.promise);
    render(
        <HappinessPrompt
            message={message}
            eligible
            disabled={false}
            onShown={vi.fn()}
            onSubmit={vi.fn()}
            onRequestDetails={vi.fn()}
        />
    );

    expect(screen.queryByRole('button', { name: 'Rate 5 out of 5' })).not.toBeInTheDocument();

    await act(async () => {
        if (outcome === 'failed') {
            pending.reject(new Error('Lock unavailable'));
        } else {
            pending.resolve(outcome === 'shown');
        }
    });

    if (outcome === 'shown') {
        expect(screen.getByRole('button', { name: 'Rate 5 out of 5' })).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: 'Dismiss rating' }));
    } else {
        expect(screen.queryByRole('button', { name: 'Rate 5 out of 5' })).not.toBeInTheDocument();
    }
});

it('waits to sample until a recent answer is visible and the browser is online', async () => {
    vi.mocked(claimHappinessPrompt).mockResolvedValue(true);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const onShown = vi.fn();
    render(
        <HappinessPrompt
            message={message}
            eligible
            disabled={false}
            onShown={onShown}
            onSubmit={vi.fn()}
            onRequestDetails={vi.fn()}
        />
    );
    expect(screen.queryByText('How helpful was this answer?')).not.toBeInTheDocument();
    expect(claimHappinessPrompt).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    fireEvent(document, new Event('visibilitychange'));
    expect(claimHappinessPrompt).not.toHaveBeenCalled();
    online.mockReturnValue(true);
    fireEvent(window, new Event('online'));
    await screen.findByText('How helpful was this answer?');
    expect(claimHappinessPrompt).toHaveBeenCalledTimes(1);
    expect(onShown).toHaveBeenCalledWith({
        survey: 'baseline-v1',
        surveyArm: 'baseline',
        oneIn: 100,
        maxPrompts: 1,
        periodHours: 24,
        cooldownHours: 3,
    });
});

it('counts only a viewport-visible poll in an active tab, and records the first score before opening details', async () => {
    vi.mocked(claimHappinessPrompt).mockResolvedValue(true);
    const disconnect = vi.fn();
    const observe = vi.fn();
    let intersect: (entries: { isIntersecting: boolean; intersectionRatio: number }[]) => void = () => {};
    vi.stubGlobal(
        'IntersectionObserver',
        class {
            constructor(callback: typeof intersect) {
                intersect = callback;
            }
            observe = observe;
            disconnect = disconnect;
        }
    );
    const onRequestDetails = vi.fn();
    const view = render(
        <HappinessPrompt
            message={message}
            eligible
            disabled={false}
            onShown={vi.fn()}
            onSubmit={vi.fn()}
            onRequestDetails={onRequestDetails}
        />
    );
    await screen.findByText('How helpful was this answer?');
    await waitFor(() => expect(observe).toHaveBeenCalledWith(document.querySelector('.happiness-prompt')));
    expect(trackHappinessPromptParticipation).not.toHaveBeenCalled();
    act(() => intersect([{ isIntersecting: false, intersectionRatio: 0 }]));
    expect(trackHappinessPromptParticipation).not.toHaveBeenCalled();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => intersect([{ isIntersecting: true, intersectionRatio: 1 }]));
    expect(trackHappinessPromptParticipation).not.toHaveBeenCalled();
    visibility.mockReturnValue('visible');
    act(() => intersect([{ isIntersecting: true, intersectionRatio: 1 }]));
    expect(trackHappinessPromptParticipation).toHaveBeenLastCalledWith('conversation', 'answer', 'shown');
    expect(disconnect).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Rate 2 out of 5' }));
    expect(trackHappinessPromptParticipation).toHaveBeenLastCalledWith('conversation', 'answer', 'answered');
    expect(onRequestDetails).toHaveBeenCalledExactlyOnceWith(2);
    view.rerender(
        <HappinessPrompt
            message={message}
            eligible
            disabled={false}
            onShown={vi.fn()}
            onSubmit={vi.fn()}
            onRequestDetails={onRequestDetails}
            submissionStatus="error"
        />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(vi.mocked(trackHappinessPromptParticipation).mock.calls).toEqual([
        ['conversation', 'answer', 'shown'],
        ['conversation', 'answer', 'answered'],
    ]);
});

it.each([false, true])('keeps the poll visible under StrictMode (eligible at mount: %s)', async (eligibleAtMount) => {
    vi.mocked(claimHappinessPrompt).mockResolvedValue(true);
    const props = {
        message,
        disabled: false,
        onSubmit: vi.fn(),
        onRequestDetails: vi.fn(),
        onShown: vi.fn(),
        onAbandon: vi.fn(),
    };
    const view = render(
        <StrictMode>
            <HappinessPrompt {...props} eligible={eligibleAtMount} />
        </StrictMode>
    );
    if (!eligibleAtMount) {
        view.rerender(
            <StrictMode>
                <HappinessPrompt {...props} eligible />
            </StrictMode>
        );
    }
    await screen.findByText('How helpful was this answer?');
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Rate 5 out of 5' })).toBeVisible();
    expect(claimHappinessPrompt).toHaveBeenCalledTimes(1);
    expect(props.onShown).toHaveBeenCalledTimes(1);
    expect(props.onAbandon).not.toHaveBeenCalled();
});

it.each([false, true])(
    'keeps the first poll through virtual history (claim finishes before cleanup: %s)',
    async (beforeCleanup) => {
        const pending = Promise.withResolvers<boolean>();
        vi.mocked(claimHappinessPrompt).mockReturnValueOnce(pending.promise).mockResolvedValue(false);
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(576);
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(720);
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(576);
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(720);
        vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(6064);
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            return this.parentElement?.classList.contains('lumo-message-chain__sizing')
                ? new DOMRect(0, 0, 8, 20)
                : new DOMRect(0, 0, 576, this.classList.contains('lumo-message-chain__virtual-row') ? 6064 : 720);
        });
        vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (
            this: HTMLElement,
            options?: ScrollToOptions | number
        ) {
            if (typeof options === 'object') {
                this.scrollTop = Math.min(options.top ?? 0, this.scrollHeight - this.clientHeight);
            }
        });
        vi.stubGlobal('requestIdleCallback', vi.fn());
        vi.stubGlobal('cancelIdleCallback', vi.fn());
        const messageChainRef = createRef<HTMLDivElement>();
        const otherRef = createRef<HTMLDivElement>();
        const props = {
            messageChainRef,
            sourcesContainerRef: otherRef,
            composerContainerRef: otherRef,
            messageChain: [{ ...message, content: 'Long answer\n'.repeat(300) }],
            conversationId: 'conversation',
            handleRegenerateMessage: vi.fn(),
            handleEditMessage: vi.fn(),
            getSiblingInfo: () => ({ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() }),
            handleOpenSources: vi.fn(),
            handleOpenFiles: vi.fn(),
            handleOpenFilePreview: vi.fn(),
            virtualizeLongHistory: true,
        };
        const view = render(
            <MessageChainComponent
                {...props}
                messageChain={props.messageChain.map((entry) => ({ ...entry, status: undefined }))}
                isGenerating
            />
        );
        expect(messageChainRef.current).toHaveAttribute('data-rendering-mode', 'full');
        view.rerender(<MessageChainComponent {...props} isGenerating />);
        await act(async () => {});
        expect(claimHappinessPrompt).toHaveBeenCalledTimes(1);
        if (beforeCleanup) {
            await act(async () => pending.resolve(true));
            expect(screen.getByRole('button', { name: 'Rate 5 out of 5' })).toBeVisible();
        }
        view.rerender(<MessageChainComponent {...props} isGenerating={false} />);
        if (!beforeCleanup) {
            await act(async () => pending.resolve(true));
        }
        expect(messageChainRef.current).toHaveAttribute('data-rendering-mode', 'virtual');
        expect(await screen.findByRole('button', { name: 'Rate 5 out of 5' })).toBeVisible();
        expect(claimHappinessPrompt).toHaveBeenCalledTimes(1);
        expect(screen.getByText('How helpful was this answer?')).toBeVisible();
    }
);
