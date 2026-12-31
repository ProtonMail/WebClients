import { getStandaloneUnleashClient } from '@proton/unleash/standaloneClient';

import { READ_KNOWLEDGE_TOOL_NAME, SEARCH_KNOWLEDGE_TOOL_NAME } from '../features/client-tools/retrievalTool/schema';

export const TOOL_RESULT_PRUNING_EXCLUDED_TOOLS = [READ_KNOWLEDGE_TOOL_NAME, SEARCH_KNOWLEDGE_TOOL_NAME];

export function isToolResultPruningEnabled(): boolean {
    return getStandaloneUnleashClient()?.isEnabled('LumoToolResultPruning') ?? false;
}
