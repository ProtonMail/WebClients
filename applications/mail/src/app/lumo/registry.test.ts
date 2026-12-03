import { ToolInputError } from '@proton/llm/lib/lumoAgent/contracts/errors';
import type { JSONSchema, ReferenceRegistry, ToolDefinition } from '@proton/llm/lib/lumoAgent/contracts/types';
import { LOAD_GUIDE_TOOL_NAME, resolveGuide } from '@proton/llm/lib/lumoAgent/engine/loadGuide';
import { createReferenceRegistry } from '@proton/llm/lib/lumoAgent/engine/referenceRegistry';
import { LumoClientType } from '@proton/lumo-api-client/types-api';
import type { CategoryTab } from '@proton/mail/features/categoriesView/categoriesConstants';
import { CATEGORIES_COLOR_SHADES } from '@proton/mail/features/categoriesView/categoriesConstants';
import { buildFolder } from '@proton/mail/testing/buildFolder';
import { buildLabel } from '@proton/mail/testing/buildLabel';
import type { CategoryLabelID } from '@proton/shared/lib/constants';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { getTimezone } from '@proton/shared/lib/date/timezone';

import { buildMailSearchGuide, buildStandaloneMailSearchGuide } from './guides/searchGuide';
import { PROTON_SIEVE_DIALECT_REFERENCE, STANDALONE_PROTON_SIEVE_DIALECT_REFERENCE } from './guides/sieveGuide';
import { INBOX_CATEGORIES } from './helpers/categories';
import { DefaultFolderReference } from './helpers/defaultFolders';
import { indexedESStatus } from './helpers/navigation.test.helpers';
import { buildMailContext } from './mailContext';
import { buildLumoMailConfig } from './registry';
import { MAIL_RULES } from './rules';
import { createFilterModule } from './skills/filters/createFilter';
import { updateFilterModule } from './skills/filters/updateFilter';
import { moveEmailsModule } from './skills/organise/moveEmails';
import { setLocationReadModule } from './skills/organise/setLocationRead';
import { MAILBOX_FILTERS, MAILBOX_SORTS } from './skills/reads/mailboxView';
import { openFolderModule } from './skills/reads/openFolder';
import { searchModule } from './skills/reads/search';
import { CosmeticSetting, changeSettingsModule } from './skills/settings/cosmetic';
import { STANDALONE_DESCRIPTIONS } from './standaloneDescriptions';
import type { LumoMailConfigTelemetry } from './telemetry/useLumoMailTelemetry';
import type { MailToolDeps, MailToolModule } from './toolModule';
import { buildMailToolDeps } from './toolModule.test.helpers';
import { LumoModelChoice } from './useLumoModelChoice';

const buildTelemetry = (): LumoMailConfigTelemetry => ({
    promptSent: vi.fn(),
    chainEnded: vi.fn(),
    confirmAnswered: vi.fn(),
    toolSucceeded: vi.fn(),
    toolFailed: vi.fn(),
});

const getMaxModel = () => LumoModelChoice.MAX;

const buildConfig = (getFolders: MailToolDeps['getFolders']) => {
    const telemetry = buildTelemetry();
    const { handlers } = buildLumoMailConfig(buildMailToolDeps({ getFolders }), telemetry, false, getMaxModel);

    return { telemetry, runListFolders: () => handlers.list_folders!({}, { references: createReferenceRegistry() }) };
};

describe('the telemetry wrapper around every Mail tool handler', () => {
    it('reports a handler that returned, under its own name and kind', async () => {
        const { telemetry, runListFolders } = buildConfig(() => []);

        await runListFolders();

        expect(telemetry.toolSucceeded).toHaveBeenCalledWith('list_folders', 'read');
        expect(telemetry.toolFailed).not.toHaveBeenCalled();
    });

    // The rethrow is the assertion that matters: the error is what the engine feeds back to the model,
    // so a wrapper that swallowed it would cost far more than the measurement is worth.
    it('reports a handler that threw and still rejects to the caller', async () => {
        const refused = new Error('the mailbox refused that');
        const { telemetry, runListFolders } = buildConfig(() => {
            throw refused;
        });

        await expect(runListFolders()).rejects.toBe(refused);

        expect(telemetry.toolFailed).toHaveBeenCalledWith('list_folders', 'read');
        expect(telemetry.toolSucceeded).not.toHaveBeenCalled();
    });
});

