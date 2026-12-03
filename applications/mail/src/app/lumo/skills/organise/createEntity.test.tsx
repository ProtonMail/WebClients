import { fireEvent, screen } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import { ToolInputError } from '@proton/llm/lib/lumoAgent/contracts/errors';
import type { ActionRequest, ReferenceRegistry } from '@proton/llm/lib/lumoAgent/contracts/types';
import { createReferenceRegistry } from '@proton/llm/lib/lumoAgent/engine/referenceRegistry';
import type { CardRenderer } from '@proton/llm/lib/lumoAgent/ui/types';
import { buildFolder } from '@proton/mail/testing/buildFolder';
import { buildLabel } from '@proton/mail/testing/buildLabel';
import { LABEL_TYPE } from '@proton/shared/lib/constants';
import type { Folder } from '@proton/shared/lib/interfaces/Folder';
import type { Label } from '@proton/shared/lib/interfaces/Label';

import { mailTestRender } from '../../../helpers/tests/render';
import { DefaultFolderReference } from '../../helpers/defaultFolders';
import type { MailToolDeps } from '../../toolModule';
import type { CreateEntityParams, CreatedEntityResult } from './createEntity';
import {
    createFolderCardRenderer,
    createFolderDefinition,
    createFolderModule,
    createLabelDefinition,
    createLabelModule,
} from './createEntity';

/** Travel > Europe > France: Europe is a legal parent, France already sits at the nesting limit. */
const NESTED_FOLDERS = [
    buildFolder({ ID: 'TRAVEL', Name: 'Travel', Path: 'Travel' }),
    buildFolder({ ID: 'EUROPE', Name: 'Europe', Path: 'Travel/Europe', ParentID: 'TRAVEL' }),
    buildFolder({ ID: 'FRANCE', Name: 'France', Path: 'Travel/Europe/France', ParentID: 'EUROPE' }),
];

const setUp = (created: Label, folders: Folder[] = []) => {
    const references = createReferenceRegistry();
    const createLabel = vi.fn().mockResolvedValue(created);
    const getFolders = vi.fn().mockReturnValue(folders);

    return { references, createLabel, deps: { createLabel, getFolders } as unknown as MailToolDeps };
};

