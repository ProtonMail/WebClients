import type { Reducer } from 'redux';

import { partialMerge } from '../../../utils/object/merge';
import { promptDismissed, promptShown, promptsReset } from './actions';
import { PROMPT_DEFINITIONS } from './definitions';
import type { PromptsState } from './types';

export const INITIAL_PROMPTS_STATE: PromptsState = { dismissals: {}, shownAt: {} };

const reducer: Reducer<PromptsState> = (state = INITIAL_PROMPTS_STATE, action) => {
    if (promptDismissed.match(action)) {
        const { id, dismissedAt } = action.payload;
        const { group } = PROMPT_DEFINITIONS[id];
        const prev = state.dismissals[group];

        return partialMerge<PromptsState>(state, {
            dismissals: { [group]: { count: (prev?.count ?? 0) + 1, lastDismissedAt: dismissedAt } },
        });
    }

    if (promptShown.match(action)) {
        const { id, shownAt } = action.payload;
        return partialMerge<PromptsState>(state, { shownAt: { [id]: shownAt } });
    }

    if (promptsReset.match(action)) return INITIAL_PROMPTS_STATE;

    return state;
};

export default reducer;