describe('the telemetry wrapper around a tool argument check', () => {
    const createDraftCheck = () => {
        const telemetry = buildTelemetry();
        const { definitions } = buildLumoMailConfig(buildMailToolDeps(), telemetry, false, getMaxModel);
        const checkParams = definitions.find((definition) => definition.name === 'create_draft')!.checkParams!;

        return { telemetry, checkParams };
    };

    const context = { references: createReferenceRegistry() };

    it('reports a rejected check as a failed run and still throws to the engine', () => {
        const { telemetry, checkParams } = createDraftCheck();

        expect(() => checkParams({ kind: 'new', to: ['ada@example.com'], body: ' ' }, context)).toThrow(ToolInputError);

        expect(telemetry.toolFailed).toHaveBeenCalledWith('create_draft', 'mutation');
    });

    it('reports nothing for a check that passes', () => {
        const { telemetry, checkParams } = createDraftCheck();

        checkParams({ kind: 'new', to: ['ada@example.com'], body: 'Hi Ada' }, context);

        expect(telemetry.toolFailed).not.toHaveBeenCalled();
        expect(telemetry.toolSucceeded).not.toHaveBeenCalled();
    });
});

// The store-bound name check is composed in by the config, so only the built definitions run it.
describe('the name clash check on the folder and label tools', () => {
    const nameCheck = (name: string) => {
        const telemetry = buildTelemetry();
        const deps = buildMailToolDeps({
            getFolders: () => [
                buildFolder({ ID: 'RECEIPTS', Name: 'Receipts', Path: 'Receipts' }),
                buildFolder({ ID: 'TRAVEL', Name: 'Travel', Path: 'Travel' }),
            ],
            getLabels: () => [buildLabel({ ID: 'BILLS', Name: 'Bills' })],
        });
        const { definitions } = buildLumoMailConfig(deps, telemetry, false, getMaxModel);
        const references = createReferenceRegistry();
        const checkParams = definitions.find((definition) => definition.name === name)!.checkParams!;

        return { telemetry, references, check: (params: Record<string, any>) => checkParams(params, { references }) };
    };

    const paramsFor = (tool: string, name: string, references: ReferenceRegistry): Record<string, any> => {
        switch (tool) {
            case 'create_folder':
                return { name, parentId: null };
            case 'rename_folder':
                return { folder: references.referenceFor('folder', 'TRAVEL'), name };
            case 'rename_label':
                return { label: references.referenceFor('label', 'BILLS'), name };
            default:
                return { name };
        }
    };

    const TOOLS = ['create_folder', 'create_label', 'rename_folder', 'rename_label'];

    it.each(TOOLS)('refuses a taken name for %s and reports it as a failed run', (tool) => {
        const { telemetry, references, check } = nameCheck(tool);

        expect(() => check(paramsFor(tool, 'receipts', references))).toThrow(ToolInputError);

        expect(telemetry.toolFailed).toHaveBeenCalledWith(tool, 'mutation');
    });

    it.each(TOOLS)('reports nothing for a free name for %s', (tool) => {
        const { telemetry, references, check } = nameCheck(tool);

        check(paramsFor(tool, 'Taxes', references));

        expect(telemetry.toolFailed).not.toHaveBeenCalled();
    });

    // The definition's own check runs first, so a default-folder parent is refused as such, not as a clash.
    it('still runs the definition check first for create_folder', () => {
        const { check } = nameCheck('create_folder');

        expect(() => check({ name: 'Receipts', parentId: DefaultFolderReference.INBOX })).toThrow(/default folder/);
    });
});

describe('the model the Mail config names', () => {
    it("asks for the user's model choice on each read, so a switch applies from the next message", () => {
        let choice = LumoModelChoice.LITE;
        const config = buildLumoMailConfig(buildMailToolDeps(), buildTelemetry(), false, () => choice);

        expect(config.modelTier?.()).toBe(LumoModelChoice.LITE);
        choice = LumoModelChoice.MAX;
        expect(config.modelTier?.()).toBe(LumoModelChoice.MAX);
    });
});

