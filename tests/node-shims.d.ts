declare module 'node:test' {
  function test(name: string, fn: () => void | Promise<void>): void;
  export = test;
}

declare module 'node:assert/strict' {
  function ok(value: unknown, message?: string): asserts value;
  function equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
  function deepEqual<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
  function rejects(
    block: () => Promise<unknown>,
    error?: (err: unknown) => boolean,
    message?: string
  ): Promise<void>;
  export { ok, equal, deepEqual, rejects };
}

declare module 'node:crypto' {
  export function randomBytes(size: number): Uint8Array;
}
