type Listener = () => void;

/** What a view binds to: state it can read and be told about changes of. Views can bind an interface of it. */
export interface Bindable<ViewState extends object> {
    subscribe: (listener: Listener) => () => void;
    getSnapshot: () => Readonly<ViewState>;
}

/**
 * Holds the state a view binds to, and the verbs the view calls. Views read the state through `useViewModel`,
 * which re-renders them whenever `update` replaces it.
 */
export class ViewModel<ViewState extends object> implements Bindable<ViewState> {
    private viewState: Readonly<ViewState>;

    private readonly listeners = new Set<Listener>();

    constructor(initialState: ViewState) {
        this.viewState = initialState;
    }

    protected get state(): Readonly<ViewState> {
        return this.viewState;
    }

    /** An arrow function so that `useSyncExternalStore` gets the same function on every render. */
    subscribe = (listener: Listener) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };

    getSnapshot = (): Readonly<ViewState> => {
        return this.viewState;
    };

    protected update(values: Partial<ViewState>) {
        this.viewState = { ...this.viewState, ...values };
        for (const listener of this.listeners) {
            listener();
        }
    }
}