describe('createFolderModule', () => {
    // The backend normalises the name it is given, so a reference minted from the model's argument would
    // name an entity that does not exist — and the chain into move_emails would resolve to nothing.
    it('mints the reference from the folder the server returned, not from the name the model asked for', async () => {
        const { references, deps } = setUp(
            buildLabel({ ID: 'FOLDER_ID_1', Name: 'Hotels', Type: LABEL_TYPE.MESSAGE_FOLDER })
        );

        const result: CreatedEntityResult = await createFolderModule.createHandler(deps)(
            { name: 'hotels ', parentId: null },
            { references }
        );

        expect(result).toEqual({ reference: expect.stringMatching(/^folder-[0-9a-z]{6}$/), name: 'Hotels' });
        expect(references.idFor(result.reference)).toBe('FOLDER_ID_1');
        expect(references.labelFor(result.reference)?.title).toBe('Hotels');
    });

    it('nests under the parent reference, sending the real folder id', async () => {
        const { references, createLabel, deps } = setUp(
            buildLabel({ ID: 'FOLDER_ID_2', Name: 'Hotels', Type: LABEL_TYPE.MESSAGE_FOLDER })
        );
        const parent = references.referenceFor('folder', 'FOLDER_ID_1', { title: 'Travel' });

        await createFolderModule.createHandler(deps)({ name: 'Hotels', parentId: parent }, { references });

        expect(createLabel).toHaveBeenCalledWith({
            label: {
                Name: 'Hotels',
                Color: expect.any(String),
                Type: LABEL_TYPE.MESSAGE_FOLDER,
                Notify: 1,
                ParentID: 'FOLDER_ID_1',
            },
        });
    });

    // The app's own parent picker cannot offer a folder this deep, so without the guard the user confirms a
    // nesting the API then rejects.
    it('refuses a parent already at the nesting limit, before anything is created', async () => {
        const { references, createLabel, deps } = setUp(
            buildLabel({ ID: 'FOLDER_ID_3', Name: 'Hotels', Type: LABEL_TYPE.MESSAGE_FOLDER }),
            NESTED_FOLDERS
        );
        const france = references.referenceFor('folder', 'FRANCE', { title: 'France' });

        await expect(
            createFolderModule.createHandler(deps)({ name: 'Hotels', parentId: france }, { references })
        ).rejects.toThrow(ToolInputError);
        expect(createLabel).not.toHaveBeenCalled();
    });

    // The card can swap in a parent the model never named, so without its name the model's reply shows a handle.
    it('names the parent in the result the model sees', async () => {
        const { references, deps } = setUp(
            buildLabel({ ID: 'FOLDER_ID_5', Name: 'Hotels', Type: LABEL_TYPE.MESSAGE_FOLDER }),
            NESTED_FOLDERS
        );
        const europe = references.referenceFor('folder', 'EUROPE');

        const result = await createFolderModule.createHandler(deps)(
            { name: 'Hotels', parentId: europe },
            { references }
        );

        expect(result.parent).toEqual({ reference: europe, name: 'Europe' });
        expect(createFolderDefinition.serializeForLumo(result, references)).toBe(
            `Created folder ${result.reference} | "Hotels" inside folder ${europe} | "Europe".`
        );
    });

    // Checked on the arguments, so the engine refuses it before the confirm card and before any API call.
    it('refuses a default folder as the parent', () => {
        const check = () =>
            createFolderDefinition.checkParams?.(
                { name: 'Hotels', parentId: DefaultFolderReference.INBOX },
                { references: createReferenceRegistry() }
            );

        expect(check).toThrow(ToolInputError);
        expect(check).toThrow(/default folder/);
    });

    it('still nests under a parent one level short of the limit', async () => {
        const { references, createLabel, deps } = setUp(
            buildLabel({ ID: 'FOLDER_ID_4', Name: 'Hotels', Type: LABEL_TYPE.MESSAGE_FOLDER }),
            NESTED_FOLDERS
        );
        const europe = references.referenceFor('folder', 'EUROPE', { title: 'Europe' });

        await createFolderModule.createHandler(deps)({ name: 'Hotels', parentId: europe }, { references });

        expect(createLabel).toHaveBeenCalledWith({
            label: expect.objectContaining({ ParentID: 'EUROPE' }),
        });
    });
});

describe('createFolderCardRenderer', () => {
    // list_folders mints the parent reference without a name, so an unrecorded parent must lose the clause
    // rather than show the user a raw reference.
    it('names the parent the folder nests under, and says nothing when that name was never recorded', () => {
        const action: ActionRequest = { type: 'create_folder', name: 'Hotels', parentId: 'folder-x7b2q1' };

        expect(createFolderCardRenderer.detail?.(action, { 'folder-x7b2q1': { title: 'Travel' } })).toBe(
            'Hotels in Travel'
        );
        expect(createFolderCardRenderer.detail?.(action, {})).toBe('Hotels');
    });
});

