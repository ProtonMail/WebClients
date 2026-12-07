import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { useOrganization } from '@proton/account/organization/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import Prompt from '@proton/components/components/prompt/Prompt';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { getLoadingUsageState, useAllPersonalAccessTokensUsage } from '../../hooks/usePersonalAccessTokenUsage';
import {
    type ListPersonalAccessTokensResponse,
    type PersonalAccessToken,
    deletePersonalAccessTokenRequest,
    listPersonalAccessTokensRequest,
} from '../../remote/personalAccessToken';
import { ApiKeyCard } from './ApiKeyCard';
import { CreateKeyForm } from './CreateKeyForm';
import { TokenRevealModal } from './TokenRevealModal';

import './ApiKeysPanel.scss';

const ApiKeysPanel = () => {
    const api = useApi();
    const { createNotification } = useNotifications();
    const { hasLumoPlus } = useLumoPlan();
    const [organization, organizationLoading] = useOrganization();
    const isCreationDisabled = !!organization?.Settings?.PersonalAccessTokenCreationDisabled;

    const apiRef = useRef(api);
    apiRef.current = api;
    const createNotificationRef = useRef(createNotification);
    createNotificationRef.current = createNotification;

    const [tokens, setTokens] = useState<PersonalAccessToken[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set());
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [revealedToken, setRevealedToken] = useState<string | null>(null);
    const [tokenToDelete, setTokenToDelete] = useState<PersonalAccessToken | null>(null);

    const tokenIds = useMemo(() => tokens.map((t) => t.PersonalAccessTokenID), [tokens]);
    const { byId } = useAllPersonalAccessTokensUsage(tokenIds);

    const loadTokens = useCallback(async () => {
        if (!hasLumoPlus) {
            return;
        }
        setIsLoading(true);
        try {
            const response = await apiRef.current<ListPersonalAccessTokensResponse>(listPersonalAccessTokensRequest());
            setTokens(response.PersonalAccessTokens.PersonalAccessTokens ?? []);
        } catch {
            createNotificationRef.current({
                type: 'error',
                text: c('collider_2025: Error').t`Failed to load API keys`,
            });
        } finally {
            setIsLoading(false);
        }
    }, [hasLumoPlus]);

    useEffect(() => {
        if (!hasLumoPlus) {
            setIsLoading(false);
            setTokens([]);
            return;
        }

        let ignore = false;

        void (async () => {
            setIsLoading(true);
            try {
                const response = await apiRef.current<ListPersonalAccessTokensResponse>(
                    listPersonalAccessTokensRequest()
                );
                if (!ignore) {
                    setTokens(response.PersonalAccessTokens.PersonalAccessTokens ?? []);
                }
            } catch {
                if (!ignore) {
                    createNotificationRef.current({
                        type: 'error',
                        text: c('collider_2025: Error').t`Failed to load API keys`,
                    });
                }
            } finally {
                if (!ignore) {
                    setIsLoading(false);
                }
            }
        })();

        return () => {
            ignore = true;
        };
    }, [hasLumoPlus]);

    const handleDelete = async (id: string) => {
        setDeletingIds((prev) => new Set(prev).add(id));
        try {
            await api(deletePersonalAccessTokenRequest(id));
            setTokens((prev) => prev.filter((t) => t.PersonalAccessTokenID !== id));
            createNotification({ text: c('collider_2025: Notification').t`API key deleted` });
        } catch {
            createNotification({
                type: 'error',
                text: c('collider_2025: Error').t`Failed to delete API key`,
            });
        } finally {
            setDeletingIds((prev) => {
                const next = new Set(prev);
                next.delete(id);
                return next;
            });
        }
    };

    const handleCreated = (token: string) => {
        setShowCreateForm(false);
        setRevealedToken(token);
        void loadTokens();
    };

    const showNewKeyButton = hasLumoPlus && !showCreateForm && !organizationLoading && !isCreationDisabled;

    return (
        <div className="api-keys-panel flex flex-column gap-5 w-full min-w-0">
            {revealedToken && <TokenRevealModal token={revealedToken} onClose={() => setRevealedToken(null)} />}

            {tokenToDelete && (
                <Prompt
                    open
                    onClose={() => setTokenToDelete(null)}
                    title={c('collider_2025: Title').t`Delete API key?`}
                    buttons={[
                        <Button
                            color="danger"
                            key="delete"
                            onClick={() => {
                                void handleDelete(tokenToDelete.PersonalAccessTokenID);
                                setTokenToDelete(null);
                            }}
                        >
                            {c('Action').t`Delete key`}
                        </Button>,
                        <Button key="cancel" onClick={() => setTokenToDelete(null)}>
                            {c('Action').t`Cancel`}
                        </Button>,
                    ]}
                >
                    <p className="m-0">
                        {
                            // translator: ${tokenToDelete.Name} is the name of the API key being deleted.
                            c('collider_2025: Info')
                                .t`"${tokenToDelete.Name}" will stop working immediately. This cannot be undone.`
                        }
                    </p>
                </Prompt>
            )}

            <div className="flex items-center justify-space-between gap-4">
                <div>
                    <h1 className="m-0 mb-1 lumo-headline-small">{c('collider_2025: Title').t`Your API keys`}</h1>
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                        {c('collider_2025: Description')
                            .t`Create and revoke keys for your own programmatic access. Each key is shown only once.`}
                    </p>
                </div>
                {showNewKeyButton && (
                    <Button
                        color="norm"
                        size="small"
                        className="inline-flex items-center gap-1.5 shrink-0"
                        onClick={() => setShowCreateForm(true)}
                        type="button"
                    >
                        <LumoIcon name="Plus" width={12} height={12} />
                        {c('Action').t`New key`}
                    </Button>
                )}
            </div>

            {!hasLumoPlus ? (
                <div className="p-4 border radius-12 lumo-body-small lumo-color-glyph-mid lumo-bg-control-fill">
                    {c('collider_2025: Info').t`Assign a ${LUMO_SHORT_APP_NAME} seat to create a personal API key.`}
                </div>
            ) : (
                <>
                    {isCreationDisabled ? (
                        <div className="p-4 border radius-12 lumo-body-small lumo-color-glyph-mid lumo-bg-control-fill">
                            {c('collider_2025: Info')
                                .t`Your organization has turned off API key creation. Contact your administrator.`}
                        </div>
                    ) : (
                        showCreateForm && (
                            <CreateKeyForm onCancel={() => setShowCreateForm(false)} onCreated={handleCreated} />
                        )
                    )}

                    {isLoading ? (
                        <div className="flex flex-column gap-2">
                            <div className="api-keys-skeleton-item" />
                            <div className="api-keys-skeleton-item" />
                        </div>
                    ) : tokens.length === 0 ? (
                        <div className="flex flex-column items-center justify-center text-center gap-3 pt-12 pb-8">
                            <div className="api-keys-empty-icon mb-1 flex items-center justify-center radius-16 lumo-color-glyph-brand-text">
                                <LumoIcon name="KeyRound" size={24} />
                            </div>
                            <p className="api-keys-empty-title m-0 lumo-title-medium lumo-color-glyph">{c(
                                'collider_2025: Title'
                            ).t`No API keys yet`}</p>
                            <p className="api-keys-empty-subtitle m-0 lumo-body-small lumo-color-glyph-mid">
                                {c('collider_2025: Description')
                                    .t`Create a key to integrate ${LUMO_SHORT_APP_NAME} with your scripts and tools.`}
                            </p>
                        </div>
                    ) : (
                        <div className="flex flex-column gap-2">
                            {tokens.map((token) => (
                                <ApiKeyCard
                                    key={token.PersonalAccessTokenID}
                                    token={token}
                                    usage={byId[token.PersonalAccessTokenID] ?? getLoadingUsageState()}
                                    onDelete={() => setTokenToDelete(token)}
                                    isDeleting={deletingIds.has(token.PersonalAccessTokenID)}
                                />
                            ))}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default ApiKeysPanel;