const promptDeps = buildMailToolDeps({ getESStatus: () => indexedESStatus() });

const buildPromptConfig = (standalonePrompt: boolean) => {
    const config = buildLumoMailConfig(promptDeps, buildTelemetry(), standalonePrompt, getMaxModel);
    const definition = (name: string) => config.definitions.find((candidate) => candidate.name === name)!;

    return { config, definition };
};

describe('the default folders in the Mail config', () => {
    it.each([false, true])('reserves all ten fixed references with the standalone prompt %s', (standalonePrompt) => {
        const { config } = buildPromptConfig(standalonePrompt);

        expect(config.fixedReferences?.map(({ reference }) => reference)).toEqual(
            Object.values(DefaultFolderReference)
        );
    });

    // A default folder now goes in the same parameter as the user's own, so no tool keeps a second one for it.
    it.each([false, true])(
        'leaves no location parameter on any tool with the standalone prompt %s',
        (standalonePrompt) => {
            const { config } = buildPromptConfig(standalonePrompt);

            config.definitions.forEach(({ paramsSchema }) => {
                expect(paramsSchema.properties ?? {}).not.toHaveProperty('location');
            });
        }
    );
});

describe('the category tabs in the Mail config', () => {
    // The tabs a user shows vary, so every tool that takes one points the model at the context line that lists them.
    it.each([false, true])(
        'points open_folder and move_emails at the Category tabs line with the standalone prompt %s',
        (standalonePrompt) => {
            const { definition } = buildPromptConfig(standalonePrompt);

            ['open_folder', 'move_emails'].forEach((name) => {
                expect(definition(name).toolDescription).toContain('Category tabs');
            });
        }
    );
});

/** Every module whose definition the standalone config changes: a guide swap or an enum overlay. */
const CHANGED_MODULES: MailToolModule[] = [
    searchModule,
    createFilterModule,
    updateFilterModule,
    moveEmailsModule,
    openFolderModule,
    setLocationReadModule,
    changeSettingsModule,
];

describe('the Mail config with the standalone prompt flag off', () => {
    const { config, definition } = buildPromptConfig(false);

    it("keeps today's composed prompt and names no client", () => {
        expect(config.productRules?.()).toBe(MAIL_RULES);
        expect(config).not.toHaveProperty('serverPrompt');
        expect(config).not.toHaveProperty('turnContext');
        expect(config).not.toHaveProperty('clientType');
    });

    it.each(CHANGED_MODULES.map((module) => [module.definition.name, module] as const))(
        'registers %s exactly as its module defines it',
        (name, { definition: moduleDefinition, createGuide }) => {
            expect(definition(name)).toEqual({
                ...moduleDefinition,
                ...(createGuide && { needsGuide: true, guide: expect.any(Function) }),
                // Wrapped for telemetry, so it is a new function.
                ...(moduleDefinition.checkParams && { checkParams: expect.any(Function) }),
            });
        }
    );

    it('describes every tool itself', () => {
        config.definitions.forEach(({ toolDescription }) => {
            expect(toolDescription).toEqual(expect.any(String));
        });
    });

    it("loads today's guides", () => {
        expect(resolveGuide(definition('search'))).toBe(buildMailSearchGuide(indexedESStatus()));
        expect(resolveGuide(definition('create_filter'))).toBe(PROTON_SIEVE_DIALECT_REFERENCE);
        expect(resolveGuide(definition('update_filter'))).toBe(PROTON_SIEVE_DIALECT_REFERENCE);
    });
});