describe('the create-folder card body', () => {
    const FOLDERS = [...NESTED_FOLDERS, buildFolder({ ID: 'WORK', Name: 'Work', Path: 'Work' })];

    // `parentId` is minted in the registry the card is handed, as the model's references are.
    const renderBody = async (parentFolderID?: string, renderer: CardRenderer = createFolderCardRenderer) => {
        const references = createReferenceRegistry();
        const parentId = parentFolderID ? references.referenceFor('folder', parentFolderID) : null;
        const onChange = vi.fn();
        const params = { name: 'Hotels', parentId };
        const action: ActionRequest = { type: 'create_folder', ...params };

        await mailTestRender(<>{renderer.renderBody?.({ action, labels: {}, params, onChange, references })}</>, {
            preloadedState: { categories: getModelState(FOLDERS) },
        });

        return { references, onChange, parentId };
    };

    const location = () => {
        return screen.getByRole('button', { name: /^Folder location/ });
    };

    const pick = async (option: string) => {
        fireEvent.click(location());
        fireEvent.click(await screen.findByRole('button', { name: option }));
    };

    it("preselects the model's proposed parent", async () => {
        await renderBody('TRAVEL');

        expect(location()).toHaveTextContent('Travel');
    });

    it('shows "No parent folder" when the model proposed none', async () => {
        await renderBody();

        expect(location()).toHaveTextContent('No parent folder');
    });

    // The handler resolves `parentId` through the registry, and the settled tile names the parent from
    // the reference's label, so a pick must be a named reference to the real folder.
    it('turns a picked folder into a named reference to it', async () => {
        const { references, onChange } = await renderBody('TRAVEL');

        await pick('Work');

        const { parentId } = onChange.mock.lastCall![0];
        expect(onChange).toHaveBeenLastCalledWith({ name: 'Hotels', parentId });
        expect(references.idFor(parentId)).toBe('WORK');
        expect(references.labelFor(parentId)?.title).toBe('Work');
    });

    it('clears the parent when "No parent folder" is picked', async () => {
        const { onChange } = await renderBody('TRAVEL');

        await pick('No parent folder');

        expect(onChange).toHaveBeenLastCalledWith({ name: 'Hotels', parentId: null });
    });

    // The handler refuses a parent at the nesting limit, so the picker must not offer one.
    it('offers no parent already at the nesting limit', async () => {
        await renderBody();

        fireEvent.click(location());

        expect(await screen.findByRole('button', { name: /Europe/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /France/ })).not.toBeInTheDocument();
    });

    // A parent the picker cannot show would read as blank on the card yet still be sent on Confirm.
    it.each([
        ['already at the nesting limit', 'FRANCE'],
        ['no longer in the folder list', 'DELETED'],
    ])('drops a proposed parent %s, so Confirm applies the "No parent folder" the card shows', async (_, folderID) => {
        const { onChange } = await renderBody(folderID);

        expect(location()).toHaveTextContent('No parent folder');
        expect(onChange).toHaveBeenLastCalledWith({ name: 'Hotels', parentId: null });
    });

    it('keeps the proposed parent when the name is edited', async () => {
        const { onChange, parentId } = await renderBody('TRAVEL');

        fireEvent.change(screen.getByRole('textbox', { name: 'Folder name' }), { target: { value: 'Inns' } });

        expect(onChange).toHaveBeenLastCalledWith({ name: 'Inns', parentId });
    });

    // A host that hands the card no registry cannot resolve or mint a parent, so it gets the name field alone.
    it('shows only the name field when the card is handed no references', async () => {
        const params = { name: 'Hotels', parentId: null };
        const body = createFolderCardRenderer.renderBody?.({
            action: { type: 'create_folder', ...params },
            labels: {},
            params,
            onChange: vi.fn(),
        });

        await mailTestRender(<>{body}</>, { preloadedState: { categories: getModelState(FOLDERS) } });

        expect(screen.getByRole('textbox', { name: 'Folder name' })).toBeInTheDocument();
        expect(screen.queryByText('Folder location')).not.toBeInTheDocument();
    });

    it('offers no folder location on the create-label card', async () => {
        await renderBody(undefined, createLabelModule.cardRenderer!);

        expect(screen.getByRole('textbox', { name: 'Label name' })).toBeInTheDocument();
        expect(screen.queryByText('Folder location')).not.toBeInTheDocument();
    });
});

describe('createLabelModule', () => {
    it('creates a label rather than a folder, with neither a parent nor folder notifications', async () => {
        const { references, createLabel, deps } = setUp(buildLabel({ ID: 'LABEL_ID_1', Name: 'Receipts' }));

        await createLabelModule.createHandler(deps)({ name: 'Receipts' }, { references });

        expect(createLabel).toHaveBeenCalledWith({
            label: { Name: 'Receipts', Color: expect.any(String), Type: LABEL_TYPE.MESSAGE_LABEL, Notify: 0 },
        });
    });
});

