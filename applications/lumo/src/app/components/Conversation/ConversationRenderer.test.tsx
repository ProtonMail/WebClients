import { lazy } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { LumoMode } from '../../remote/nativeComposerBridge';
import * as nativeBridge from '../../remote/nativeComposerBridgeHelpers';
import { useNativeComposerHostVisibilityApi } from '../Composer/hooks/useNativeComposerVisibilityApi';
import { ConversationRenderer } from './ConversationRenderer';
import { getConversationRenderer } from './loadConversationComponent';

vi.mock('../Composer/hooks/useNativeComposerVisibilityApi', () => ({
    useNativeComposerHostVisibilityApi: vi.fn(),
}));

vi.mock('./loadConversationComponent', () => ({
    getConversationRenderer: vi.fn(),
}));

const Transcript = () => <div>Conversation ready</div>;

describe('ConversationRenderer', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps the prompt and can stop from the web or native composer while the renderer loads', async () => {
        const renderer = Promise.withResolvers<{ default: typeof Transcript }>();
        vi.mocked(getConversationRenderer).mockReturnValue(lazy(() => renderer.promise));
        const onAbort = vi.fn();
        const setNativeMode = vi.spyOn(nativeBridge, 'setNativeLumoState');

        const { rerender } = render(
            <ConversationRenderer
                submittedText="My first message"
                canStopGeneration
                isProcessingAttachment={false}
                onAbort={onAbort}
            />
        );

        expect(screen.getByText('My first message')).toBeInTheDocument();
        expect(setNativeMode).toHaveBeenLastCalledWith(LumoMode.Working);
        expect(useNativeComposerHostVisibilityApi).toHaveBeenLastCalledWith({ hideComposer: false });
        fireEvent.click(screen.getByRole('button', { name: 'Stop generating' }));
        window.dispatchEvent(new CustomEvent('lumo:abortPrompt'));
        expect(onAbort).toHaveBeenCalledTimes(2);

        rerender(
            <ConversationRenderer
                submittedText="My first message"
                canStopGeneration={false}
                isGenerating={false}
                isProcessingAttachment={false}
                onAbort={onAbort}
            />
        );
        expect(setNativeMode).toHaveBeenLastCalledWith(LumoMode.Idle);
        expect(useNativeComposerHostVisibilityApi).toHaveBeenLastCalledWith({ hideComposer: true });
        expect(screen.queryByRole('button', { name: 'Stop generating' })).not.toBeInTheDocument();

        await act(async () => {
            renderer.resolve({ default: Transcript });
        });
        expect(screen.getByText('Conversation ready')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Stop generating' })).not.toBeInTheDocument();

        window.dispatchEvent(new CustomEvent('lumo:abortPrompt'));
        expect(onAbort).toHaveBeenCalledTimes(2);
    });

    it('keeps the conversation route mounted and renders a new lazy view on retry', async () => {
        const failedRenderer = Promise.withResolvers<{ default: typeof Transcript }>();
        vi.mocked(getConversationRenderer)
            .mockReturnValueOnce(lazy(() => failedRenderer.promise))
            .mockReturnValueOnce(lazy(async () => ({ default: Transcript })));
        vi.spyOn(console, 'error').mockImplementation(() => {});

        render(
            <>
                <nav>Chat history</nav>
                <ConversationRenderer canStopGeneration={false} isProcessingAttachment={false} onAbort={vi.fn()} />
            </>
        );

        await act(async () => {
            failedRenderer.reject(new Error('Chunk failed to load'));
        });
        expect(screen.getByRole('navigation')).toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent('Could not load this conversation.');
        expect(screen.getByRole('button', { name: 'Refresh the page' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByText('Conversation ready')).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});
