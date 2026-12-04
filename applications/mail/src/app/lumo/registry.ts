import { c } from 'ttag';

import { IcBrandProton } from '@proton/icons/icons/IcBrandProton';
import { IcGlobe } from '@proton/icons/icons/IcGlobe';
import type {
    JSONSchema,
    ToolDefinition,
    ToolHandler,
    ToolHandlers,
    ToolName,
} from '@proton/llm/lib/lumoAgent/contracts/types';
import { createLoadGuideDefinition } from '@proton/llm/lib/lumoAgent/engine/loadGuide';
import type { CardRenderers, LumoAgentConfig } from '@proton/llm/lib/lumoAgent/ui/types';
import { LumoClientType } from '@proton/lumo-api-client/types-api';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getTimezone } from '@proton/shared/lib/date/timezone';

import { buildStandaloneMailSearchGuide } from './guides/searchGuide';
import { STANDALONE_PROTON_SIEVE_DIALECT_REFERENCE } from './guides/sieveGuide';
import { INBOX_CATEGORIES } from './helpers/categories';
import { buildFixedReferences } from './helpers/defaultFolders';
import { buildMailContext } from './mailContext';
import { MAIL_RULES } from './rules';
import { createDraftModule } from './skills/compose/createDraft';
import { reviseDraftModule } from './skills/compose/reviseDraft';
import { createFilterModule } from './skills/filters/createFilter';
import { updateFilterModule } from './skills/filters/updateFilter';
import { addContactModule } from './skills/organise/addContact';
import { applyLabelsModule } from './skills/organise/applyLabels';
import { createFolderModule, createLabelModule } from './skills/organise/createEntity';
import { moveEmailsModule } from './skills/organise/moveEmails';
import { renameFolderModule } from './skills/organise/renameFolder';
import { renameLabelModule } from './skills/organise/renameLabel';
import { setLocationReadModule } from './skills/organise/setLocationRead';
import { setReadModule } from './skills/organise/setRead';
import { setStarredModule } from './skills/organise/setStarred';
import { snoozeEmailsModule } from './skills/organise/snoozeEmails';
import { updateContactModule } from './skills/organise/updateContact';
import { findContactsModule } from './skills/reads/findContacts';
import { listFiltersModule } from './skills/reads/listFilters';
import { listFoldersModule } from './skills/reads/listFolders';
import { listLabelsModule } from './skills/reads/listLabels';
import { MAILBOX_FILTERS, MAILBOX_SORTS } from './skills/reads/mailboxView';
import { openFolderModule } from './skills/reads/openFolder';
import { readComposerModule } from './skills/reads/readComposer';
import { readEmailModule } from './skills/reads/readEmail';
import { readOpenEmailModule } from './skills/reads/readOpenEmail';
import { readThreadModule } from './skills/reads/readThread';
import { searchModule } from './skills/reads/search';
import { viewEmailsModule } from './skills/reads/viewEmails';
import { readAutoReplyModule, setAutoReplyModule } from './skills/settings/autoReply';
import { CosmeticSetting, changeSettingsModule, readSettingsModule } from './skills/settings/cosmetic';
import { changeSignatureModule, readSignatureModule, removeSignatureModule } from './skills/settings/signature';
import { openSupportTicketModule } from './skills/support/openSupportTicket';
import { STANDALONE_DESCRIPTIONS } from './standaloneDescriptions';
import type { LumoMailConfigTelemetry } from './telemetry/useLumoMailTelemetry';
import type { MailToolDeps, MailToolModule } from './toolModule';
import type { LumoModelChoice } from './useLumoModelChoice';
import { WELCOME_SUGGESTIONS } from './welcomeSuggestions';

/**
 * The Mail tool pack. Each entry is a self-contained module (definition + handler factory + optional
 * card renderer — see {@link MailToolModule}); adding a tool means adding it here and nowhere else.
 * {@link buildLumoMailConfig} splits the modules back into the layered inputs the framework expects:
 * definitions for the engine, store-bound handlers for dispatch, card renderers for the UI.
 */
