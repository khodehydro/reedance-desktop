/** Types of scripts/edition.mjs (used by vite.config.ts and the tests). */
export declare const root: string;
export declare const OPERATOR_STUBS: Record<string, string>;
export declare const OPERATOR_VITE_STUBS: Record<string, string>;
export declare const OPERATOR_FORBIDDEN_INPUTS: RegExp[];
export declare function edition(): "studio" | "operator";
export declare function editionDefine(value?: "studio" | "operator"): Record<string, string>;
export declare function resolveOperatorStub(source: string, importer: string | undefined, table?: Record<string, string>): string | null;
export declare function operatorStubsEsbuild(): import("esbuild").Plugin;
export declare function operatorStubsVite(): import("vite").Plugin;
export declare function assertStubsExist(): void;
