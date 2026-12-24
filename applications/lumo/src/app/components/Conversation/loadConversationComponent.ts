import { lazy } from 'react';

import type ConversationComponent from './ConversationComponent';

let conversationModule: Promise<{ default: typeof ConversationComponent }> | undefined;
let loadedRenderer: typeof ConversationComponent | undefined;
let renderer = lazy(loadConversationComponent);

function loadConversationComponent() {
    if (!conversationModule) {
        conversationModule = import('./ConversationComponent').then((module) => {
            loadedRenderer = module.default;
            return module;
        });
        void conversationModule.catch(() => {
            conversationModule = undefined;
            renderer = lazy(loadConversationComponent);
        });
    }
    return conversationModule;
}

export const getConversationRenderer = () => loadedRenderer ?? renderer;

export const preloadConversationComponent = () => {
    void loadConversationComponent();
};
