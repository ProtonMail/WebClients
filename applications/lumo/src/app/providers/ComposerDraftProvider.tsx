import type { ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';

import type { ConversationId, SpaceId } from '../types';

export type ComposerDraftKey = 'new-chat' | `conversation:${ConversationId}` | `project:${SpaceId}`;

const ComposerDraftContext = createContext<Map<ComposerDraftKey, string> | undefined>(undefined);

/** Holds draft text in memory for the current Lumo session while its composer is closed. */
export const ComposerDraftProvider = ({ sessionKey, children }: { sessionKey: string; children: ReactNode }) => {
    const drafts = useMemo(() => new Map<ComposerDraftKey, string>(), [sessionKey]);
    return <ComposerDraftContext.Provider value={drafts}>{children}</ComposerDraftContext.Provider>;
};

export const useComposerDrafts = () => useContext(ComposerDraftContext);
