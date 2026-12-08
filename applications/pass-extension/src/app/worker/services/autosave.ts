import { c } from 'ttag';

import { fileAttachmentBuilder } from '@proton/pass/lib/file-attachments/helpers';
import { itemBuilder } from '@proton/pass/lib/items/item.builder';
import { hasUserIdentifier, matchesLoginPassword } from '@proton/pass/lib/items/item.predicates';
import { intoLoginItemPreview } from '@proton/pass/lib/items/item.utils';
import { getAutofillTargetDomains, getAutofillUrls } from '@proton/pass/lib/urls/utils/autofill';
import { hasPublicSuffix, parseUrl } from '@proton/pass/lib/urls/utils/parser';
import { intoDomainWithPort } from '@proton/pass/lib/urls/utils/utils';
import { itemCreate, itemEdit } from '@proton/pass/store/actions/creators/item';
import { selectAutosaveCandidate, selectLoginsWithCredentials } from '@proton/pass/store/selectors/autosave';
import { selectNonOptimisticItem } from '@proton/pass/store/selectors/items';
import { selectVisibleWritableShares } from '@proton/pass/store/selectors/shares';
import { selectAllAddresses, selectFeatureFlag, selectUser } from '@proton/pass/store/selectors/user';
import type { State } from '@proton/pass/store/types';
import { PassFeature } from '@proton/pass/types/api/features';
import type { LoginItem, SelectedItem } from '@proton/pass/types/data/items';
import { AutofillMode } from '@proton/pass/types/protobuf';
import type { Maybe } from '@proton/pass/types/utils';
import type { AutosavePrompt, RelatedLoginMatch } from '@proton/pass/types/worker/autosave';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';
import type { FormEntry } from '@proton/pass/types/worker/form';
import { prop } from '@proton/pass/utils/fp/lens';
import { canonicalizeInternalEmail, validateEmailAddress } from '@proton/shared/lib/helpers/email';

import { validateFormCredentials } from '../../../lib/utils/form-entry';
import { fetchRelatedOrigins } from '../../../lib/utils/webauthn';
import { WorkerMessageType } from '../../../types/messages';
import config from '../../config';
import WorkerMessageBroker from '../channel';
import { withContext } from '../context/inject';
import type { WorkerContextInterface } from '../context/types';

type LoginItemBuilder = ReturnType<typeof itemBuilder<'login'>>;

const intoAutosaveUrl = (pageUrl?: string) => {
    const { domain, subdomain, port, protocol } = parseUrl(pageUrl);
    return intoDomainWithPort({ domain: subdomain ?? domain, port, protocol });
};

/** Do not unwrap optimistic state during autosave service
 * updates. We increment revision numbers optimistically but
 * don't track failed actions in this service (unlike in UI). */
const editLogin = (
    ctx: WorkerContextInterface,
    { shareId, itemId }: SelectedItem,
    update: (item: LoginItemBuilder) => void
) => {
    const currentItem = selectNonOptimisticItem<'login'>(shareId, itemId)(ctx.service.store.getState());
    if (!currentItem) throw new Error(c('Error').t`Item does not exist`);

    const item = itemBuilder('login', currentItem.data);
    update(item);

    return ctx.service.store
        .dispatchAsyncRequest(itemEdit, {
            ...item.data,
            lastRevision: currentItem.revision,
            itemId,
            shareId,
            files: fileAttachmentBuilder(),
        })
        .then((res) => res.type === 'success');
};

const isCurrentProtonAccountLogin = (state: State, domain: string, userIdentifier: string): boolean => {
    if (domain !== parseUrl(config.SSO_URL).domain) return false;

    const user = selectUser(state);
    const emails = selectAllAddresses(state).map(prop('Email'));
    const accountIdentifiers = [user?.Name, user?.Email, ...emails];

    return accountIdentifiers.some(
        (accountIdentifier) =>
            accountIdentifier &&
            canonicalizeInternalEmail(accountIdentifier) === canonicalizeInternalEmail(userIdentifier)
    );
};

