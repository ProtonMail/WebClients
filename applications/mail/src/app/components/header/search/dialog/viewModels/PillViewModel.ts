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
    /** The pill's text in one string: its accessible name. */
    label: string;
}

export type PillState = PillDescription;

interface Options extends PillDescription {
    id: string;
}

/** A pill of the search. */
export class PillViewModel<State extends PillState = PillState> extends ViewModel<State> {
    readonly id: string;

    constructor({ id, icon, text, label }: Options, extraState?: Omit<State, keyof PillState>) {
        super({ ...extraState, icon, text, label } as State);
        this.id = id;
    }

    /** Shows another value, such as another folder. */
    protected describe(description: PillDescription) {
        this.update(description as Partial<State>);
    }
}
