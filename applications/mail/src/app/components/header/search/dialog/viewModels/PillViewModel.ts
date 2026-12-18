import { ViewModel } from '../../../../../viewModel/ViewModel';
import type { SearchIcon } from './searchIcons';

/** What a pill shows: an optional weak prefix ("Label:") and its value. */
interface SearchPillText {
    prefix?: string;
    value: string;
}

/** How a pill looks, which a subclass can change. */
export interface PillDescription {
    icon: SearchIcon;
    text: SearchPillText;
    /** The pill's text in one string: its accessible name, and the name of its ×. */
    label: string;
}

export interface PillState extends PillDescription {
    removable: boolean;
}

interface Options extends PillDescription {
    id: string;
    /** Makes the pill removable with ×. */
    onRemove?: () => void;
}

/** A pill of the search: the folder, or a filter. */
export class PillViewModel<State extends PillState = PillState> extends ViewModel<State> {
    readonly id: string;

    private readonly onRemove: (() => void) | undefined;

    constructor({ id, icon, text, label, onRemove }: Options, extraState?: Omit<State, keyof PillState>) {
        super({ ...extraState, icon, text, label, removable: !!onRemove } as State);
        this.id = id;
        this.onRemove = onRemove;
    }

    remove() {
        this.onRemove?.();
    }

    /** Shows another value, such as another folder. */
    protected describe(description: PillDescription) {
        this.update(description as Partial<State>);
    }
}
