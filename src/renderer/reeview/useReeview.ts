import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reeviewRules, ruleCode, type ReeviewCard, type ReeviewDraft, type ReeviewState, type TimeMap } from "@shared/reeview";
import type { Issue } from "@shared/types";
import { api } from "../api";

/**
 * One ReeView project in the renderer: the server state, a local working copy
 * of the draft saved 600 ms after the last edit, local rule checks on every
 * keystroke (the schema issues come from the main process after a save).
 */
export function useReeview(projectId: string) {
  const [state, setState] = useState<ReeviewState | null>(null);
  const [draft, setDraft] = useState<ReeviewDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"idle" | "pending" | "saving" | "error">("idle");
  const pending = useRef<{ draft: ReeviewDraft; renamed: Record<string, string> } | null>(null);
  const timer = useRef<number | null>(null);

  const reload = useCallback(async () => {
    try {
      const next = await api.reeview.state(projectId);
      setState(next);
      setDraft(next.doc.draft);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const flush = useCallback(async () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    setSaving("saving");
    try {
      const next = await api.reeview.saveDraft(projectId, job.draft, Object.keys(job.renamed).length ? job.renamed : undefined);
      // The local draft stays as it is (the operator may have typed on); the rest comes from the server.
      setState(next);
      setSaving(pending.current ? "pending" : "idle");
    } catch (cause) {
      setSaving("error");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [projectId]);

  // Save before leaving the page.
  useEffect(() => () => void flush(), [flush]);

  const update = useCallback(
    (change: (current: ReeviewDraft) => ReeviewDraft, renamed: Record<string, string> = {}) => {
      setDraft((current) => {
        if (!current) return current;
        const next = change(current);
        if (next === current) return current;
        const merged = { ...(pending.current?.renamed ?? {}) };
        // Chain renames: a → b then b → c becomes a → c.
        for (const [from, to] of Object.entries(renamed)) {
          const earlier = Object.entries(merged).find(([, target]) => target === from);
          if (earlier) merged[earlier[0]] = to;
          else merged[from] = to;
        }
        pending.current = { draft: next, renamed: merged };
        setSaving("pending");
        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void flush(), 600);
        return next;
      });
    },
    [flush],
  );

  const updateCard = useCallback(
    (cardId: string, change: (card: ReeviewCard) => ReeviewCard) =>
      update((current) => {
        const index = current.cards.findIndex((card) => card.id === cardId);
        if (index < 0) return current;
        const cards = current.cards.slice();
        cards[index] = change(cards[index]);
        return { ...current, cards };
      }),
    [update],
  );

  const setTiming = useCallback(
    async (input: { confirmed?: string[]; map?: TimeMap }) => {
      await flush();
      const next = await api.reeview.timing(projectId, input);
      setState(next);
    },
    [flush, projectId],
  );

  /** Replace the server state after a main-process action (video link, clip, probe). */
  const accept = useCallback((next: ReeviewState) => {
    setState(next);
    if (!pending.current) setDraft(next.doc.draft);
  }, []);

  const issues: Issue[] = useMemo(() => {
    if (!draft || !state) return [];
    const schema = state.issues.filter((item) => !ruleCode(item));
    return [...schema, ...reeviewRules(draft, state.doc.video?.durationMs)];
  }, [draft, state]);

  return { state, draft, issues, error, saving, reload, update, updateCard, setTiming, accept, flush, setError };
}

export type ReeviewApi = ReturnType<typeof useReeview>;

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
