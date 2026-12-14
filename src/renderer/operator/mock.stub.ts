/**
 * Operator build stub of `../dev/mock` (scripts/edition.mjs, Vite only): the
 * installed app always has the preload bridge, so the browser-preview mock
 * (with its demo film, dialogue and class) is not shipped.
 */
import type { StudioApi } from "@shared/types";

type Real = typeof import("../dev/mock");

export const createMockBridge: Real["createMockBridge"] = (): StudioApi => {
  throw new Error("Reedance Operator runs only inside its desktop window / نرم‌افزار اپراتور فقط در پنجرهٔ خودش اجرا می‌شود");
};

export const makeDemoContent: Real["makeDemoContent"] = () => {
  throw new Error("browser preview only");
};