/** The trailing space is deliberate: the server compares names trimmed and ignoring case. */
const RECEIPTS_FOLDER = buildFolder({ ID: 'RECEIPTS', Name: 'Receipts ', Path: 'Receipts' });
const HOTELS_IN_TRAVEL = buildFolder({ ID: 'HOTELS', Name: 'Hotels', Path: 'Travel/Hotels', ParentID: 'TRAVEL' });
const BILLS_LABEL = buildLabel({ ID: 'BILLS', Name: 'Bills' });

const setUpNames = () => {
    const references = createReferenceRegistry();
    const folders = [...NESTED_FOLDERS, buildFolder({ ID: 'WORK', Name: 'Work', Path: 'Work' }), RECEIPTS_FOLDER];
    const createLabel = vi.fn();
    const deps = {
        getFolders: () => [...folders, HOTELS_IN_TRAVEL],
        getLabels: () => [BILLS_LABEL],
        createLabel,
    } as unknown as MailToolDeps;
    const checkFolder = (params: CreateEntityParams) =>
        createFolderModule.createCheckParams!(deps)(params, { references });
    const checkLabel = (params: CreateEntityParams) =>
        createLabelModule.createCheckParams!(deps)(params, { references });

    return { references, createLabel, deps, checkFolder, checkLabel };
};

// Caught before the confirm card, so the user never confirms a create the server then refuses.
describe('the name clash check on create', () => {
    it('refuses a top-level folder named like one, ignoring case and spaces, and names the existing folder', () => {
        const { references, checkFolder } = setUpNames();

        const check = () => checkFolder({ name: 'receipts', parentId: null });

        expect(check).toThrow(ToolInputError);
        expect(check).toThrow(
            `A folder called "Receipts" already exists: ${references.referenceFor('folder', 'RECEIPTS')}.`
        );
    });

    // At the top level a folder and a label share one set of names on the server.
    it('refuses a top-level folder named like a label, and says the two kinds cannot share a name', () => {
        const { references, checkFolder } = setUpNames();

        const check = () => checkFolder({ name: 'BILLS', parentId: null });

        expect(check).toThrow(`A label called "Bills" already exists: ${references.referenceFor('label', 'BILLS')}`);
        expect(check).toThrow(/folders and labels at the top level cannot share a name/);
    });

    it('refuses a label named like a top-level folder', () => {
        const { references, checkLabel } = setUpNames();

        const check = () => checkLabel({ name: 'Receipts' });

        expect(check).toThrow(
            `A folder called "Receipts" already exists: ${references.referenceFor('folder', 'RECEIPTS')}`
        );
        expect(check).toThrow(/cannot share a name/);
    });

    it('refuses a sub-folder named like one already in that parent', () => {
        const { references, checkFolder } = setUpNames();
        const travel = references.referenceFor('folder', 'TRAVEL', { title: 'Travel' });

        const check = () => checkFolder({ name: 'hotels', parentId: travel });

        expect(check).toThrow(
            `A folder called "Hotels" already exists in "Travel": ${references.referenceFor('folder', 'HOTELS')}`
        );
    });

    it('lets the same name through under another parent and at the top level', () => {
        const { references, checkFolder, checkLabel } = setUpNames();
        const work = references.referenceFor('folder', 'WORK', { title: 'Work' });

        expect(() => checkFolder({ name: 'Hotels', parentId: work })).not.toThrow();
        expect(() => checkFolder({ name: 'Hotels', parentId: null })).not.toThrow();
        expect(() => checkLabel({ name: 'Hotels' })).not.toThrow();
    });

    // Labels only share names with top-level folders, never with the folders inside a parent.
    it('lets a sub-folder take the name of a label', () => {
        const { references, checkFolder } = setUpNames();
        const travel = references.referenceFor('folder', 'TRAVEL', { title: 'Travel' });

        expect(() => checkFolder({ name: 'Bills', parentId: travel })).not.toThrow();
    });

    // The handler reports the unknown parent, so a top-level clash must not hide that error.
    it('leaves a parent the registry does not know to the handler', () => {
        const { checkFolder } = setUpNames();

        expect(() => checkFolder({ name: 'Receipts', parentId: 'folder-unknown' })).not.toThrow();
    });

    // The card swaps a parent the picker cannot offer for "No parent folder", so a clash inside it is moot.
    it('leaves a parent already at the nesting limit to the card', () => {
        const { references, deps } = setUpNames();
        const france = references.referenceFor('folder', 'FRANCE', { title: 'France' });
        const paris = buildFolder({
            ID: 'PARIS',
            Name: 'Paris',
            Path: 'Travel/Europe/France/Paris',
            ParentID: 'FRANCE',
        });
        const withParis = { ...deps, getFolders: () => [...deps.getFolders(), paris] };

        const check = () =>
            createFolderModule.createCheckParams!(withParis)({ name: 'paris', parentId: france }, { references });

        expect(check).not.toThrow();
    });
});

