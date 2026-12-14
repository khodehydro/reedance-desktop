import { cleanOperatorName, type WorkOperatorRecord, type WorkOperatorStatus } from "../shared/work";
import { flushNow, getSetting, setSetting } from "./db";

/**
 * The studio's list of operator keys (1.0.57), Settings → «اپراتورها».
 *
 * An operator key becomes known when the owner imports one of its packages
 * after comparing the fingerprint, or adds its identity card (.rdid). From
 * then on its packages open as "trusted"; a blocked key's packages are
 * refused. The list also says who the studio can send a package back to.
 *
 * Plus the log of imported package ids, so the same package is recognised.
 */

const OPERATORS = "work.operators";
const SEEN = "work.seen";
const MAX_OPERATORS = 500;
const MAX_SEEN = 2000;

function readJson<T>(key: string, fallback: T): T {
  const text = getSetting(key);
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

function clean(item: unknown): WorkOperatorRecord | null {
  if (!item || typeof item !== "object") return null;
  const raw = item as Record<string, unknown>;
  const str = (key: string): string => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  const fingerprint = str("fingerprint");
  if (!/^[a-f0-9]{64}$/.test(fingerprint) || !str("signPub") || !str("boxPub")) return null;
  return {
    fingerprint,
    name: cleanOperatorName(raw.name) || "?",
    status: raw.status === "blocked" ? "blocked" : "trusted",
    signPub: str("signPub"),
    boxPub: str("boxPub"),
    firstSeen: str("firstSeen"),
    lastSeen: str("lastSeen"),
    packages: typeof raw.packages === "number" && Number.isInteger(raw.packages) && raw.packages >= 0 ? raw.packages : 0,
    source: raw.source === "card" ? "card" : "package",
  };
}

export function listOperators(): WorkOperatorRecord[] {
  const raw = readJson<unknown[]>(OPERATORS, []);
  return (Array.isArray(raw) ? raw : []).map(clean).filter((item): item is WorkOperatorRecord => item !== null);
}

function save(list: WorkOperatorRecord[]): void {
  setSetting(OPERATORS, JSON.stringify(list.slice(0, MAX_OPERATORS)));
  flushNow();
}

export function findOperator(fingerprint: string): WorkOperatorRecord | null {
  return listOperators().find((item) => item.fingerprint === fingerprint) ?? null;
}

/** A trusted key (not this one) that already goes by this name. */
export function nameClash(name: string, fingerprint: string): WorkOperatorRecord | null {
  const wanted = cleanOperatorName(name).toLocaleLowerCase();
  return listOperators().find((item) => item.status === "trusted" && item.fingerprint !== fingerprint && item.name.toLocaleLowerCase() === wanted) ?? null;
}

/** Remember (or refresh) an operator key. A blocked key stays blocked. */
export function rememberOperator(
  input: { fingerprint: string; name: string; signPub: string; boxPub: string; source: "package" | "card" },
  now = new Date(),
  countPackage = false,
): WorkOperatorRecord {
  const list = listOperators();
  const at = now.toISOString();
  const index = list.findIndex((item) => item.fingerprint === input.fingerprint);
  const name = cleanOperatorName(input.name) || "?";
  let record: WorkOperatorRecord;
  if (index >= 0) {
    const previous = list[index] as WorkOperatorRecord;
    record = { ...previous, name, lastSeen: at, packages: previous.packages + (countPackage ? 1 : 0) };
    list[index] = record;
  } else {
    record = { ...input, name, status: "trusted", firstSeen: at, lastSeen: at, packages: countPackage ? 1 : 0 };
    list.unshift(record);
  }
  save(list);
  return record;
}

export function setOperatorStatus(fingerprint: string, status: WorkOperatorStatus): WorkOperatorRecord[] {
  const list = listOperators();
  const item = list.find((entry) => entry.fingerprint === fingerprint);
  if (!item) throw new Error("this operator is not in the list");
  item.status = status;
  save(list);
  return list;
}

export function removeOperator(fingerprint: string): WorkOperatorRecord[] {
  const list = listOperators().filter((entry) => entry.fingerprint !== fingerprint);
  save(list);
  return list;
}

interface SeenEntry {
  importedAt: string;
  projectId: string;
}

export function seenPackage(packageId: string): SeenEntry | null {
  const map = readJson<Record<string, SeenEntry>>(SEEN, {});
  const entry = map && typeof map === "object" ? map[packageId] : undefined;
  return entry && typeof entry.importedAt === "string" && typeof entry.projectId === "string" ? entry : null;
}

export function markPackageSeen(packageId: string, projectId: string, now = new Date()): void {
  const map = readJson<Record<string, SeenEntry>>(SEEN, {});
  const next: Record<string, SeenEntry> = { [packageId]: { importedAt: now.toISOString(), projectId } };
  for (const [key, value] of Object.entries(map && typeof map === "object" ? map : {})) {
    if (Object.keys(next).length >= MAX_SEEN) break;
    if (key !== packageId) next[key] = value;
  }
  setSetting(SEEN, JSON.stringify(next));
  flushNow();
}
