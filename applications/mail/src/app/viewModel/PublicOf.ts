/** What a method of `PublicOf<T>` returns: promises and objects are `PublicOf` too, functions stay as they are. */
type PublicReturn<R> =
    R extends Promise<infer U> ? Promise<PublicOf<U>> : R extends (...args: never[]) => unknown ? R : PublicOf<R>;

/**
 * The public members of a class, without its private ones, so that a plain object can stand in for it. View models
 * and views take the view models and domain classes they use as `PublicOf`, which lets tests pass fakes. Generic
 * methods lose their type parameters.
 */
export type PublicOf<T> = {
    [K in keyof T]: T[K] extends (...args: infer A) => infer R ? (...args: A) => PublicReturn<R> : T[K];
};
