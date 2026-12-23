import { useEffect, useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useHandler } from '@proton/hooks/useHandler';

import type { ContextFilter } from '../llm';
import { collapseCompactedChain } from '../llm/compaction/collapse';
import { useLumoDispatch, useLumoSelector } from '../redux/hooks';
import { selectAttachments } from '../redux/selectors';
import { pullAttachmentRequest } from '../redux/slices/core/attachments';
import { attachmentDataCache } from '../services/attachmentDataCache';
import type { AttachmentId, Message, SpaceId } from '../types';
import { Role } from '../types';
import { isIndexBackedAttachment } from '../util/resolveProjectFiles';

const ATTACHMENT_RESTORE_TIMEOUT_MS = 15_000;

export const useRestoreConversationAttachments = (
    messages: Message[],
    spaceId?: SpaceId,
    filters: ContextFilter[] = [],
    messageMap?: Record<string, Message>
) => {
    const dispatch = useLumoDispatch();
    const { createNotification } = useNotifications();
    const attachments = useLumoSelector(selectAttachments);
    const remoteIds = useLumoSelector((state) => state.idmap.local2remote.attachment);
    const loading = useLumoSelector((state) => state.attachmentLoadingState);
    const conversationId = messages[0]?.conversationId;
    const [loadingAtRequest, setLoadingAtRequest] = useState(
        () => new Map<AttachmentId, (typeof loading)[string] | undefined>()
    );
    const [skipped, setSkipped] = useState<Set<AttachmentId>>(() => new Set());
    const [historyIds, setHistoryIds] = useState<AttachmentId[]>([]);
    const [scope, setScope] = useState({ conversationId, spaceId });
    if (scope.conversationId !== conversationId || scope.spaceId !== spaceId) {
        setScope({ conversationId, spaceId });
        setLoadingAtRequest(new Map());
        setHistoryIds([]);
        setSkipped(new Set());
    }

    const missing = new Map<AttachmentId, { filename: string; status: 'request' | 'pending' | 'failed' }>();

    for (const message of messages) {
        if (message.role !== Role.User || !message.attachments?.length) continue;
        for (const file of message.attachments) {
            const { id } = file;
            const attachment = attachments[id] ?? file;
            if (
                loading[id]?.deleted ||
                file.role === Role.Assistant ||
                attachment.role === Role.Assistant ||
                isIndexBackedAttachment(file) ||
                isIndexBackedAttachment(attachment) ||
                attachment.markdown !== undefined ||
                attachment.data ||
                attachmentDataCache.hasData(id)
            ) {
                continue;
            }
            const request =
                spaceId && remoteIds[id] && !attachment.processing && !attachment.error && !loadingAtRequest.has(id);
            const failed = attachment.error || (loading[id]?.error && loading[id] !== loadingAtRequest.get(id));
            missing.set(id, {
                filename: attachment.filename,
                status: request ? 'request' : failed ? 'failed' : 'pending',
            });
        }
    }

    const requiredFor = (chain: Message[]) => {
        const required = new Set<AttachmentId>();
        if (!missing.size) return required;
        for (const message of collapseCompactedChain(chain, messageMap).chain) {
            if (message.role !== Role.User || !message.attachments?.length) continue;
            const excluded = filters.find((filter) => filter.messageId === message.id)?.excludedFiles;
            for (const file of message.attachments) {
                if (missing.has(file.id) && !excluded?.includes(file.filename) && !skipped.has(file.id)) {
                    required.add(file.id);
                }
            }
        }
        return required;
    };

    useEffect(() => {
        if (!spaceId) return;
        let next: typeof loadingAtRequest | undefined;
        for (const [id, file] of missing) {
            if (file.status !== 'request') continue;
            next ??= new Map(loadingAtRequest);
            next.set(id, loading[id]);
            if (!loading[id]?.loading) dispatch(pullAttachmentRequest({ id, spaceId }));
        }
        if (next) setLoadingAtRequest(next);
    }, [dispatch, loading, loadingAtRequest, spaceId, missing]);

    const failed = (id: AttachmentId) => missing.get(id)?.status === 'failed';
    const required = requiredFor(messages);
    const checkHistory = (chain: Message[]) => {
        const pending = [...requiredFor(chain)];
        if (pending.length) setHistoryIds(pending);
        return pending.every(failed);
    };
    const failedIds: AttachmentId[] = [];
    const pendingIds: AttachmentId[] = [];
    for (const [id, file] of missing) {
        if (skipped.has(id) || (!required.has(id) && !historyIds.includes(id))) continue;
        (file.status === 'failed' ? failedIds : pendingIds).push(id);
    }
    useEffect(() => {
        if (!failedIds.length) return;
        const filename = missing.get(failedIds[0])?.filename;
        createNotification({
            type: 'warning',
            text:
                failedIds.length === 1 && filename
                    ? c('collider_2025:Info').t`Could not load ${filename}. You can continue without this file.`
                    : c('collider_2025:Info').t`Some attachments could not be restored.`,
        });
        setSkipped((current) => new Set([...current, ...failedIds]));
    }, [createNotification, failedIds, missing]);

    const waiting = pendingIds.length > 0;
    const onTimeout = useHandler(() => {
        if (pendingIds.length) setSkipped((current) => new Set([...current, ...pendingIds]));
    });
    useEffect(() => {
        if (!waiting) return;
        const timer = setTimeout(onTimeout, ATTACHMENT_RESTORE_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [waiting, conversationId, spaceId, onTimeout]);

    return {
        blocked: pendingIds.some((id) => required.has(id)),
        checkHistory,
        shouldOmit: (id: AttachmentId) => missing.has(id) && (failed(id) || skipped.has(id)),
    };
};