const MODULES: MailToolModule[] = [
    // Reads
    viewEmailsModule,
    openFolderModule,
    searchModule,
    readEmailModule,
    readOpenEmailModule,
    readThreadModule,
    readComposerModule,
    listFoldersModule,
    listLabelsModule,
    listFiltersModule,
    findContactsModule,
    readSettingsModule,
    readAutoReplyModule,
    readSignatureModule,
    // Mutations
    moveEmailsModule,
    setStarredModule,
    setReadModule,
    applyLabelsModule,
    setLocationReadModule,
    createFolderModule,
    createLabelModule,
    snoozeEmailsModule,
    renameFolderModule,
    renameLabelModule,
    addContactModule,
    updateContactModule,
    // Filters
    createFilterModule,
    updateFilterModule,
    // Settings
    changeSettingsModule,
    setAutoReplyModule,
    changeSignatureModule,
    removeSignatureModule,
    // Compose
    createDraftModule,
    reviseDraftModule,
    // Support
    openSupportTicketModule,
];

/**
 * Report how a tool run went, and leave the run itself alone. The rethrow is the point: the error is
 * what the engine feeds back to the model, so swallowing it would cost more than the measurement is worth.
 */
const withToolTelemetry =
    ({ name, kind }: ToolDefinition, handler: ToolHandler, telemetry: LumoMailConfigTelemetry): ToolHandler =>
    async (params, toolDeps) => {
        try {
            const result = await handler(params, toolDeps);
            telemetry.toolSucceeded(name, kind);
            return result;
        } catch (error) {
            telemetry.toolFailed(name, kind);
            throw error;
        }
    };

/** The standalone prompt's guides, rewritten to sit beside its own parameter descriptions. */
const STANDALONE_GUIDES: Partial<Record<ToolName, (deps: MailToolDeps) => string>> = {
    search: (mail) => buildStandaloneMailSearchGuide(mail.getESStatus()),
    create_filter: () => STANDALONE_PROTON_SIEVE_DIALECT_REFERENCE,
    update_filter: () => STANDALONE_PROTON_SIEVE_DIALECT_REFERENCE,
};

/** Closed parameter vocabularies, sent as schema enums only with the standalone prompt, which lists them too. */
const STANDALONE_ENUMS: Partial<Record<ToolName, Record<string, readonly unknown[]>>> = {
    open_folder: {
        category: [...INBOX_CATEGORIES, null],
        filter: [...MAILBOX_FILTERS, null],
        sort: [...MAILBOX_SORTS, null],
    },
    set_location_read: { category: [...INBOX_CATEGORIES, null] },
    search: { category: [...INBOX_CATEGORIES, null], filter: [...MAILBOX_FILTERS, null] },
    move_emails: { category: [...INBOX_CATEGORIES, null] },
    change_settings: { setting: Object.values(CosmeticSetting) },
};

const withEnums = (schema: JSONSchema, enums: Record<string, readonly unknown[]>): JSONSchema => ({
    ...schema,
    properties: {
        ...schema.properties,
        ...Object.fromEntries(
            Object.entries(enums).map(([key, values]) => [key, { ...schema.properties[key], enum: values }])
        ),
    },
});

const withDescriptions = (schema: JSONSchema, descriptions: Record<string, string>): JSONSchema => {
    return {
        ...schema,
        properties: Object.fromEntries(
            Object.entries<JSONSchema>(schema.properties).map(([key, property]) => {
                return [key, { ...property, description: descriptions[key] }];
            })
        ),
    };
};

/**
 * The definitions carry the standalone descriptions instead of the modules' own wording and examples, so the chat
 * template renders them in the model's native tool block. Their schemas must match the `<functions>` block the Lumo
 * backend still serves to Mail bundles that send no descriptions.
 */
const toStandaloneDefinition = (
    { toolDescription, examples, ...definition }: ToolDefinition,
    deps: MailToolDeps
): ToolDefinition => {
    const guide = STANDALONE_GUIDES[definition.name];
    const enums = STANDALONE_ENUMS[definition.name];
    const { description, parameters } = STANDALONE_DESCRIPTIONS[definition.name];
    const paramsSchema = withDescriptions(definition.paramsSchema, parameters);

    return {
        ...definition,
        toolDescription: description,
        paramsSchema: enums ? withEnums(paramsSchema, enums) : paramsSchema,
        ...(guide && { guide: () => guide(deps) }),
    };
};

