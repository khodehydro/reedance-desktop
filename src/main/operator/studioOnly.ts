/**
 * Shared by the operator stubs (scripts/edition.mjs): what a studio-only
 * function does when the operator app reaches it anyway.
 */
export const STUDIO_ONLY_MESSAGE = "این بخش فقط در Reedance Studio است / this part is only in Reedance Studio";

export function studioOnlyError(name: string): Error {
  return new Error(`${name}: ${STUDIO_ONLY_MESSAGE}`);
}

/** A function of the right type that always throws. */
export function studioOnly<T>(name: string): T {
  return ((): never => {
    throw studioOnlyError(name);
  }) as unknown as T;
}
