import { ToolInputError } from '@proton/llm/lib/lumoAgent/contracts/errors';
import type { ActionRequest, ReferenceLabels } from '@proton/llm/lib/lumoAgent/contracts/types';
import { createReferenceRegistry } from '@proton/llm/lib/lumoAgent/engine/referenceRegistry';
import sentenceText from '@proton/llm/lib/lumoAgent/ui/sentenceText';
import { buildFolder } from '@proton/mail/testing/buildFolder';
import { LABEL_TYPE } from '@proton/shared/lib/constants';
import type { Label } from '@proton/shared/lib/interfaces/Label';

import type { MailToolDeps } from '../../toolModule';
import { createRenameLabelHandler, renameLabelDefinition, renameLabelModule } from './renameLabel';

const label = (overrides: Partial<Label> = {}): Label => ({
    ID: 'LABEL_ID_1',
    Name: 'Work',
    Color: '#cf3a6e',
    Path: 'Work',
    Type: LABEL_TYPE.MESSAGE_LABEL,
    Order: 1,
    LastUnseenMessageEventID: null,
    ...overrides,
});

const setUp = (labels: Label[]) => {
    const references = createReferenceRegistry();
    const labelReference = references.referenceFor('label', 'LABEL_ID_1', { title: 'Work' });
    const updateLabel = vi.fn().mockResolvedValue(undefined);
    const deps = { getLabels: () => labels, updateLabel } as unknown as MailToolDeps;

    return { references, labelReference, updateLabel, deps };
};

describe('renameLabelDefinition', () => {
    it('exempts the new name from the reference guard, leaving the label itself guarded', () => {
        const guarded = Object.keys(renameLabelDefinition.paramsSchema.properties).filter(
            (param) => !renameLabelDefinition.freeTextParams?.includes(param)
        );

        expect(guarded).toEqual(['label']);
    });
});

describe('renameLabelCardRenderer', () => {
    const sentence = (action: ActionRequest, labels: ReferenceLabels) =>
        sentenceText(renameLabelModule.cardRenderer!.sentence(action, labels));

    it('names the label, or says "this label" when no name was recorded', () => {
        const action = { type: 'rename_label', label: 'label-m3n4p5', name: '' } as ActionRequest;

        expect(sentence(action, { 'label-m3n4p5': { title: 'Work' } })).toContain('Work');
        expect(sentence(action, {})).toBe('Rename this label');
        expect(sentence({ type: 'rename_label' } as ActionRequest, {})).toBe('Rename this label');
    });
});

describe('createRenameLabelHandler', () => {
    it('renames a label, preserving every field it does not change', async () => {
        const existing = label();
        const { references, labelReference, updateLabel, deps } = setUp([existing]);

        await createRenameLabelHandler(deps)({ label: labelReference, name: 'Projects' }, { references });

        expect(updateLabel).toHaveBeenCalledWith({ labelID: 'LABEL_ID_1', label: { ...existing, Name: 'Projects' } });
    });

    it('trims a name the user padded on the card', async () => {
        const { references, labelReference, updateLabel, deps } = setUp([label()]);

        await createRenameLabelHandler(deps)({ label: labelReference, name: '  Projects  ' }, { references });

        expect(updateLabel).toHaveBeenCalledWith(
            expect.objectContaining({ label: expect.objectContaining({ Name: 'Projects' }) })
        );
    });

    // Later cards read the label's name from the registry, so it must carry the new one.
    it('records the trimmed new name for later cards', async () => {
        const { references, labelReference, deps } = setUp([label()]);

        await createRenameLabelHandler(deps)({ label: labelReference, name: '  Projects  ' }, { references });

        expect(references.labelFor(labelReference)?.title).toBe('Projects');
    });

    it('keeps the recorded name when the rename fails', async () => {
        const { references, labelReference, updateLabel, deps } = setUp([label()]);
        updateLabel.mockRejectedValue(new Error('network'));

        await expect(
            createRenameLabelHandler(deps)({ label: labelReference, name: 'Projects' }, { references })
        ).rejects.toThrow('network');
        expect(references.labelFor(labelReference)?.title).toBe('Work');
    });

    it('reports a label that no longer exists, rather than renaming nothing', async () => {
        const { references, labelReference, updateLabel, deps } = setUp([]);

        await expect(
            createRenameLabelHandler(deps)({ label: labelReference, name: 'Projects' }, { references })
        ).rejects.toThrow(/no longer exists/);
        expect(updateLabel).not.toHaveBeenCalled();
    });

    it('refuses when the label already has the requested name', async () => {
        const { references, labelReference, updateLabel, deps } = setUp([label()]);

        await expect(
            createRenameLabelHandler(deps)({ label: labelReference, name: 'Work' }, { references })
        ).rejects.toThrow(/already called/);
        expect(updateLabel).not.toHaveBeenCalled();
    });

    it('refuses when the names match after trimming', async () => {
        const { references, labelReference, updateLabel, deps } = setUp([label()]);

        await expect(
            createRenameLabelHandler(deps)({ label: labelReference, name: '  Work  ' }, { references })
        ).rejects.toThrow(/already called/);
        expect(updateLabel).not.toHaveBeenCalled();
    });
});

