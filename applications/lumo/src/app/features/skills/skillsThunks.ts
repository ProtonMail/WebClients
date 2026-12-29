import { createAsyncThunk } from '@reduxjs/toolkit';

import { generateSkillKeyBase64 } from '../../crypto';
import { selectMasterKeysBundle } from '../../redux/selectors';
import { updateLumoUserSettingsWithAutoSave } from '../../redux/slices/lumoUserSettingsActions';
import type { LumoState } from '../../redux/store';
import type { LumoThunkArguments } from '../../redux/thunk';
import type { MasterKeyContext } from '../../serialization';
import { buildMasterKeyContext } from '../../util/masterKeys';
import { type DesktopConnectorState, formatSkillConnectorMap, matchSkillConnectors } from './connectorMatching';
import {
    customAgentEditsToSkillDraft,
    customAgentToSkillDraft,
    getAgentsToMigrate,
    getDuplicateMigratedSkills,
    getDeletedAgentIds,
    getSkillsToResync,
    removeDeletedAgents,
} from './customAgentMigration';
import { BUNDLE_INDEX_VERSION, deriveBundleInfo, resolvePluginInfo } from './skillBundle';
import { countActiveSkills } from './skillEntitlements';
import { decodeText, encodeText, isSkillScriptFile, isTextSkillFile } from './skillFiles';
import type { SkillCommand } from './skillInvocation';
import {
    findCommandFile,
    findInvokedCommands,
    formatSkillInstructions,
    getCommandFilePaths,
    getCommandMarkdownPath,
    getLoadableCommands,
    getSkillCommands,
    limitSkillFileList,
    truncateSkillInstructions,
} from './skillInvocation';
import { buildSkillMarkdown, parseSkillMarkdown } from './skillMarkdown';
import { getSkillBundleRevision } from './skillRuntime';
import { getSkillSelectionId, isSkillCommandSelected } from './skillSelection';
import {
    deserializeSkill,
    deserializeSkillAsset,
    getSkillDek,
    serializeSkill,
    serializeSkillAsset,
} from './skillSerialization';
import { READ_SKILL_FILE_TOOL_NAME, type ReadFileResult } from './skillTool';
import type { SerializedSkillAsset, Skill, SkillDraft, SkillFileDraft, SkillId } from './types';

const MAX_SKILL_FILE_READ_CHARS = 20_000;

type ThunkConfig = { extra: LumoThunkArguments; state: LumoState };

const getMasterKeys = async (state: LumoState): Promise<MasterKeyContext> => {
    const bundle = selectMasterKeysBundle(state);
    if (!bundle) {
        throw new Error('Master key not available');
    }
    return buildMasterKeyContext(bundle);
};

const decryptSkillFiles = async (
    { dbApi }: LumoThunkArguments,
    skill: Skill,
    requireComplete = false
): Promise<SkillFileDraft[]> => {
    const dek = await getSkillDek(skill);
    const serialized = await dbApi.getSkillAssets(skill.id);
    const assets = await Promise.all(serialized.map((asset) => deserializeSkillAsset(asset, dek)));
    if (requireComplete && assets.some((asset, i) => asset === null && !serialized[i].deleted)) {
        throw new Error('Cannot execute an incomplete skill bundle');
    }
    return assets
        .filter((asset) => asset !== null)
        .map(({ id, createdAt, path, mimeType, data }) => ({ id, createdAt, path, mimeType, data }))
        .sort((a, b) => a.path.localeCompare(b.path));
};

/** Rebuilds the sub-skill, plugin and connector index from the files of a skill saved before it existed. */
const reindexSkill = async (extra: LumoThunkArguments, masterKeys: MasterKeyContext, skill: Skill): Promise<Skill> => {
    try {
        const files = await decryptSkillFiles(extra, skill);
        const bundle = deriveBundleInfo(files, skill.subSkills);
        const reindexed: Skill = {
            ...skill,
            ...bundle,
            plugin: resolvePluginInfo(skill.source, bundle.plugin, skill.plugin),
        };
        await extra.dbApi.putSkill(await serializeSkill(reindexed, masterKeys.primary));
        return reindexed;
    } catch {
        return skill;
    }
};

