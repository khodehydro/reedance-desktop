import type { SongVoices } from "@shared/songVoices";
import type { DraftContent } from "@shared/types";

/**
 * Browser-preview voices (1.0.48): three boxes with every check type, so the
 * voices tab and its simulator show all moments without real content.
 */
export function makeDemoVoices(content: DraftContent): SongVoices {
  const line = (index: number): string | undefined => content.lyrics[index]?.id;
  const lineIds = (...indexes: number[]): string[] => indexes.map(line).filter((id): id is string => !!id);
  const lexeme = (id: string): string[] => (content.vocabulary.some((word) => word.lexemeId === id) ? [id] : []);
  const keep = lexeme("en:keep");
  return {
    version: 1,
    teacher: { nameFa: "سارا", gender: "woman" },
    boxes: [
      {
        id: "v-1",
        titleFa: "keep … inside — چیزی را در جایی نگه داشتن",
        focus: "usage",
        lineIds: lineIds(1),
        noteFa: "keep + چیز + جا یعنی «چیزی را در جایی نگه داشتن». I keep your voice inside my head = صدایت را در سرم نگه می‌دارم.",
        examples: [
          { text: "Keep the keys in your bag.", meaningFa: "کلیدها را در کیفت نگه دار." },
          { text: "She keeps her photos in a box.", meaningFa: "عکس‌هایش را در یک جعبه نگه می‌دارد." },
        ],
        ...(keep.length ? { links: { lexemeIds: keep } } : {}),
        scriptFa:
          "سلام! بیا خط دوم آهنگ رو با هم ببینیم. خواننده می‌گه I keep your voice inside my head. اینجا keep یعنی نگه داشتن، ولی ببین بعدش چی می‌آد: اول یک چیز، یعنی your voice، و بعد یک جا، یعنی inside my head. پس می‌شه صدات رو توی سرم نگه می‌دارم. توی مکالمهٔ روزمره هم همین‌طوری می‌گیم: Keep the keys in your bag، کلیدها رو توی کیفت نگه دار.",
        checks: [
          {
            type: "choice",
            questionFa: "«Keep the milk in the fridge» یعنی چه؟",
            explainFa: "keep + چیز + جا: شیر را در یخچال نگه دار.",
            options: [
              { id: "o-1", text: "شیر را در یخچال نگه دار." },
              { id: "o-2", text: "شیر را از یخچال بیرون بیاور." },
              { id: "o-3", text: "شیر در یخچال است." },
            ],
            correctId: "o-1",
          },
          {
            type: "order",
            questionFa: "جمله را بساز: «صدایت را در سرم نگه می‌دارم.»",
            explainFa: "ترتیب: فاعل، keep، چیز، جا.",
            chunks: [
              { id: "c-1", text: "I keep" },
              { id: "c-2", text: "your voice" },
              { id: "c-3", text: "inside my head" },
            ],
          },
        ],
      },
      {
        id: "v-2",
        titleFa: "Streetlights — دو کلمه که یکی شده‌اند",
        focus: "sound",
        lineIds: lineIds(0),
        noteFa: "street و lights در آهنگ به هم می‌چسبند: «استریتلایتس». t آخر street تقریباً شنیده نمی‌شود.",
        examples: [{ text: "The streetlights are on.", meaningFa: "چراغ‌های خیابان روشن‌اند." }],
        scriptFa:
          "حالا بریم سراغ اولین کلمهٔ آهنگ: Streetlights. وقتی خواننده می‌خونه، street و lights رو جدا نمی‌گه؛ t آخر street تقریباً گم می‌شه و دو کلمه یکی می‌شن. یک بار دیگه خط اول رو گوش کن و دنبال همین صدا بگرد.",
        checks: [
          {
            type: "listen",
            questionFa: "خواننده اول خط چه می‌گوید؟",
            explainFa: "Streetlights: چراغ‌های خیابان.",
            lineId: line(0) ?? "line-1",
            options: [
              { id: "o-1", text: "Streetlights" },
              { id: "o-2", text: "Street nights" },
            ],
            correctId: "o-1",
          },
          {
            type: "truefalse",
            questionFa: "درست یا غلط؟",
            explainFa: "در گفتار سریع t آخر street معمولاً شنیده نمی‌شود.",
            statement: "در Streetlights حرف t آخر street همیشه کامل شنیده می‌شود.",
            answer: false,
          },
          {
            type: "blank",
            questionFa: "جای خالی را پر کن.",
            explainFa: "چراغ‌های خیابان = streetlights.",
            text: "The ___ paint the empty road.",
            answers: ["streetlights"],
            options: ["streetlights", "street nights"],
          },
        ],
      },
      {
        id: "v-3",
        titleFa: "چراغ‌ها جاده را رنگ می‌زنند؟",
        focus: "meaning",
        lineIds: lineIds(0),
        noteFa: "paint اینجا رنگ‌کردن واقعی نیست؛ نور چراغ‌ها جاده را روشن و رنگی نشان می‌دهد. تصویر شاعرانهٔ یک شب خلوت.",
        examples: [{ text: "The sunset painted the sky red.", meaningFa: "غروب آسمان را سرخ کرد." }],
        scriptFa:
          "یک نکتهٔ قشنگ در خط اول: چراغ‌ها جاده رو رنگ می‌زنن. یعنی چی؟ کسی قلم‌مو برنداشته! نور چراغ‌ها جاده رو رنگی نشون می‌ده. انگلیسی‌زبان‌ها برای نور و غروب زیاد از paint استفاده می‌کنن.",
        checks: [
          {
            type: "match",
            questionFa: "هر کلمه را به معنی‌اش در این آهنگ وصل کن.",
            explainFa: "paint = رنگ زدن (اینجا: روشن کردن)، empty = خالی، road = جاده.",
            pairs: [
              { id: "p-1", left: "paint", right: "رنگ زدن" },
              { id: "p-2", left: "empty", right: "خالی" },
              { id: "p-3", left: "road", right: "جاده" },
            ],
          },
        ],
      },
    ],
  };
}