/** Work and Bills as labels, Travel as a top-level folder and Hotels inside it. */
const setUpNames = () => {
    const labels = [label(), label({ ID: 'BILLS', Name: 'Bills ', Path: 'Bills' })];
    const folders = [
        buildFolder({ ID: 'TRAVEL', Name: 'Travel', Path: 'Travel' }),
        buildFolder({ ID: 'HOTELS', Name: 'Hotels', Path: 'Travel/Hotels', ParentID: 'TRAVEL' }),
    ];
    const references = createReferenceRegistry();
    const labelReference = references.referenceFor('label', 'LABEL_ID_1', { title: 'Work' });
    const updateLabel = vi.fn();
    const deps = { getLabels: () => labels, getFolders: () => folders, updateLabel } as unknown as MailToolDeps;
    const check = (name: string) =>
        renameLabelModule.createCheckParams!(deps)({ label: labelReference, name }, { references });

    return { references, labelReference, updateLabel, deps, check };
};

describe('the name clash check on rename_label', () => {
    it('refuses a name another label holds, ignoring case and spaces, and names that label', () => {
        const { references, check } = setUpNames();

        expect(() => check('bills')).toThrow(ToolInputError);
        expect(() => check('bills')).toThrow(
            `A label called "Bills" already exists: ${references.referenceFor('label', 'BILLS')}.`
        );
    });

    it('refuses a name a top-level folder holds, but not one only a sub-folder holds', () => {
        const { references, check } = setUpNames();

        expect(() => check('Travel')).toThrow(
            `A folder called "Travel" already exists: ${references.referenceFor('folder', 'TRAVEL')}`
        );
        expect(() => check('Travel')).toThrow(/cannot share a name/);
        expect(() => check('Hotels')).not.toThrow();
    });

    // The handler's own "already called" refusal covers this, with a message about renaming, not a clash.
    it('leaves a rename to its own name to the handler', () => {
        const { check } = setUpNames();

        expect(() => check('WORK')).not.toThrow();
    });

    // The handler's "no longer exists" refusal is the real reason, so a clash must not hide it.
    it('leaves a label that is gone, or a folder passed as the label, to the handler', () => {
        const { references, deps } = setUpNames();
        const gone = references.referenceFor('label', 'GONE', { title: 'Old' });
        const travel = references.referenceFor('folder', 'TRAVEL', { title: 'Travel' });
        const checkLabel = (label: string) =>
            renameLabelModule.createCheckParams!(deps)({ label, name: 'Bills' }, { references });

        expect(() => checkLabel(gone)).not.toThrow();
        expect(() => checkLabel(travel)).not.toThrow();
    });
});

describe('a label rename the server refuses', () => {
    it('passes the server message through when the store holds no clash', async () => {
        const { references, labelReference, updateLabel, deps } = setUpNames();
        updateLabel.mockRejectedValue({
            status: 409,
            data: { Code: 2500, Error: 'Label or folder with this name already exists' },
        });

        const rename = createRenameLabelHandler(deps)({ label: labelReference, name: 'Projects' }, { references });

        await expect(rename).rejects.toThrow(ToolInputError);
        await expect(rename).rejects.toThrow('Label or folder with this name already exists');
    });

    it('names the existing label when the store holds the clash the server reported', async () => {
        const { references, labelReference, updateLabel, deps } = setUpNames();
        updateLabel.mockRejectedValue({
            status: 409,
            data: { Code: 2500, Error: 'Label or folder with this name already exists' },
        });

        const rename = createRenameLabelHandler(deps)({ label: labelReference, name: 'Bills' }, { references });

        await expect(rename).rejects.toThrow(`already exists: ${references.referenceFor('label', 'BILLS')}`);
    });
});
