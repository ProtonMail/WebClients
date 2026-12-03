import { ToolInputError } from '@proton/llm/lib/lumoAgent/contracts/errors';
import type { ReferenceRegistry } from '@proton/llm/lib/lumoAgent/contracts/types';
import type { Folder } from '@proton/shared/lib/interfaces/Folder';
import type { Label } from '@proton/shared/lib/interfaces/Label';

export enum EntityKind {
    FOLDER = 'folder',
    LABEL = 'label',
}

export interface NameCheck {
    kind: EntityKind;
    name: string;
    /** Absent for a top-level folder and for every label. */
    parentFolderID?: string;
    /** The entity being renamed, which may keep its own name. */
    excludeID?: string;
}

interface Candidate {
    kind: EntityKind;
    entity: Folder | Label;
}

/** The server ignores case and surrounding spaces when it compares names. */
const comparable = (name: string): string => {
    return name.trim().toLowerCase();
};

/**
 * The server's own rule: at the top level, labels and top-level folders share one set of names; under a
 * parent, only the folders beside it count.
 */
const candidatesFor = (parentFolderID: string | undefined, folders: Folder[], labels: Label[]): Candidate[] => {
    const asFolder = (entity: Folder): Candidate => {
        return { kind: EntityKind.FOLDER, entity };
    };
    if (parentFolderID) {
        return folders
            .filter((folder) => {
                return String(folder.ParentID ?? '') === parentFolderID;
            })
            .map(asFolder);
    }
    return [
        ...folders
            .filter((folder) => {
                return !folder.ParentID;
            })
            .map(asFolder),
        ...labels.map((entity): Candidate => {
            return { kind: EntityKind.LABEL, entity };
        }),
    ];
};

/**
 * Refuse a name the server would refuse, naming the folder or label that holds it so the model can use that
 * one directly. An empty name is left to the card's own check and the server.
 */
export const assertNameFree = (
    { kind, name, parentFolderID, excludeID }: NameCheck,
    folders: Folder[],
    labels: Label[],
    references: ReferenceRegistry
): void => {
    const wanted = comparable(name);
    if (!wanted) {
        return;
    }
    const clash = candidatesFor(parentFolderID, folders, labels).find(({ entity }) => {
        return entity.ID !== excludeID && comparable(entity.Name) === wanted;
    });
    if (!clash) {
        return;
    }

    const existingName = clash.entity.Name.trim();
    const reference = references.referenceFor(clash.kind, clash.entity.ID, { title: existingName });
    if (clash.kind !== kind) {
        throw new ToolInputError(
            `A ${clash.kind} called "${existingName}" already exists: ${reference}, and folders and labels at the top level cannot share a name. Use that ${clash.kind} instead, or pick another name.`
        );
    }
    const parentName = folders.find((folder) => {
        return folder.ID === parentFolderID;
    })?.Name;
    const where = parentName ? ` in "${parentName}"` : '';
    throw new ToolInputError(
        `A ${kind} called "${existingName}" already exists${where}: ${reference}. Use it instead, or pick another name.`
    );
};
