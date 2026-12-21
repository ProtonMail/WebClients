import { useCallback, useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useGetUserKeys } from '@proton/account/userKeys/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { getApiError, getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { HTTP_STATUS_CODE } from '@proton/shared/lib/constants';
import { getPrimaryKey } from '@proton/shared/lib/keys/getPrimaryKey';

import { buildPersonalAccessTokenKey, getExpirationTimestamp, sortNewestFirst } from './apiKeysHelpers';
import {
    type CreatePersonalAccessTokenResponse,
    type ListPersonalAccessTokensResponse,
    type PersonalAccessToken,
    createPersonalAccessTokenRequest,
    deletePersonalAccessTokenRequest,
    listPersonalAccessTokensRequest,
} from './personalAccessToken';

export const MAX_API_KEY_NAME_LENGTH = 191;

/** Why a key name can't be used, or undefined when it can */
export const getApiKeyNameError = (name: string) => {
    if (!name.trim()) {
        return c('collider_2025: Error').t`Name is required`;
    }
    if (name.length > MAX_API_KEY_NAME_LENGTH) {
        return c('collider_2025: Error').t`Name must be 191 characters or fewer`;
    }
    return undefined;
};

/** The user's Lumo API keys, newest first, and deleting them. Failures are notified. */
export const usePersonalAccessTokens = () => {
    const api = useApi();
    const { createNotification } = useNotifications();
    const apiRef = useRef(api);
    apiRef.current = api;
    const createNotificationRef = useRef(createNotification);
    createNotificationRef.current = createNotification;

    const [tokens, setTokens] = useState<PersonalAccessToken[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
    const loadIdRef = useRef(0);
    // A list asked for before a delete finished can still hold the deleted key
    const deletedIdsRef = useRef(new Set<string>());

    const reload = useCallback(async () => {
        const loadId = ++loadIdRef.current;
        setIsLoading(true);
        try {
            const response = await apiRef.current<ListPersonalAccessTokensResponse>(listPersonalAccessTokensRequest());
            if (loadId === loadIdRef.current) {
                const listed = response.PersonalAccessTokens.PersonalAccessTokens ?? [];
                setTokens(
                    sortNewestFirst(
                        listed.filter(({ PersonalAccessTokenID }) => !deletedIdsRef.current.has(PersonalAccessTokenID))
                    )
                );
            }
        } catch {
            if (loadId === loadIdRef.current) {
                createNotificationRef.current({
                    type: 'error',
                    text: c('collider_2025: Error').t`Failed to load API keys`,
                });
            }
        } finally {
            if (loadId === loadIdRef.current) {
                setIsLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        void reload();
        return () => {
            // A load still running when the component goes away is ignored
            loadIdRef.current++;
        };
    }, [reload]);

    const deleteToken = async (id: string) => {
        setDeletingIds((previous) => new Set(previous).add(id));
        try {
            await api({ ...deletePersonalAccessTokenRequest(id), silence: [HTTP_STATUS_CODE.NOT_FOUND] }).catch(
                (error) => {
                    // Already gone: deleting it is done
                    if (getApiError(error).status !== HTTP_STATUS_CODE.NOT_FOUND) {
                        throw error;
                    }
                }
            );
            deletedIdsRef.current.add(id);
            setTokens((previous) => previous.filter((token) => token.PersonalAccessTokenID !== id));
            createNotification({ text: c('collider_2025: Notification').t`API key deleted` });
        } catch {
            createNotification({ type: 'error', text: c('collider_2025: Error').t`Failed to delete API key` });
        } finally {
            setDeletingIds((previous) => {
                const next = new Set(previous);
                next.delete(id);
                return next;
            });
        }
    };

    return { tokens, isLoading, deletingIds, deleteToken, reload };
};

/**
 * Creates a Lumo API key that lasts the given number of days. Resolves with the secret, which the API returns only
 * this once, or undefined when it failed, which is notified.
 */
export const useCreatePersonalAccessToken = () => {
    const api = useApi();
    const getUserKeys = useGetUserKeys();
    const { createNotification } = useNotifications();
    // One key at a time: a second submit while the first is on its way would create a second key
    const isCreatingRef = useRef(false);

    return async (name: string, expirationDays: number): Promise<string | undefined> => {
        if (isCreatingRef.current) {
            return undefined;
        }
        isCreatingRef.current = true;
        try {
            const primaryKey = getPrimaryKey(await getUserKeys());
            if (!primaryKey?.publicKey) {
                createNotification({
                    type: 'error',
                    text: c('collider_2025: Error').t`Could not retrieve your encryption key`,
                });
                return undefined;
            }

            const response = await api<CreatePersonalAccessTokenResponse>({
                ...createPersonalAccessTokenRequest({
                    Name: name.trim(),
                    Products: ['lumo'],
                    PersonalAccessTokenKey: await buildPersonalAccessTokenKey(primaryKey.publicKey),
                    ExpireTime: getExpirationTimestamp(expirationDays),
                }),
                silence: true,
            });
            return response.PersonalAccessToken.Token;
        } catch (error) {
            createNotification({
                type: 'error',
                text: getApiErrorMessage(error) || c('collider_2025: Error').t`Failed to create API key`,
            });
            return undefined;
        } finally {
            isCreatingRef.current = false;
        }
    };
};