type LoadedSkills = { skills: Skill[]; migratedAgentIds: string[] };

const readSkills = async (extra: LumoThunkArguments, state: LumoState): Promise<LoadedSkills> => {
    const masterKeys = await getMasterKeys(state);
    const serialized = await extra.dbApi.getAllSkills();
    const decrypted = (await Promise.all(serialized.map((s) => deserializeSkill(s, masterKeys)))).filter(
        (skill): skill is Skill => skill !== null
    );
    const skills = await Promise.all(
        decrypted.map((skill) =>
            skill.bundleIndexVersion === BUNDLE_INDEX_VERSION ? skill : reindexSkill(extra, masterKeys, skill)
        )
    );
    const storedAgentIds = new Map(serialized.map(({ id, legacyAgentId }) => [id, legacyAgentId]));
    for (const { id, legacyAgentId } of skills) {
        if (legacyAgentId && !storedAgentIds.get(id)) {
            await extra.dbApi.setSkillLegacyAgentId(id, legacyAgentId);
        }
    }
    const migratedAgentIds = new Set(
        [...serialized, ...skills].flatMap(({ legacyAgentId }) => (legacyAgentId ? [legacyAgentId] : []))
    );
    return { skills, migratedAgentIds: [...migratedAgentIds] };
};

export const loadSkills = createAsyncThunk<LoadedSkills, void, ThunkConfig>(
    'skills/load',
    async (_, { extra, getState }) => readSkills(extra, getState())
);

/** Re-reads skills after a sync changed them, without going back to the loading state. */
export const refreshSkills = createAsyncThunk<LoadedSkills, void, ThunkConfig>(
    'skills/refresh',
    async (_, { extra, getState }) => readSkills(extra, getState()),
    { condition: (_, { getState }) => getState().skills.status === 'ready' }
);

const writeSkill = async (
    { dbApi }: LumoThunkArguments,
    masterKeys: MasterKeyContext,
    skill: Skill,
    files: SkillFileDraft[]
) => {
    const dek = await getSkillDek(skill);
    const assets: SerializedSkillAsset[] = await Promise.all(
        files.map((file) =>
            serializeSkillAsset(
                {
                    id: file.id ?? crypto.randomUUID(),
                    skillId: skill.id,
                    createdAt: file.createdAt ?? skill.updatedAt,
                    updatedAt: skill.updatedAt,
                    path: file.path,
                    mimeType: file.mimeType,
                    data: file.data,
                },
                dek
            )
        )
    );
    await dbApi.putSkillWithAssets(await serializeSkill(skill, masterKeys.primary), assets);
};

const sameBytes = (a: Uint8Array<ArrayBuffer>, b: Uint8Array<ArrayBuffer>) =>
    a.length === b.length && a.every((byte, i) => byte === b[i]);

/**
 * Stored files are immutable once synced, so a file whose path or content changed gets a new id;
 * the old one is then deleted like any file removed from the bundle.
 */
const assignChangedFileIds = async (
    extra: LumoThunkArguments,
    existing: Skill | undefined,
    files: SkillFileDraft[]
): Promise<SkillFileDraft[]> => {
    if (!existing || !files.some((file) => file.id)) {
        return files;
    }
    const stored = new Map((await decryptSkillFiles(extra, existing)).map((file) => [file.id, file]));
    return files.map((file) => {
        const previous = file.id ? stored.get(file.id) : undefined;
        const unchanged =
            previous &&
            previous.path === file.path &&
            previous.mimeType === file.mimeType &&
            sameBytes(previous.data, file.data);
        return unchanged || !file.id ? file : { ...file, id: undefined, createdAt: undefined };
    });
};