describe('the Mail config with the standalone prompt flag on', () => {
    const { config, definition } = buildPromptConfig(true);

    it('leaves the prompt to the backend as the Lumo Mail client, with no composed rules', () => {
        expect(config.serverPrompt).toBe(true);
        expect(config.clientType).toBe(LumoClientType.LumoMail);
        expect(config).not.toHaveProperty('productRules');
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('opens every user turn with the mail context of the moment it is sent', () => {
        vi.useFakeTimers({ now: new Date(2026, 8, 30, 9, 5) });

        const references = createReferenceRegistry();

        expect(config.turnContext?.(references)).toBe(
            buildMailContext(promptDeps.store.getState(), references, new Date(2026, 8, 30, 9, 5), getTimezone(), [])
        );
    });

    it('tells every user turn which category tabs the mailbox shows right now', () => {
        let tabs: CategoryTab[] = [];
        const deps = buildMailToolDeps({ getActiveCategoryTabs: () => tabs });
        const { turnContext } = buildLumoMailConfig(deps, buildTelemetry(), true, getMaxModel);
        const references = createReferenceRegistry();

        expect(turnContext?.(references)).toContain('Category tabs: off');
        const ids: CategoryLabelID[] = [MAILBOX_LABEL_IDS.CATEGORY_DEFAULT, MAILBOX_LABEL_IDS.CATEGORY_SOCIAL];
        tabs = ids.map((id) => ({
            id,
            display: true,
            colorShade: CATEGORIES_COLOR_SHADES.IRIS,
        }));
        expect(turnContext?.(references)).toContain('Category tabs: primary, social');
    });

    it('describes every tool and every parameter with the standalone wording, and drops the examples', () => {
        config.definitions.forEach((tool: ToolDefinition) => {
            const { description, parameters } = STANDALONE_DESCRIPTIONS[tool.name];

            expect(tool.toolDescription).toBe(description);
            expect(tool).not.toHaveProperty('examples');
            Object.entries<JSONSchema>(tool.paramsSchema.properties).forEach(([key, property]) => {
                expect(property.description).toBe(parameters[key]);
                expect(property.description).toEqual(expect.any(String));
            });
        });
    });

    it('describes only the tools and parameters it advertises', () => {
        const advertised = Object.fromEntries(
            config.definitions.map(({ name, paramsSchema }) => {
                return [name, Object.keys(paramsSchema.properties).sort()];
            })
        );
        const described = Object.fromEntries(
            Object.entries(STANDALONE_DESCRIPTIONS).map(([name, { parameters }]) => {
                return [name, Object.keys(parameters).sort()];
            })
        );

        expect(described).toEqual(advertised);
    });

    it('keeps everything else each tool defines, guide marking included', () => {
        // load_guide and the telemetry-wrapped checkParams are rebuilt per config, so their callbacks never
        // compare equal across two builds.
        const rest = (definitions: ToolDefinition[]) =>
            definitions
                .filter(({ name }) => name !== LOAD_GUIDE_TOOL_NAME)
                .map(({ toolDescription, examples, guide, paramsSchema, checkParams, ...kept }) => kept);

        expect(rest(config.definitions)).toEqual(rest(buildPromptConfig(false).config.definitions));
    });

    it('loads the rewritten guides', () => {
        expect(resolveGuide(definition('search'))).toBe(buildStandaloneMailSearchGuide(indexedESStatus()));
        expect(resolveGuide(definition('create_filter'))).toBe(STANDALONE_PROTON_SIEVE_DIALECT_REFERENCE);
        expect(resolveGuide(definition('update_filter'))).toBe(STANDALONE_PROTON_SIEVE_DIALECT_REFERENCE);
    });

    it.each([
        ['open_folder', 'category', [...INBOX_CATEGORIES, null]],
        ['open_folder', 'filter', [...MAILBOX_FILTERS, null]],
        ['open_folder', 'sort', [...MAILBOX_SORTS, null]],
        ['set_location_read', 'category', [...INBOX_CATEGORIES, null]],
        ['search', 'category', [...INBOX_CATEGORIES, null]],
        ['search', 'filter', [...MAILBOX_FILTERS, null]],
        ['move_emails', 'category', [...INBOX_CATEGORIES, null]],
        ['change_settings', 'setting', Object.values(CosmeticSetting)],
    ])('closes %s.%s to the values its handler accepts', (name, property, values) => {
        const moduleProperty = CHANGED_MODULES.find((module) => module.definition.name === name)!.definition
            .paramsSchema.properties[property];

        expect(definition(name).paramsSchema.properties[property]).toEqual({
            ...moduleProperty,
            description: STANDALONE_DESCRIPTIONS[name].parameters[property],
            enum: values,
        });
        expect(moduleProperty).not.toHaveProperty('enum');
    });
});
