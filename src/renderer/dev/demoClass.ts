import { newClassSkeleton, type ClassStep, type SongClass } from "@shared/songClass";
import type { DraftContent } from "@shared/types";

/**
 * Browser-preview class (1.0.46): the skeleton plus one word step with a
 * repeat-after-me pause, an example, a choice check with replay and a
 * true/false check, so the class tab and the simulator show every kind of
 * moment without real content.
 */
export function makeDemoClass(content: DraftContent): SongClass {
  const cls = newClassSkeleton(content);
  const add = (track: "teacher" | "model", text: string, slow = false): string => {
    const prefix = track === "teacher" ? "t" : "m";
    const id = `${prefix}-${String(cls.segments.filter((segment) => segment.track === track).length + 1).padStart(3, "0")}`;
    cls.segments.push({ id, track, text, ...(slow ? { slow: true } : {}) });
    return id;
  };
  const ids = new Set(cls.chapters.flatMap((chapter) => chapter.steps.map((step) => step.id)));
  let counter = 100;
  const nextStep = (): string => {
    while (ids.has(`s-${counter}`)) counter += 1;
    const id = `s-${counter}`;
    ids.add(id);
    return id;
  };
  const wordStep: ClassStep = {
    id: nextStep(),
    kind: "word",
    about: { lineIds: ["line-3"], lexemeIds: ["en:quiet"] },
    board: [
      { id: "b-1", type: "word", text: "quiet", meaningFa: "آرام و بی‌صدا", lexemeId: "en:quiet", ipa: "ˈkwaɪət", partFa: "صفت", segment: "" },
      { id: "b-2", type: "example", text: "The library is quiet in the morning.", meaningFa: "کتابخونه صبح‌ها ساکته.", segment: "" },
    ],
    cues: [],
  };
  const word = add("model", "quiet", true);
  const example = add("model", "The library is quiet in the morning.");
  (wordStep.board![0] as { segment?: string }).segment = word;
  (wordStep.board![1] as { segment?: string }).segment = example;
  wordStep.cues = [
    { say: add("teacher", "این کلمه رو ببین. یعنی آروم، بدون سر و صدا."), board: [{ op: "show", el: "b-1" }] },
    { say: word },
    { say: add("teacher", "حالا تو بگو.") },
    { pauseFor: word },
    { say: add("teacher", "یه مثال دیگه هم ببینیم، این بار توی کتابخونه."), board: [{ op: "show", el: "b-2" }] },
    { say: example },
    { wait: "tap" },
  ];
  const choice: ClassStep = {
    id: nextStep(),
    kind: "check",
    about: { lexemeIds: ["en:quiet"] },
    check: {
      type: "choice",
      questionFa: "کدوم معنی quiet هست؟",
      prompt: add("teacher", "بگو ببینم، quiet یعنی چی؟"),
      options: [
        { id: "o-1", text: "آرام و بی‌صدا" },
        { id: "o-2", text: "سریع" },
        { id: "o-3", text: "روشن" },
      ],
      correctId: "o-1",
      explainFa: "quiet یعنی جایی یا کسی که سر و صدا نداره.",
    },
    replay: [{ step: wordStep.id, fromCue: 0, toCue: 3 }],
  };
  const truefalse: ClassStep = {
    id: nextStep(),
    kind: "check",
    about: { lineIds: ["line-3"] },
    check: {
      type: "truefalse",
      questionFa: "درسته یا غلط؟",
      prompt: add("teacher", "این جمله درسته یا غلط؟"),
      statement: "توی مثال، کتابخونه صبح‌ها شلوغه.",
      answer: false,
      explainFa: "توی مثال گفتیم کتابخونه صبح‌ها ساکته، نه شلوغ.",
    },
    replay: [{ step: wordStep.id, fromCue: 4, toCue: 5 }],
  };
  const section = cls.chapters.find((chapter) => chapter.kind === "section");
  section?.steps.splice(Math.min(3, section.steps.length), 0, wordStep, choice, truefalse);
  return cls;
}