/** Creates a skill when `id` is omitted, otherwise replaces its content and files. */
export const saveSkill = createAsyncThunk<Skill, { id?: SkillId; draft: SkillDraft }, ThunkConfig>(
    'skills/save',
    async ({ id, draft }, { extra, getState }) => {
        const state = getState();
        const masterKeys = await getMasterKeys(state);
        const existing = id ? state.skills.skills[id] : undefined;
        if (id && !existing) {
            throw new Error(`Skill ${id} not found`);
        }
        const now = new Date().toISOString();
        const { legacyAgentId, enabled, ...rest } = draft;
        const { files: draftFiles, ...priv } = rest;
        const files = await assignChangedFileIds(extra, existing, draftFiles);
        const bundle = deriveBundleInfo(files, existing?.subSkills);
        const skill: Skill = {
            id: existing?.id ?? crypto.randomUUID(),
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            legacyAgentId: existing?.legacyAgentId ?? legacyAgentId,
            skillKey: existing?.skillKey ?? generateSkillKeyBase64(),
            ...priv,
            ...bundle,
            plugin: resolvePluginInfo(priv.source, bundle.plugin, priv.plugin ?? existing?.plugin),
            enabled: enabled ?? existing?.enabled ?? true,
        };
        await writeSkill(extra, masterKeys, skill, files);
        return skill;
    }
);

export const setSkillEnabled = createAsyncThunk<Skill, { id: SkillId; enabled: boolean }, ThunkConfig>(
    'skills/setEnabled',
    async ({ id, enabled }, { extra, getState }) => {
        const state = getState();
        const existing = state.skills.skills[id];
        if (!existing) {
            throw new Error(`Skill ${id} not found`);
        }
        const masterKeys = await getMasterKeys(state);
        const skill: Skill = { ...existing, enabled, updatedAt: new Date().toISOString() };
        await extra.dbApi.putSkill(await serializeSkill(skill, masterKeys.primary));
        return skill;
    }
);

export const setSubSkillEnabled = createAsyncThunk<Skill, { id: SkillId; path: string; enabled: boolean }, ThunkConfig>(
    'skills/setSubSkillEnabled',
    async ({ id, path, enabled }, { extra, getState }) => {
        const state = getState();
        const existing = state.skills.skills[id];
        if (!existing) {
            throw new Error(`Skill ${id} not found`);
        }
        const masterKeys = await getMasterKeys(state);
        const skill: Skill = {
            ...existing,
            subSkills: existing.subSkills?.map((subSkill) =>
                subSkill.path === path ? { ...subSkill, enabled } : subSkill
            ),
            updatedAt: new Date().toISOString(),
        };
        await extra.dbApi.putSkill(await serializeSkill(skill, masterKeys.primary));
        return skill;
    }
);

export const deleteSkill = createAsyncThunk<SkillId, SkillId, ThunkConfig>(
    'skills/delete',
    async (id, { extra, getState }) => {
        await extra.dbApi.softDeleteSkill(id, getState().skills.skills[id]?.legacyAgentId);
        return id;
    }
);

/**
 * Decrypts the files attached to a skill. A plain thunk rather than `createAsyncThunk` so the file
 * bytes never travel through a dispatched action, where they'd be non-serializable and could be large.
 */
export const loadSkillFiles =
    (id: SkillId) =>
    async (_dispatch: unknown, getState: () => LumoState, extra: LumoThunkArguments): Promise<SkillFileDraft[]> => {
        const skill = getState().skills.skills[id];
        if (!skill) {
            throw new Error(`Skill ${id} not found`);
        }
        return decryptSkillFiles(extra, skill);
    };

/** Every sub-skill folder of a bundle, enabled or not, so file access can be scoped per sub-skill. */
const getSubSkillPaths = (skill: Skill | undefined) => skill?.subSkills?.map(({ path }) => path) ?? [];

type CommandContent = { instructions: string; files: string[] };

