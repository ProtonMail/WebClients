/** An object or an array, whose fields can be read one by one to validate them. Used on parsed JSON and stored data. */
export const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';

export const isOneOf = <T extends string>(value: unknown, allowed: readonly T[]): value is T =>
    typeof value === 'string' && allowed.some((item) => item === value);
