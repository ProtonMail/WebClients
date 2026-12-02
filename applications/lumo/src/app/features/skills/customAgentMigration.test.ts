import type { CustomAgent } from '../../redux/slices/lumoUserSettings';
import {
    customAgentEditsToSkillDraft,
    customAgentToSkillDraft,
    getAgentsToMigrate,
    getDuplicateMigratedSkills,
    getDeletedAgentIds,
    getSkillsToResync,
    removeDeletedAgents,
} from './customAgentMigration';
import type { SerializedSkill, Skill, SkillFileDraft } from './types';

const agent = (overrides: Partial<CustomAgent>): CustomAgent => ({
    id: 'agent-1',
    name: 'Writer',
    instructions: 'Write well',
    description: 'Helps write',
    source: 'personal',
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
});

describe('customAgentToSkillDraft', () => {
    it('maps a Custom Lumo to a skill draft', () => {
        expect(customAgentToSkillDraft(agent({ hidden: true, icon: 'pen' }))).toEqual({
            name: 'Writer',
            description: 'Helps write',
            instructions: 'Write well',
            icon: 'pen',
            enabled: false,
            source: 'custom-lumo',
            conversationStarters: undefined,
            legacyAgentId: 'agent-1',
            files: [],
        });
    });
});

describe('getAgentsToMigrate', () => {
    it('keeps personal agents that have not been migrated', () => {
        const agents = [agent({ id: 'a' }), agent({ id: 'b' }), agent({ id: 'shared', source: 'shared' })];
        expect(getAgentsToMigrate(agents, new Set(['b'])).map(({ id }) => id)).toEqual(['a']);
    });
});

describe('getDeletedAgentIds', () => {
    const live = (overrides: Partial<SerializedSkill>): SerializedSkill => ({
        id: 'skill-1',
        createdAt: '2026-11-01T10:00:00.000Z',
        updatedAt: '2026-11-01T10:00:00.000Z',
        wrappedSkillKey: 'key',
        encrypted: 'data',
        ...overrides,
    });

    it('keeps only agents whose skill deletion has nothing left to push', () => {
        const serialized: SerializedSkill[] = [
            live({ id: 'pushed', legacyAgentId: 'a' }),
            live({ id: 'pending', legacyAgentId: 'b', dirty: true }),
            { id: 'deleted', createdAt: '', updatedAt: '', legacyAgentId: 'c', deleted: true },
            { id: 'deleting', createdAt: '', updatedAt: '', legacyAgentId: 'd', deleted: true, dirty: true },
        ];
        expect([...getDeletedAgentIds(serialized)]).toEqual(['c']);
    });
});

describe('removeDeletedAgents', () => {
    it('drops personal agents whose skill deletion reached the server', () => {
        const agents = [agent({ id: 'a' }), agent({ id: 'b' }), agent({ id: 'shared', source: 'shared' })];
        expect(removeDeletedAgents(agents, new Set(['a', 'shared']))?.map(({ id }) => id)).toEqual(['b', 'shared']);
    });

    it('returns undefined when nothing is dropped', () => {
        expect(removeDeletedAgents([agent({ id: 'a' })], new Set(['b']))).toBeUndefined();
    });
});

const skill = (overrides: Partial<Skill>): Skill => ({
    id: 'skill-1',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    legacyAgentId: 'agent-1',
    skillKey: 'key',
    name: 'Writer',
    description: 'Helps write',
    instructions: 'Write well',
    enabled: true,
    source: 'custom-lumo',
    ...overrides,
});

describe('getSkillsToResync', () => {
    const skillSavedAt = Date.parse('2026-11-01T10:00:00.000Z');

    it('picks migrated skills whose Custom Lumo was edited later', () => {
        const agents = [agent({ id: 'agent-1', updatedAt: skillSavedAt + 1 })];
        expect(getSkillsToResync(agents, [skill({})]).map(({ skill }) => skill.id)).toEqual(['skill-1']);
    });

    it('keeps skills edited after their Custom Lumo', () => {
        const agents = [agent({ id: 'agent-1', updatedAt: skillSavedAt })];
        expect(getSkillsToResync(agents, [skill({})])).toEqual([]);
    });

    it('ignores skills without a Custom Lumo, and Custom Lumos that are not personal', () => {
        const agents = [agent({ id: 'agent-1', source: 'shared', updatedAt: skillSavedAt + 1 })];
        expect(getSkillsToResync(agents, [skill({}), skill({ id: 'skill-2', legacyAgentId: undefined })])).toEqual([]);
    });
});

describe('getDuplicateMigratedSkills', () => {
    it('keeps the most recently edited copy of each Custom Lumo, then the oldest', () => {
        const skills = [
            skill({ id: 'a', createdAt: '2026-11-01T10:00:00.000Z' }),
            skill({ id: 'b', updatedAt: '2026-11-03T10:00:00.000Z' }),
            skill({ id: 'c', createdAt: '2026-11-02T10:00:00.000Z' }),
            skill({ id: 'd', legacyAgentId: 'agent-2', createdAt: '2026-11-02T10:00:00.000Z' }),
            skill({ id: 'e', legacyAgentId: 'agent-2', createdAt: '2026-11-01T10:00:00.000Z' }),
        ];
        expect(
            getDuplicateMigratedSkills(skills)
                .map(({ id }) => id)
                .sort()
        ).toEqual(['a', 'c', 'd']);
    });

    it('ignores skills that are not from a Custom Lumo', () => {
        const skills = [
            skill({ id: 'a', source: 'proton' }),
            skill({ id: 'b', source: 'proton' }),
            skill({ id: 'c', legacyAgentId: undefined }),
            skill({ id: 'd', legacyAgentId: undefined }),
        ];
        expect(getDuplicateMigratedSkills(skills)).toEqual([]);
    });
});

describe('customAgentEditsToSkillDraft', () => {
    it('takes the persona from the Custom Lumo and keeps the skill files', () => {
        const files: SkillFileDraft[] = [
            { id: 'file-1', path: 'notes.md', mimeType: 'text/markdown', data: new Uint8Array() },
        ];
        const edited = agent({ name: 'Editor', instructions: 'Edit well', description: undefined, icon: 'pen' });
        expect(customAgentEditsToSkillDraft(skill({ metadata: { license: 'MIT' } }), edited, files)).toEqual({
            name: 'Editor',
            description: '',
            instructions: 'Edit well',
            icon: 'pen',
            source: 'custom-lumo',
            metadata: { license: 'MIT' },
            conversationStarters: undefined,
            files,
        });
    });
});
