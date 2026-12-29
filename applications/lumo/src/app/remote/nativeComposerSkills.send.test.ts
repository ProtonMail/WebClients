import { configureStore } from '@reduxjs/toolkit';

import { resolveClientToolDefinitions, resolveClientToolExecutor } from '../components/Conversation/compactionFlow';
import { generateSkillKeyBase64 } from '../crypto';
import { getSkillLookupPool } from '../features/skills/skillSelection';
import { getSkillDek, serializeSkillAsset } from '../features/skills/skillSerialization';
import { loadSkills, resolveSkillContext, setSkillEnabled } from '../features/skills/skillsThunks';
import type { Skill } from '../features/skills/types';
import skills from '../redux/slices/skills';
import type { LumoDispatch } from '../redux/store';
import { extraThunkArguments } from '../redux/thunk';
import { createNativeSkillsController } from './nativeComposerSkills';

it('resolves native-invoked plugin instructions and files through the existing web send resolver', async () => {
    const plugin: Skill = {
        id: 'plugin',
        name: 'Plugin',
        description: '',
        instructions: '',
        plugin: {},
        enabled: true,
        source: 'uploaded',
        createdAt: '',
        updatedAt: '',
        skillKey: await generateSkillKeyBase64(),
        subSkills: [{ name: 'chart', path: 'skills/chart', description: '', enabled: true }],
    };
    const dek = await getSkillDek(plugin);
    const assets = await Promise.all(
        [
            ['skills/chart/SKILL.md', '---\nname: chart\ndescription: Charts\n---\nMake a chart using reference.txt'],
            ['skills/chart/reference.txt', 'Use these chart conventions'],
        ].map(async ([path, content], i) =>
            serializeSkillAsset(
                {
                    id: `asset-${i}`,
                    skillId: plugin.id,
                    createdAt: '',
                    updatedAt: '',
                    path,
                    mimeType: 'text/plain',
                    data: new TextEncoder().encode(content),
                },
                dek
            )
        )
    );
    const dbApi = { getSkillAssets: vi.fn(async () => assets) };
    const store = configureStore({
        reducer: { skills },
        middleware: (getDefault) => getDefault({ thunk: { extraArgument: { dbApi } } }),
    });
    store.dispatch(loadSkills.fulfilled({ skills: [plugin], migratedAgentIds: [] }, 'load'));
    const controller = createNativeSkillsController({
        owner: 'account',
        getSource: () => ({
            owner: 'account',
            status: store.getState().skills.status,
            skills: Object.values(store.getState().skills.skills),
        }),
        setDraft: vi.fn(),
        publish: vi.fn(),
    });
    const { text } = controller.invoke({
        revision: controller.refresh().revision,
        id: 'plugin/skills/chart',
        text: 'Please visualize this',
    });
    const dispatch = store.dispatch as LumoDispatch;
    const context = await dispatch(resolveSkillContext({ texts: [text], listFiles: true })).unwrap();
    expect(context.instructions).toContain('Make a chart using reference.txt');
    expect(context.instructions).toContain('[Skill /chart');
    expect(context.readable).toEqual(['chart']);
    expect(context.instructions).toContain('reference.txt');
    expect(dbApi.getSkillAssets).toHaveBeenCalledWith('plugin');
    store.dispatch(
        setSkillEnabled.fulfilled({ ...plugin, enabled: false }, 'disable', { id: plugin.id, enabled: false })
    );
    const disabled = await dispatch(resolveSkillContext({ texts: [text], listFiles: true })).unwrap();
    expect(disabled.instructions).toBeUndefined();
    expect(disabled.readable).toEqual([]);
});

it('reloads the only native-invoked skill when it has instructions and no files', async () => {
    const ghost: Skill = {
        id: 'ghost',
        name: 'Ghost',
        description: '',
        instructions: 'Write as a ghost narrating a mystery.',
        enabled: true,
        source: 'created',
        createdAt: '',
        updatedAt: '',
        skillKey: await generateSkillKeyBase64(),
    };
    const dbApi = { getSkillAssets: vi.fn(async () => []) };
    const store = configureStore({
        reducer: { skills },
        middleware: (getDefault) => getDefault({ thunk: { extraArgument: { dbApi } } }),
    });
    store.dispatch(loadSkills.fulfilled({ skills: [ghost], migratedAgentIds: [] }, 'load'));
    const getSkills = () => Object.values(store.getState().skills.skills);
    const controller = createNativeSkillsController({
        owner: 'account',
        getSource: () => ({
            owner: 'account',
            status: store.getState().skills.status,
            skills: getSkills(),
        }),
        setDraft: vi.fn(),
        publish: vi.fn(),
    });
    const { text } = controller.invoke({
        revision: controller.refresh().revision,
        id: ghost.id,
        text: 'Tell me a story',
    });
    const dispatch = store.dispatch as LumoDispatch;
    const lookupPool = () => getSkillLookupPool(getSkills());
    const { instructions, invoked, loadable, readable } = await dispatch(
        resolveSkillContext({ texts: [text], listFiles: true, lookupPool: lookupPool() })
    ).unwrap();
    expect(instructions).toContain(ghost.instructions);
    expect(invoked).toEqual(['ghost']);
    expect(loadable).toEqual([]);
    expect(readable).toEqual([]);

    const previousRuntime = extraThunkArguments.skillRuntime;
    onTestFinished(() => {
        extraThunkArguments.skillRuntime = previousRuntime;
    });
    extraThunkArguments.skillRuntime = {
        protocolVersion: 1,
        syncBundle: vi.fn(),
        executeScript: vi.fn(),
        retain: vi.fn(),
    };
    const { executor } = resolveClientToolExecutor(
        { skillTools: { invoked, loadable: loadable.map(({ handle }) => handle), readable } },
        dispatch,
        lookupPool
    );
    const tools = await resolveClientToolDefinitions(executor);
    expect(tools.map((tool) => tool.function.name)).toEqual(['use_skill']);
    assert(executor);
    expect(executor.canExecute('use_skill')).toBe(true);
    const [result] = await executor.execute([
        { id: 'reload-ghost', name: 'use_skill', arguments: JSON.stringify({ name: '/Ghost' }) },
    ]);
    expect(result.is_error).toBeFalsy();
    const payload = JSON.parse(result.content);
    expect(payload).toMatchObject({ ok: true, skill: 'ghost', instructions: ghost.instructions });
    expect(payload).not.toHaveProperty('files');
});