/** A command's SKILL.md body and the files next to it. Never rejects, so a skill problem can't block sending. */
const loadCommandContent = async (
    skills: Record<SkillId, Skill>,
    command: SkillCommand,
    loadFiles: (id: SkillId) => Promise<SkillFileDraft[]>,
    withFiles: boolean
): Promise<CommandContent> => {
    if (!command.subSkillPath && !withFiles) {
        return { instructions: skills[command.skillId]?.instructions ?? '', files: [] };
    }
    const files = await loadFiles(command.skillId).catch((): SkillFileDraft[] => []);
    const paths = withFiles ? getCommandFilePaths(command, files, getSubSkillPaths(skills[command.skillId])) : [];
    if (!command.subSkillPath) {
        return { instructions: skills[command.skillId]?.instructions ?? '', files: paths };
    }
    const markdownPath = getCommandMarkdownPath(command);
    const markdown = files.find((file) => file.path === markdownPath);
    return { instructions: markdown ? parseSkillMarkdown(decodeText(markdown.data)).body : '', files: paths };
};

const findCommand = (skills: Record<SkillId, Skill>, handle: string, lookupPool?: string[]) => {
    const command = getSkillCommands(Object.values(skills)).find((candidate) => candidate.handle === handle);
    return command && (!lookupPool || lookupPool.includes(getSkillSelectionId(command))) ? command : undefined;
};

/** Appends which connected tools stand for the skill's `~~placeholders`, when on desktop. */
const withConnectorMap = (
    instructions: string,
    skill: Skill | undefined,
    desktopConnectors: DesktopConnectorState | undefined
) => {
    if (!instructions.trim() || !skill?.connectorCategories?.length || !desktopConnectors) {
        return instructions;
    }
    const map = formatSkillConnectorMap(matchSkillConnectors(skill, desktopConnectors));
    return map ? `${instructions}\n\n${map}` : instructions;
};

export type SkillContext = {
    /** Instructions of skills invoked by reference or `/handle`, ready for the system prompt. */
    instructions?: string;
    /** Enabled skills the model may load itself with the skill tool. */
    loadable: SkillCommand[];
    /** Handles of skills the user invoked and the model may reload. */
    invoked: string[];
    /** Handles of invoked skills that have files the model may read. */
    readable: string[];
};

/**
 * Skills invoked with `/handle` in `texts` and the ones the model may load. `listFiles` adds each
 * invoked skill's files to its instructions; leave it off when the file tool won't be offered.
 * `desktopConnectors` adds the connected tools for each skill's `~~placeholders`.
 * `lookupPool` limits available references, matching the instruction/file loaders; omitted means all enabled skills.
 * `invokedSkillRefs` applies those skills automatically, in addition to slash commands in `texts`.
 */
export const resolveSkillContext = createAsyncThunk<
    SkillContext,
    {
        texts: string[];
        listFiles: boolean;
        desktopConnectors?: DesktopConnectorState;
        lookupPool?: string[];
        invokedSkillRefs?: string[];
    },
    ThunkConfig
>(
    'skills/resolveContext',
    async ({ texts, listFiles, desktopConnectors, lookupPool, invokedSkillRefs = [] }, { dispatch, getState }) => {
        const { status, skills } = getState().skills;
        if (status !== 'ready') {
            return { loadable: [], invoked: [], readable: [] };
        }
        const commands = getSkillCommands(Object.values(skills)).filter(
            (command) => !lookupPool || lookupPool.includes(getSkillSelectionId(command))
        );
        const invokedRefs = new Set([
            ...invokedSkillRefs,
            ...findInvokedCommands(commands, texts).map(getSkillSelectionId),
        ]);
        const invoked = commands.filter((command) => isSkillCommandSelected(command, invokedRefs));
        const loadFiles = (id: SkillId) => dispatch(loadSkillFiles(id));
        const resolved = await Promise.all(
            invoked.map(async (command) => {
                const content = await loadCommandContent(skills, command, loadFiles, listFiles);
                return {
                    handle: command.handle,
                    instructions: withConnectorMap(content.instructions, skills[command.skillId], desktopConnectors),
                    files: content.files,
                };
            })
        );
        return {
            instructions: formatSkillInstructions(resolved, listFiles ? READ_SKILL_FILE_TOOL_NAME : undefined),
            loadable: getLoadableCommands(commands, invoked),
            invoked: resolved.map(({ handle }) => handle),
            readable: resolved.filter(({ files }) => files.length).map(({ handle }) => handle),
        };
    }
);

