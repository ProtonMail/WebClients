import { useEffect, useMemo, useRef, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { DAY } from '@proton/shared/lib/constants';

import { type UsageRow, toUsageRows } from '../features/api-keys/apiUsage';
import type { UsageDay, UsageSummaryResponse } from '../remote/usage';
import { getInputTokens, getUsageSummaryRequest } from '../remote/usage';

export interface TokenUsageDay {
    Date: string;
    TokenCount: number;
    ApiCalls: number;
}

export interface TokenUsageState {
    days: TokenUsageDay[];
    rows: UsageRow[];
    totalTokenCount: number;
    totalApiCalls: number;
    isLoading: boolean;
    error: boolean;
}

const toISODate = (date: Date) => date.toISOString().slice(0, 10);

export const getLastUtcDates = (dayCount: number, now: Date): string[] =>
    Array.from({ length: dayCount }, (_, i) => toISODate(new Date(now.getTime() - (dayCount - 1 - i) * DAY)));

export const getTokenUsageDays = (days: UsageDay[]): TokenUsageDay[] =>
    days.map((day) => ({
        Date: day.Date,
        TokenCount: day.Usage.reduce((sum, entry) => sum + getInputTokens(entry) + entry.OutputTokens, 0),
        ApiCalls: day.Usage.reduce((sum, entry) => sum + entry.Calls, 0),
    }));

const fetchPersonalAccessTokenUsage = async (
    api: ReturnType<typeof useApi>,
    tokenId: string,
    windowDays: number
): Promise<TokenUsageState> => {
    try {
        const dates = getLastUtcDates(windowDays, new Date());
        const response = await api<UsageSummaryResponse>({
            ...getUsageSummaryRequest({
                From: dates[0],
                To: dates[dates.length - 1],
                PersonalAccessTokenID: tokenId,
            }),
            silence: true,
        });

        const usageDays = getTokenUsageDays(response.Days);
        const totalTokenCount = usageDays.reduce((sum, day) => sum + day.TokenCount, 0);
        const totalApiCalls = usageDays.reduce((sum, day) => sum + day.ApiCalls, 0);
        return {
            days: usageDays,
            rows: toUsageRows(response.Days),
            totalTokenCount,
            totalApiCalls,
            isLoading: false,
            error: false,
        };
    } catch {
        return {
            days: [],
            rows: [],
            totalTokenCount: 0,
            totalApiCalls: 0,
            isLoading: false,
            error: true,
        };
    }
};

/**
 * Fetches usage for every token ID in one parallel batch (one request per key).
 */
export const useAllPersonalAccessTokensUsage = (tokenIds: string[], windowDays = 30) => {
    const api = useApi();
    const apiRef = useRef(api);
    apiRef.current = api;

    const [state, setState] = useState<{
        byId: Record<string, TokenUsageState>;
        isLoading: boolean;
        error: boolean;
    }>({ byId: {}, isLoading: true, error: false });

    const idsKey = useMemo(() => [...tokenIds].sort().join(','), [tokenIds]);

    useEffect(() => {
        if (tokenIds.length === 0) {
            setState({ byId: {}, isLoading: false, error: false });
            return;
        }

        let ignore = false;
        setState((s) => ({ ...s, isLoading: true, error: false }));

        void Promise.all(
            tokenIds.map(async (id) => {
                const u = await fetchPersonalAccessTokenUsage(apiRef.current, id, windowDays);
                return { id, u };
            })
        ).then((pairs) => {
            if (ignore) {
                return;
            }
            const byId: Record<string, TokenUsageState> = {};
            for (const { id, u } of pairs) {
                byId[id] = u;
            }
            setState({ byId, isLoading: false, error: pairs.some((p) => p.u.error) });
        });

        return () => {
            ignore = true;
        };
    }, [idsKey, windowDays, tokenIds.length]);

    return state;
};

export const getLoadingUsageState = (): TokenUsageState => ({
    days: [],
    rows: [],
    totalTokenCount: 0,
    totalApiCalls: 0,
    isLoading: true,
    error: false,
});