/**
 * A rejected argument check is a failed run too: before `checkParams` existed, the same rejections were
 * thrown by the handler and counted there.
 */
const withCheckTelemetry = (definition: ToolDefinition, telemetry: LumoMailConfigTelemetry): ToolDefinition => {
    const { name, kind, checkParams } = definition;
    if (!checkParams) {
        return definition;
    }

    return {
        ...definition,
        checkParams: (params, context) => {
            try {
                checkParams(params, context);
            } catch (error) {
                telemetry.toolFailed(name, kind);
                throw error;
            }
        },
    };
};

/** The module's store-bound check runs after the definition's own store-free one. */
const withStoreCheck = (
    definition: ToolDefinition,
    storeCheck: NonNullable<ToolDefinition['checkParams']> | undefined
): ToolDefinition => {
    const { checkParams } = definition;
    if (!storeCheck) {
        return definition;
    }

    return {
        ...definition,
        checkParams: (params, context) => {
            checkParams?.(params, context);
            storeCheck(params, context);
        },
    };
};

/**
 * Assemble the {@link LumoAgentConfig} handed to `useLumoAgent`, binding every handler to the Mail
 * store via `deps`. Called ONCE from the provider (deps read current values through getters/methods, so
 * the built config stays referentially stable across renders — the hook rebuilds its executor only when
 * the config identity changes). `standalonePrompt` drops the composed prompt and calls as the Lumo Mail
 * client, whose standalone system prompt the Lumo backend serves. `getModelChoice` is read once per send,
 * so a switch applies from the next message.
 */
export const buildLumoMailConfig = (
    deps: MailToolDeps,
    telemetry: LumoMailConfigTelemetry,
    standalonePrompt: boolean,
    getModelChoice: () => LumoModelChoice
): LumoAgentConfig => {
    const definitions: ToolDefinition[] = MODULES.map(
        ({ definition: rawDefinition, createCheckParams, createGuide }) => {
            const definition = withCheckTelemetry(withStoreCheck(rawDefinition, createCheckParams?.(deps)), telemetry);
            if (!createGuide) {
                return definition;
            }
            // needsGuide too: a guide is only ever reachable through `load_guide`.
            return { ...definition, needsGuide: true, guide: () => createGuide(deps) };
        }
    );

    const handlers: ToolHandlers = Object.fromEntries(
        MODULES.map(({ definition, createHandler }) => [
            definition.name,
            withToolTelemetry(definition, createHandler(deps), telemetry),
        ])
    );

    const cardRenderers: CardRenderers = Object.fromEntries(
        MODULES.filter((module) => module.cardRenderer).map((module) => [module.definition.name, module.cardRenderer])
    );

    // Framework-owned and executor-handled, so it contributes a definition but no handler.
    const loadGuide = createLoadGuideDefinition(definitions);
    const allDefinitions = loadGuide ? [...definitions, loadGuide] : definitions;

    const prompt: Pick<
        LumoAgentConfig,
        'definitions' | 'productRules' | 'serverPrompt' | 'clientType' | 'turnContext'
    > = standalonePrompt
        ? {
              definitions: allDefinitions.map((definition) => toStandaloneDefinition(definition, deps)),
              serverPrompt: true,
              clientType: LumoClientType.LumoMail,
              turnContext: (references) =>
                  buildMailContext(
                      deps.store.getState(),
                      references,
                      new Date(),
                      getTimezone(),
                      deps.getActiveCategoryTabs()
                  ),
          }
        : { definitions: allDefinitions, productRules: () => MAIL_RULES };

    return {
        ...prompt,
        handlers,
        cardRenderers,
        fixedReferences: buildFixedReferences(),
        suggestions: WELCOME_SUGGESTIONS,
        telemetry,
        showContextLimitToast: true,
        modelTier: getModelChoice,
        // Run backend-side, so unlike MODULES they contribute no handler and no card — opt-in plus wording.
        serverTools: ['web_search', 'proton_info'],
        serverToolMeta: {
            web_search: { label: () => c('Info').t`Searched the web`, icon: IcGlobe },
            proton_info: { label: () => c('Info').t`Checked ${BRAND_NAME} support`, icon: IcBrandProton },
        },
    };
};