/**
 * Instructions and file list of one enabled skill by handle; empty when there is no such skill.
 * `lookupPool` restricts lookup to these skill or sub-skill references; an empty pool allows none, omission allows all enabled skills.
 */
export const loadSkillInstructions = createAsyncThunk<
    CommandContent,
    { handle: string; desktopConnectors?: DesktopConnectorState; lookupPool?: string[] },
    ThunkConfig
>('skills/loadInstructions', async ({ handle, desktopConnectors, lookupPool }, { dispatch, getState }) => {
    const { skills } = getState().skills;
    const command = findCommand(skills, handle, lookupPool);
    if (!command) {
        return { instructions: '', files: [] };
    }
    const { instructions, files } = await loadCommandContent(
        skills,
        command,
        (id) => dispatch(loadSkillFiles(id)),
        true
    );
    return {
        instructions: withConnectorMap(
            truncateSkillInstructions(instructions),
            skills[command.skillId],
            desktopConnectors
        ),
        files: limitSkillFileList(files),
    };
});

/**
 * Reads a text file of an enabled skill for the model. `path` resolves like a link in the skill's
 * SKILL.md (relative to its folder, `/` for the bundle root), falling back to the bundle root.
 * `lookupPool` restricts lookup to these skill or sub-skill references; an empty pool allows none, omission allows all enabled skills.
 */
export const readSkillFile = createAsyncThunk<
    ReadFileResult,
    { handle: string; path: string; lookupPool?: string[] },
    ThunkConfig
>('skills/readFile', async ({ handle, path, lookupPool }, { dispatch, getState }) => {
    const { skills } = getState().skills;
    const command = findCommand(skills, handle, lookupPool);
    if (!command) {
        return { ok: false, error: 'unknown-skill' };
    }
    const files = await dispatch(loadSkillFiles(command.skillId)).catch((): SkillFileDraft[] => []);
    const file = findCommandFile(command, files, path, getSubSkillPaths(skills[command.skillId]));
    if (!file) {
        return { ok: false, error: 'not-found' };
    }
    if (!isTextSkillFile(file.mimeType)) {
        return { ok: false, error: 'binary' };
    }
    const text = decodeText(file.data);
    return {
        ok: true,
        path: file.path,
        content: text.slice(0, MAX_SKILL_FILE_READ_CHARS),
        truncated: text.length > MAX_SKILL_FILE_READ_CHARS,
        isScript: isSkillScriptFile(file.path),
    };
});

/**
 * Drops Custom Lumos from the settings once the deletion of their skill reached the server. The server
 * does not list deleted skills, so a Custom Lumo left behind would be migrated again by any fresh session.
 * Needs settings already loaded: removals merged onto a copy never loaded on this device are ignored.
 */
export const removeDeletedCustomAgents = createAsyncThunk<void, void, ThunkConfig>(
    'skills/removeDeletedCustomAgents',
    async (_, { dispatch, extra, getState }) => {
        const { initialization, lumoUserSettings } = getState();
        if (!initialization.lumoUserSettingsBootstrapped || !lumoUserSettings.customAgents?.length) {
            return;
        }
        const deletedAgentIds = getDeletedAgentIds(await extra.dbApi.getAllSkills());
        const remaining = removeDeletedAgents(getState().lumoUserSettings.customAgents ?? [], deletedAgentIds);
        if (remaining) {
            dispatch(updateLumoUserSettingsWithAutoSave({ customAgents: remaining }));
        }
    }
);