// After Confirm, the server's own refusal is the only thing that tells the model what went wrong.
describe('a create the server refuses', () => {
    const refusal = (Code: number, Error: string) => ({ status: 422, data: { Code, Error } });

    it('names the existing folder when the store holds the clash the server reported', async () => {
        const { references, createLabel, deps } = setUpNames();
        createLabel.mockRejectedValue(refusal(2500, 'Label or folder with this name already exists'));

        const create = createFolderModule.createHandler(deps)({ name: 'Receipts', parentId: null }, { references });

        await expect(create).rejects.toThrow(ToolInputError);
        await expect(create).rejects.toThrow(
            `A folder called "Receipts" already exists: ${references.referenceFor('folder', 'RECEIPTS')}.`
        );
    });

    it.each([
        ['a clash the store does not hold', 2500, 'Label or folder with this name already exists'],
        ['an invalid name', 2011, 'Invalid name'],
    ])('passes the server message through for %s', async (_case, code, message) => {
        const { references, createLabel, deps } = setUpNames();
        createLabel.mockRejectedValue(refusal(code, message));

        const create = createFolderModule.createHandler(deps)({ name: 'Taxes', parentId: null }, { references });

        await expect(create).rejects.toThrow(ToolInputError);
        await expect(create).rejects.toThrow(message);
    });

    // Only a clash refusal is checked against the store; any other refusal keeps the server's reason.
    it('passes a refusal that is not a clash through, even for a name the store holds', async () => {
        const { references, createLabel, deps } = setUpNames();
        const limit = 'Folder limit reached. Please upgrade to a paid plan to add more folders';
        createLabel.mockRejectedValue(refusal(2011, limit));

        const create = createFolderModule.createHandler(deps)({ name: 'Receipts', parentId: null }, { references });

        await expect(create).rejects.toThrow(limit);
    });

    it('lets a failure with no server message propagate unchanged', async () => {
        const { references, createLabel, deps } = setUpNames();
        const failure = new Error('network');
        createLabel.mockRejectedValue(failure);

        await expect(createLabelModule.createHandler(deps)({ name: 'Taxes' }, { references })).rejects.toBe(failure);
    });

    // An outage is not the model's to fix, and the engine only traces a failure that is not a ToolInputError.
    it('lets a server failure propagate unchanged, even with a message', async () => {
        const { references, createLabel, deps } = setUpNames();
        const outage = { status: 503, data: { Code: 503, Error: 'Service unavailable' } };
        createLabel.mockRejectedValue(outage);

        await expect(createLabelModule.createHandler(deps)({ name: 'Taxes' }, { references })).rejects.toBe(outage);
    });
});

// The one mutation family whose result reaches the model: without the reference in it, the model has to
// re-read list_folders / list_labels before it can act on what it just created.
describe('serializeForLumo', () => {
    const anyReferences = {} as ReferenceRegistry;

    it('carries the reference and the name the server settled on', () => {
        expect(
            createFolderDefinition.serializeForLumo({ reference: 'folder-x7b2q1', name: 'Hotels' }, anyReferences)
        ).toBe('Created folder folder-x7b2q1 | "Hotels".');
        expect(
            createLabelDefinition.serializeForLumo({ reference: 'label-m3n4p5', name: 'Receipts' }, anyReferences)
        ).toBe('Created label label-m3n4p5 | "Receipts".');
    });
});