export const createAutoSaveService = () => {
    const resolve = withContext<(entry: FormEntry) => AutosavePrompt>((ctx, options) => {
        const { type, data, url, domain } = options;

        /* Validate form data completeness before processing */
        if (!validateFormCredentials(data, { type, partial: false })) return { shouldPrompt: false };

        const { userIdentifier, password } = data;
        const state = ctx.service.store.getState();
        const writableShareIds = selectVisibleWritableShares(state).map(prop('shareId'));
        const isCurrentProtonAccount = isCurrentProtonAccountLogin(state, domain, userIdentifier);

        /** Candidate selection runs the canonical matching engine on the full URL
         * of the page the form was filled on, so it accepts exactly what autofill
         * offered there - including path-sensitive rules that neither a bare domain
         * nor the post-submit page could score. Any surviving candidate therefore
         * already matches, and suppression only has to compare the credentials. */
        if (type === 'register') {
            /** For registration forms, search for matching entries in the
             * current domain without specifying a `userIdentifier`. This
             * will allow detecting partial matches. */
            const candidates = selectAutosaveCandidate({ url, shareIds: writableShareIds })(state);
            const pwMatches = candidates.filter(matchesLoginPassword(password));

            /** A complete match requires both:
             * - A matching `userIdentifier`
             * - A URL relationship accepted by the matching engine */
            const exactMatch = Boolean(userIdentifier) && pwMatches.some(hasUserIdentifier(userIdentifier));

            /** Skip if exact credentials already exist to prevent duplicates.
             * This can occur when password autosuggest triggers an autosave
             * request before this autosave request is processed. */
            if (exactMatch) return { shouldPrompt: false };

            /** If we found entries that match only by password but not
             * by full credentials, suggest updating those entries. */
            if (pwMatches.length > 0) {
                return {
                    shouldPrompt: true,
                    data: {
                        type: AutosaveMode.UPDATE,
                        candidates: pwMatches.map(intoLoginItemPreview),
                        isCurrentProtonAccount,
                    },
                };
            }

            /** No candidates found - prompt to save as new credentials  */
            return { shouldPrompt: true, data: { type: AutosaveMode.NEW, isCurrentProtonAccount } };
        }

        /** First check for existing login items across all shares(including
         * read-only). This will ensure we don't create duplicates when credentials
         * exist in a read-only vault that the user is currently accessing */
        const candidates = selectAutosaveCandidate({ url, userIdentifier })(state);

        /** No candidates found - prompt to save as new credentials */
        if (candidates.length === 0) {
            return { shouldPrompt: true, data: { type: AutosaveMode.NEW, isCurrentProtonAccount } };
        }

        /** If any share (writable or read-only) contains an exact credential
         * match, skip the autosave prompt to prevent duplicates. */
        const exactMatch = candidates.some(matchesLoginPassword(password));
        if (exactMatch) return { shouldPrompt: false };

        /** Filter on only writable shares for potential updates */
        const writableCandidates = candidates
            .filter(({ shareId }) => writableShareIds.includes(shareId))
            .map(intoLoginItemPreview);

        /* If matching entries were found but passwords or full url differ,
         * prompt the user to update the existing entries. */
        if (writableCandidates.length > 0) {
            return {
                shouldPrompt: true,
                data: { type: AutosaveMode.UPDATE, candidates: writableCandidates, isCurrentProtonAccount },
            };
        }

        /** No candidates found - prompt to save as new credentials */
        return { shouldPrompt: true, data: { type: AutosaveMode.NEW, isCurrentProtonAccount } };
    });

    WorkerMessageBroker.registerMessage(
        WorkerMessageType.AUTOSAVE_REQUEST,
        withContext(async (ctx, { payload }, sender) => {
            /** - For sub-frame autosaves, we save the login for the iframe URL and not the page embedding it.
             * - Top-frame autosaves have no `iframeUrl` and use `sender.tab.url`. */
            const url = intoAutosaveUrl(payload.iframeUrl ?? sender.tab?.url);

            if (payload.type === AutosaveMode.NEW) {
                const item = itemBuilder('login');
                const content = item.get('content');

                item.get('metadata')
                    .set('name', payload.name)
                    .set('note', c('Info').t`Autosaved on ${url}`);

                content
                    .set('password', payload.password)
                    .set('autofillUrls', url ? [{ url, mode: AutofillMode.Default }] : [])
                    .set('passkeys', payload.passkey ? [payload.passkey] : []);

                // TODO: migrate to use Rust's email validation
                if (validateEmailAddress(payload.userIdentifier)) content.set('itemEmail', payload.userIdentifier);
                else content.set('itemUsername', payload.userIdentifier);

                return ctx.service.store
                    .dispatchAsyncRequest(itemCreate, {
                        ...item.data,
                        extraData: { withAlias: false },
                        optimisticId: payload.optimisticId,
                        shareId: payload.shareId,
                        folderId: payload.folderId,
                        files: fileAttachmentBuilder(),
                    })
                    .then((res) => res.type === 'success');
            }

            if (payload.type === AutosaveMode.UPDATE) {
                const { passkey } = payload;

                return editLogin(ctx, payload, (item) => {
                    item.get('metadata').set('name', payload.name);

                    const content = item.get('content');
                    content
                        .set('password', (password) => (passkey ? password : payload.password))
                        .set('passkeys', (passkeys) => (passkey ? [...passkeys, passkey] : passkeys));

                    // TODO: migrate to use Rust's email validation
                    const isEmail = validateEmailAddress(payload.userIdentifier);
                    const userIdKey = isEmail ? 'itemEmail' : 'itemUsername';
                    content.set(userIdKey, (value) => (passkey ? value : payload.userIdentifier));
                });
            }

            return false;
        })
    );

    /** Logins with the same credentials and either no website, or on another site
     * that lists this page in its `/.well-known/webauthn` file */
    WorkerMessageBroker.registerMessage(
        WorkerMessageType.AUTOSAVE_RELATED_LOGINS,
        withContext(async (ctx, { payload }, sender) => {
            const state = ctx.service.store.getState();
            if (!selectFeatureFlag(PassFeature.PassAutosaveRelatedOrigins)(state)) return { candidates: [] };

            const pageUrl = payload.iframeUrl ?? sender.tab?.url;
            const currentDomain = parseUrl(pageUrl).domain;
            const currentOrigin = pageUrl ? new URL(pageUrl).origin : null;
            if (!currentDomain || !currentOrigin) return { candidates: [] };

            const shareIds = selectVisibleWritableShares(state).map(prop('shareId'));
            /** An existing rule for this site, including `Never`, takes precedence */
            const hasRuleOnCurrentDomain = (item: LoginItem) =>
                getAutofillUrls(item.data.content.autofillUrls).some((url) => parseUrl(url).domain === currentDomain);

            const sameCredentials = selectLoginsWithCredentials({ ...payload, shareIds })(state).filter(
                (item) => !hasRuleOnCurrentDomain(item)
            );

            const otherDomains = new Map(
                sameCredentials.map((item) => [
                    item,
                    getAutofillTargetDomains(item.data.content.autofillUrls).filter(hasPublicSuffix),
                ])
            );

            const domains = new Set(Array.from(otherDomains.values()).flat());
            const listingCurrentOrigin = new Set(
                (
                    await Promise.all(
                        Array.from(domains, async (domain) =>
                            (await fetchRelatedOrigins(domain)).includes(currentOrigin) ? [domain] : []
                        )
                    )
                ).flat()
            );

            const isOnRelatedWebsite = (item: LoginItem) =>
                otherDomains.get(item)?.some((domain) => listingCurrentOrigin.has(domain));

            const getMatch = (item: LoginItem): Maybe<RelatedLoginMatch> => {
                if (item.data.content.autofillUrls.length === 0) return 'no_website';
                if (isOnRelatedWebsite(item)) return 'related_website';
            };

            const candidates = sameCredentials.flatMap((item) => {
                const match = getMatch(item);
                return match ? [{ ...intoLoginItemPreview(item), match }] : [];
            });

            return { candidates };
        })
    );

    WorkerMessageBroker.registerMessage(
        WorkerMessageType.AUTOSAVE_ADD_URL,
        withContext(async (ctx, { payload }, sender) => {
            const url = intoAutosaveUrl(payload.iframeUrl ?? sender.tab?.url);
            if (!url) return false;

            const addUrl = (item: LoginItemBuilder) =>
                item
                    .get('content')
                    .set('autofillUrls', (autofillUrls) =>
                        autofillUrls.some((autofillUrl) => autofillUrl.url === url)
                            ? autofillUrls
                            : [...autofillUrls, { url, mode: AutofillMode.Default }]
                    );

            const results = await Promise.all(payload.items.map((selected) => editLogin(ctx, selected, addUrl)));
            return results.every(Boolean);
        })
    );

    return { resolve };
};

export type AutoSaveService = ReturnType<typeof createAutoSaveService>;
