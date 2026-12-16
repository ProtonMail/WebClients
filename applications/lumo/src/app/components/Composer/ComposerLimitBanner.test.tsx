import { Provider } from 'react-redux';
import { Router } from 'react-router-dom';

import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { rootReducer } from '../../redux/rootReducer';
import { setDebugLimitOverride } from '../../redux/slices/meta/errors';
import { SpaceType } from '../../types';
import { ComposerLimitBanner } from './ComposerLimitBanner';

vi.mock('../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({ nativeComposer: false }) }));
vi.mock('../../providers/GhostChatProvider', () => ({ useGhostChat: () => ({ setGhostChatMode: vi.fn() }) }));

const conversationId = 'existing-chat';
const spaceId = 'current-space';

describe('ComposerLimitBanner', () => {
    it.each([
        {
            chat: 'project',
            spaceType: SpaceType.Project,
            limit: 'approaching',
            expectedPath: '/projects/current-space',
        },
        { chat: 'project', spaceType: SpaceType.Project, limit: 'at', expectedPath: '/projects/current-space' },
        { chat: 'standalone', spaceType: SpaceType.Default, limit: 'approaching', expectedPath: '/' },
        { chat: 'standalone', spaceType: SpaceType.Default, limit: 'at', expectedPath: '/' },
    ] as const)('starts a new $chat chat when the limit status is $limit', ({ spaceType, limit, expectedPath }) => {
        const store = configureStore({
            reducer: rootReducer,
            preloadedState: {
                spaces: {
                    [spaceId]: {
                        id: spaceId,
                        spaceType,
                        createdAt: '2026-12-16T00:00:00Z',
                        updatedAt: '2026-12-16T00:00:00Z',
                        spaceKey: 'test-key',
                    },
                },
            },
        });
        store.dispatch(setDebugLimitOverride({ resource: 'messages', override: limit, conversationId }));
        const history = createMemoryHistory({ initialEntries: [`/c/${conversationId}`] });

        render(
            <Provider context={ProtonStoreContext} store={store}>
                <Router history={history}>
                    <ComposerLimitBanner conversationId={conversationId} spaceId={spaceId} />
                </Router>
            </Provider>
        );

        fireEvent.click(screen.getByRole('button', { name: 'Start new chat' }));

        expect(history.location.pathname).toBe(expectedPath);
    });
});