/**
 * Turns each Custom Lumo without a skill into one, and carries over Custom Lumo edits made after
 * their skill was saved. Waits for a first sync so skills migrated on other devices are known, and
 * removes copies left by devices that migrated before syncing. Custom Lumos whose skill deletion
 * already reached the server are dropped from the settings. Safe to call repeatedly.
 * New skills beyond `maxActiveSkills` active skills are imported turned off.
 */
export const migrateCustomAgentsToSkills = createAsyncThunk<number, { maxActiveSkills: number }, ThunkConfig>(
    'skills/migrateCustomAgents',
    async ({ maxActiveSkills }, { dispatch, extra, getState }) => {
        // The sync may have pulled skills after they were loaded, so read them again.
        await dispatch(refreshSkills());
        const duplicates = getDuplicateMigratedSkills(Object.values(getState().skills.skills));
        for (const { id } of duplicates) {
            await dispatch(deleteSkill(id)).unwrap();
        }
        const state = getState();
        const customAgents = state.lumoUserSettings.customAgents ?? [];
        const agents = getAgentsToMigrate(customAgents, new Set(state.skills.migratedAgentIds));
        let activeCount = countActiveSkills(Object.values(state.skills.skills));
        for (const agent of agents) {
            const draft = customAgentToSkillDraft(agent);
            const enabled = draft.enabled !== false && activeCount < maxActiveSkills;
            if (enabled) activeCount += 1;
            await dispatch(saveSkill({ draft: { ...draft, enabled } })).unwrap();
        }
        const resyncs = getSkillsToResync(customAgents, Object.values(state.skills.skills));
        for (const { skill, agent } of resyncs) {
            const files = await decryptSkillFiles(extra, skill);
            await dispatch(
                saveSkill({ id: skill.id, draft: customAgentEditsToSkillDraft(skill, agent, files) })
            ).unwrap();
        }
        await dispatch(removeDeletedCustomAgents());
        return duplicates.length + agents.length + resyncs.length;
    },
    {
        condition: (_, { getState }) => {
            const { status, migrating, synced } = getState().skills;
            return status === 'ready' && synced && !migrating;
        },
    }
);

/** The domain validates the selected script; the injected host owns synchronization and execution. */
export const executeSkillScript =
    ({ handle, path, args, lookupPool }: { handle: string; path: string; args: string[]; lookupPool?: string[] }) =>
    async (_dispatch: unknown, getState: () => LumoState, extra: LumoThunkArguments): Promise<unknown> => {
        const host = extra.skillRuntime;
        if (!host) throw new Error('Script execution is unavailable in this environment');
        const skills = getState().skills.skills;
        const command = findCommand(skills, handle, lookupPool);
        if (!command) throw new Error('Unknown or disabled skill');
        const skill = skills[command.skillId];
        const files = await decryptSkillFiles(extra, skill, true);
        const script = findCommandFile(command, files, path, getSubSkillPaths(skill));
        if (!script || !isSkillScriptFile(script.path)) throw new Error('Choose a script from this skill’s file list');
        const bundleFiles = [
            { path: 'SKILL.md', data: encodeText(buildSkillMarkdown(skill)) },
            ...files.filter(({ path }) => path !== 'SKILL.md').map(({ path, data }) => ({ path, data })),
        ];
        const revision = await getSkillBundleRevision(bundleFiles);
        await host.syncBundle({ skillId: skill.id, revision, files: bundleFiles });
        // A skill may be removed or disabled while synchronization is in flight.
        if (getState().skills.skills[skill.id] !== skill) throw new Error('Skill changed; retry execution');
        return host.executeScript({
            skillId: skill.id,
            revision,
            skillPath: command.subSkillPath ?? '',
            scriptPath: script.path,
            args,
        });
    };
