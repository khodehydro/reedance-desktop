/**
 * Heuristic review of `lyrics[].translationFa` across the song catalog
 * (reedance-doc/reedance/en/<folder>/<song>/<song>.rddraft.json).
 *
 * The guide required "a real translation, not an English copy" but never said
 * the Persian must read *naturally* — so word-for-word idioms ("bottom line"
 * → «خط پایین»), false friends ("take control" → «کنترل رو بگیری», which
 * reads as the TV remote) and plain mistranslations slipped in. This script
 * only REPORTS suspicious lines for a human pass; it never edits anything.
 *
 *   node scripts/review-lyric-translations.mjs           # grouped report
 *   node scripts/review-lyric-translations.mjs --json     # candidates as JSON
 *   node scripts/review-lyric-translations.mjs --only idioms,ff,anomaly,register
 *
 * Checks:
 *  - idioms: English lines matching common idioms that must not be translated
 *            word-for-word (review the Persian by ear).
 *  - ff:     false-friend pairs — an English word whose most obvious Persian
 *            gloss is wrong in this meaning (control ≠ remote control …).
 *  - anomaly: mechanically broken Persian: copied English, Latin letters,
 *            Arabic ي/ك, extreme length ratio.
 *  - register: written-style (کتابی) verbs — a song subtitle should read in
 *            colloquial Persian (می‌خوام، نمی‌دونم), not «می‌خواهم/نمی‌دانم».
 *  - untranslated: a token gloss with zero Persian letters (must be Persian)
 *  - names:   proper-name gloss traps — a name must be glossed as the name
 *            in Persian (Jam → «جمال»), not via a dictionary of the same
 *            spelling («مربا») and not left in English ('Tom').
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../reedance-doc/reedance/en/", import.meta.url).pathname;

/** English idioms whose literal Persian is wrong; review by reading. */
const IDIOMS = [
  ["bottom line", /bottom line/i],
  ["take control", /take control/i],
  ["in control", /in control/i],
  ["let go", /\blet (?:it|you|me|them|go)\b.*\bgo\b|\blet go\b/i],
  ["hold on", /\bhold on\b/i],
  ["break the ice", /break the ice/i],
  ["hit the road", /hit the road/i],
  ["cold feet", /cold feet/i],
  ["spill the beans", /spill the beans/i],
  ["break a leg", /break a leg/i],
  ["piece of cake", /piece of cake/i],
  ["under the weather", /under the weather/i],
  ["once in a blue moon", /blue moon/i],
  ["bite the bullet", /bite the bullet/i],
  ["drive (me|us) nuts", /drive (?:me|us) nuts/i],
  ["keep an eye", /keep an eye/i],
  ["lend an ear", /lend an ear/i],
  ["my two cents", /two cents/i],
  ["ball is in your court", /ball is in your court/i],
  ["rain check", /rain check/i],
  ["pull (your|her|his) leg", /pull(?:ing)? (?:your|her|his) leg/i],
  ["smell a rat", /smell a rat/i],
  ["on the same page", /same page/i],
  ["on the house", /on the house/i],
  ["face the music", /face the music/i],
  ["cut corners", /cut corners/i],
  ["bite your tongue", /bite (?:your|my) tongue/i],
  ["spill your heart", /spill (?:your|my) heart/i],
  ["heart of gold", /heart of gold/i],
  ["wild goose chase", /wild goose chase/i],
  ["elephant in the room", /elephant in the room/i],
  ["kill two birds", /two birds/i],
  ["barking up the wrong tree", /wrong tree/i],
  ["back to square one", /square one/i],
  ["burn the midnight oil", /midnight oil/i],
  ["clear the air", /clear the air/i],
  ["cut the cord", /cut the (?:cord|chain)/i],
  ["get cold feet", /cold feet/i],
  ["hang in there", /hang in there/i],
  ["hit the nail", /hit the nail/i],
  ["jump the gun", /jump the gun/i],
  ["leave no stone", /no stone/i],
  ["miss the boat", /miss the boat/i],
  ["on thin ice", /thin ice/i],
  ["pass the buck", /pass the buck/i],
  ["read the room", /read the room/i],
  ["sit on the fence", /sit on the fence/i],
  ["steal the show", /steal the show/i],
  ["take it with a grain", /grain of salt/i],
  ["the last straw", /last straw/i],
  ["tip of the iceberg", /tip of the iceberg/i],
  ["wake up and smell", /smell the coffee/i],
  ["when pigs fly", /pigs fly/i],
  ["whole nine yards", /whole nine yards/i],
  ["worth its weight in gold", /weight in gold/i],
  ["your guess is as good", /guess is as good/i],
  ["bite off more than", /bite off more/i],
  ["blow off steam", /blow off steam/i],
  ["burn bridges", /burn (?:the )?bridges/i],
  ["change of heart", /change of heart/i],
  ["cross that bridge", /cross that bridge/i],
  ["fall flat", /fall flat/i],
  ["get a grip", /get a grip/i],
  ["get cold", /get cold/i],
  ["give the cold shoulder", /cold shoulder/i],
  ["go the extra mile", /extra mile/i],
  ["golden ticket", /golden ticket/i],
  ["hit rock bottom", /rock bottom/i],
  ["in the heat of", /heat of the moment/i],
  ["keep your chin up", /chin up/i],
  ["let sleeping dogs", /sleeping dogs/i],
  ["make a mountain", /mountain out of/i],
  ["nip in the bud", /nip in the bud/i],
  ["on cloud nine", /cloud nine/i],
  ["out of the blue", /out of the blue/i],
  ["pull yourself together", /pull yourself together/i],
  ["rain on (my|your|her|his) parade", /rain on .* parade/i],
  ["raining cats and dogs", /raining cats and dogs/i],
  ["save for a rainy day", /rainy day/i],
  ["see eye to eye", /eye to eye/i],
  ["shoot for the stars", /shoot for the stars|reach for the stars/i],
  ["strike while the iron", /while the iron/i],
  ["take the plunge", /take the plunge/i],
  ["the ball is rolling", /ball is rolling/i],
  ["turn over a new leaf", /new leaf/i],
  ["under someone's thumb", /under .* thumb/i],
  ["walk a mile in", /walk a mile/i],
  ["wear your heart on", /heart on (?:your|my|her|his) sleeve/i],
  ["you can say that again", /say that again/i],
  ["keep (it|this) between us", /between us/i],
  ["on the tip of my tongue", /tip of (?:my|your) tongue/i],
  ["out on a limb", /out on a limb/i],
  ["pull the trigger", /pull the trigger/i],
  ["read between the lines", /between the lines/i],
  ["spill the tea", /spill the tea/i],
  ["throw shade", /throw shade/i],
  ["hit different", /hit different/i],
  ["in the same boat", /same boat/i],
  ["jump on the bandwagon", /bandwagon/i],
  ["hold your horses", /hold your horses/i],
  ["cut me some slack", /some slack/i],
  ["break the silence", /break the silence/i],
  ["beat around the bush", /beat around the bush/i],
  ["add insult to injury", /insult to injury/i],
  ["actions speak louder", /actions speak louder/i],
  ["burning the candle", /candle at both ends/i],
  ["curiosity killed the cat", /curiosity killed/i],
  ["don't cry over spilled", /cry over/i],
  ["every cloud has a silver", /silver lining/i],
  ["hit below the belt", /below the belt/i],
  ["in a nutshell", /nutshell/i],
  ["keep (your|my) shirt on", /shirt on/i],
  ["let the cat out", /cat out of the bag/i],
  ["odds and ends", /odds and ends/i],
  ["on the fence", /on the fence/i],
  ["play with fire", /play with fire/i],
  ["sleep on it", /sleep on it/i],
  ["take with a pinch", /pinch of salt/i],
  ["the apple of my eye", /apple of (?:my|your) eye/i],
  ["walk on eggshells", /eggshells/i],
  ["wishful thinking", /wishful thinking/i],
  ["bite your nails", /bite (?:your|my) nails/i],
  ["butterflies in (my|your) stomach", /butterflies in/i],
  ["cross (my|your) heart", /cross .* heart/i],
  ["fall head over heels", /head over heels/i],
  ["heart skips a beat", /heart skips/i],
  ["love at first sight", /first sight/i],
  ["on pins and needles", /pins and needles/i],
  ["star-crossed", /star-crossed/i],
  ["the cold shoulder", /cold shoulder/i],
  ["weigh (me|you|us) down", /weigh (?:me|you|us) down|weighing (?:me|you|us) down/i],
];

/** False friends: the obvious Persian gloss is wrong for this English sense. */
const FALSE_FRIENDS = [
  ["control → کنترل (remote!)", /\bcontrol\b/i, /کنترل/],
  ["watch → ساعت", /\bwatch(?:ing|ed)?\b/i, /ساعت/],
  ["date → تاریخ (when = a day/romance)", /\bdates?\b/i, /تاریخ/],
  ["letter → حرف (when = نامه)", /\bletters?\b/i, /\bحرف\b|حروف/],
  ["present → ارائه (when = هدیه)", /\bpresents?\b/i, /ارائه|حاضر/],
  ["spring → فنر (when = بهار)", /\bsprings?\b/i, /فنر/],
  ["match → تطبیق (when = مسابقه/کبریت)", /\bmatches|match\b/i, /تطبیق|تطابق/],
  ["fine → خوب (when = جریمه/چیز ریز)", /\bfine\b/i, /جریمه/],
  ["kind → نوع (when = مهربان)", /\bkind\b/i, /نوع|گونه/],
  ["race → مسابقه (when = نژاد)", /\braces?\b/i, /نژاد/],
  ["point → نقطه (when = نکته/منظور)", /\bpoint\b/i, /نقطه/],
  ["current → جاری (when = جریان/فعلی)", /\bcurrent\b/i, /جاری/],
  ["cell → سلول (when = تلفن/زندان)", /\bcells?\b/i, /سلول/],
  ["board → هیئت (when = تخته/هواپیما)", /\bboard\b/i, /هیئت/],
  ["sign → امضا (when = علامت/تبلیغ)", /\bsign\b/i, /امضا/],
  ["just → فقط (when = عادلانه/به‌تازگی)", /\bjust\b/i, /منصفانه|عادلانه/],
  ["since → از وقتی (when = چون)", /\bsince\b/i, /از آن‌وقت|از اون‌وقت/],
  ["minute → دقیقه (when = لحظه)", /\bminute\b/i, /لحظه/],
  ["once → یک‌بار (when = زمانی)", /\bonce\b/i, /روزی|روزگاری/],
  ["appreciate → قدردانی (when = لذت بردن)", /\bappreciate\b/i, /قدردان/],
  ["realize → درک کردن (when = متوجه شدن)", /\brealize|realise\b/i, /درک/],
  ["rest → بقیه (when = استراحت)", /\bthe rest\b/i, /استراحت/],
  ["mean → میانگین (when = منظور/بدجنس)", /\bmeans\b/i, /میانگین/],
  ["draw → تساوی (when = کشیدن)", /\bdraw\b/i, /تساوی/],
  ["term → اصطلاح (when = دوره/شرط)", /\bterms?\b/i, /اصطلاح/],
  ["address → سخنرانی (when = نشانی)", /\baddress\b/i, /سخنرانی/],
  ["husband → شوهر", /\bhusband\b/i, /همسر/],
  ["wife → همسر", /\bwife\b/i, /شوهر/],
  ["jealous → حسود (vs. غبطه)", /\bjealous/i, /غبطه/],
  ["nervous → عصبی (vs. هیجانی)", /\bnervous\b/i, /هیجانی/],
  ["upset → ناراحت (vs. به هم ریخته)", /\bupset\b/i, /به هم ریخته/],
  ["sick → مریض (vs. بیمار از چیزی)", /\bsick\b/i, /بیمار از/],
  ["smart → باهوش (vs. شیک)", /\bsmart\b/i, /شیک/],
  ["clever → زیرک (vs. باهوش)", /\bclever\b/i, /باهوش/],
  ["rich → ثروتمند (vs. غنی از)", /\brich\b/i, /غنی از/],
  ["deep → عمیق (vs. ژرف)", /\bdeep\b/i, /ژرف/],
  ["shallow → کم‌عمق (vs. ساحلی)", /\bshallow\b/i, /ساحلی/],
  ["plastic → پلاستیکی (vs. مصنوعی)", /\bplastic\b/i, /مصنوعی/],
  ["glass → شیشه (vs. لیوان)", /\bglass\b/i, /لیوان/],
  ["glasses → عینک (vs. لیوان‌ها)", /\bglasses\b/i, /لیوان/],
  ["stock → سهام (vs. آبگوشت/موجودی)", /\bstock\b/i, /آبگوشت/],
  ["bond → پیوند (vs. اوراق)", /\bbond\b/i, /اوراق/],
  ["share → سهم (vs. به اشتراک گذاشتن)", /\bshares?\b/i, /به اشتراک/],
  ["issue → مسئله (vs. شماره/انتشار)", /\bissue\b/i, /شمارهٔ/],
  ["issue → مشکل (vs. انتشار)", /\bissues\b/i, /انتشار/],
  ["check → چک (vs. بررسی)", /\bcheck\b/i, /چک/],
  ["bill → لایحه (vs. صورتحساب/پرنده)", /\bbill\b/i, /لایحه/],
  ["minute → دقیقه", /\bminute\b/i, /دقیقهٔ/],
  ["race → مسابقه", /\brace\b/i, /مسابقه/],
  ["bar → میله (when = کافه)", /\bbar\b/i, /میله/],
  ["pitch → تپش (when = زمین/استخراج)", /\bpitch\b/i, /زمین/],
  ["suit → دعوا (when = کت‌وشلوار)", /\bsuit\b/i, /دعوا/],
  ["arm → بازو (when = مسلح کردن)", /\barms?\b/i, /مسلح/],
  ["bear → تحمل (when = خرس)", /\bbear\b/i, /خرس/],
  ["lie → دروغ (when = دراز کشیدن)", /\blie\b/i, /دراز/],
  ["row → درگیری (when = ردیف/قایق)", /\brows?\b/i, /ردیف/],
  ["yard → حیاط (when = یارد)", /\byard\b/i, /یارد/],
  ["mile → مایل", /\bmiles?\b/i, /کیلومتر/],
  ["pound → پوند (when = کوبیدن)", /\bpound/i, /کوبیدن/],
  ["ton → تُن (when = خیلی)", /\btons?\b/i, /خیلی/],
  ["crazy → دیوانه (when = عاشق)", /\bcrazy\b/i, /عاشق/],
  ["silly → احمقانه (when = بامزه)", /\bsilly\b/i, /بامزه/],
  ["stupid → احمق (when = خنگ)", /\bstupid\b/i, /خنگ/],
  ["awful → وحشتناک (when = وحشتناک بد)", /\bawful\b/i, /مهیب/],
  ["terrible → وحشتناک (when = افتضاح)", /\bterrible\b/i, /وحشتناک/],
  ["awesome → عالی (when = وحشتناک)", /\bawesome\b/i, /وحشتناک/],
  ["sick → عالی (slang)", /\bsick\b/i, /عالی/],
  ["wicked → بد (slang = عالی)", /\bwicked\b/i, /بد/],
  ["left → ترک کردن (when = چپ)", /\bleft\b/i, /چپ/],
  ["right → درست (when = راست)", /\bright\b/i, /راست/],
  ["free → رایگان (when = آزاد)", /\bfree\b/i, /رایگان/],
  ["charge → شارژ (when = متهم/حمله)", /\bcharge\b/i, /شارژ/],
  ["current → فعلی (when = جریان)", /\bcurrent\b/i, /فعلی/],
  ["term → مدت (when = شرط)", /\bterm\b/i, /شرط/],
  ["once → یک‌بار", /\bonce\b/i, /یک‌بار/],
  ["yet → هنوز (when = اما)", /\byet\b/i, /هنوز/],
  ["still → هنوز (when = آرام)", /\bstill\b/i, /آرام/],
  ["yet → اما (when = هنوز)", /\bweird\b/i, /عجیب/],
];

/** Mechanically broken Persian. */
function anomalyChecks(en, fa) {
  const flags = [];
  if (fa.trim() === en.trim()) flags.push("copied-english");
  if (/[A-Za-z]/.test(fa)) flags.push("latin-in-fa");
  if (/[يك]/.test(fa)) flags.push("arabic-forms");
  const ratio = fa.length / Math.max(1, en.length);
  if (en.length > 24 && ratio < 0.35) flags.push(`too-short(${ratio.toFixed(2)})`);
  if (en.length > 8 && ratio > 2.6) flags.push(`too-long(${ratio.toFixed(2)})`);
  if (/\b(undefined|null|NaN)\b/.test(fa)) flags.push("placeholder");
  return flags;
}

/**
 * Written-style (کتابی) verbs in a song subtitle: pop lyrics read in colloquial
 * Persian (می‌خوام، نمی‌دونم، میگه …); «می‌خواهم / نمی‌دانم / می‌گویند» makes the
 * line feel translated rather than sung. A review flag, not an error — some
 * songs genuinely sit in a formal register.
 */
const FORMAL = [
  "می‌خواهم", "نمی‌خواهم", "می‌خواهی", "نمی‌خواهی", "می‌خواهند", "نمی‌خواهند",
  "نمی‌دانم", "نمی‌دانی", "می‌دانم", "می‌دانی", "می‌دانند",
  "می‌گویم", "می‌گویی", "می‌گویند",
  "می‌روم", "می‌روی", "می‌آیم", "می‌آیی", "می‌روند",
  "می‌شود", "می‌شوند", "می‌کند", "می‌کنند",
  "می‌توانم", "نمی‌توانم", "می‌توانی", "نمی‌توانی", "می‌توانند",
  "می‌بینند", "هستند", "نمی‌گذارند", "می‌گذرانیم", "می‌گذرانم",
];
function registerCheck(fa) {
  return FORMAL.filter((word) => fa.includes(word));
}

/**
 * Proper-name gloss traps: a name token must be glossed as the name in
 * Persian, never via a dictionary lookup of the same spelling (Jam → «مربا»)
 * and never left in English (Tom → 'Tom'). Flags three patterns:
 *   name-in-english  — FA has no Persian letters (untranslated echo)
 *   name-dict-gloss  — multi-sense dictionary gloss on a name-like token
 *   name-wrong-lex   — lexemeId word ≠ surface (Rose → en:rise), minus
 *                      suppletive/irregular verb pairs (saw → see …)
 */
const SUPPLETION = new Set([
  "saw/see", "found/find", "were/be", "was/be", "been/be", "am/be", "is/be",
  "are/be", "had/have", "did/do", "done/do", "went/go", "gone/go",
  "took/take", "taken/take", "best/good", "men/man", "women/woman",
  "feet/foot", "teeth/tooth", "mice/mouse", "broke/break", "bought/buy",
  "brought/bring", "caught/catch", "chose/choose", "drew/draw",
  "drove/drive", "ate/eat", "fell/fall", "flew/fly", "got/get",
  "heard/hear", "held/hold", "kept/keep", "knew/know", "left/leave",
  "lost/lose", "made/make", "meant/mean", "met/meet", "paid/pay",
  "ran/run", "said/say", "sold/sell", "sent/send", "shook/shake",
  "sang/sing", "sat/sit", "slept/sleep", "spent/spend", "stood/stand",
  "taught/teach", "told/tell", "thought/think", "woke/wake", "wore/wear",
  "won/win", "wrote/write", "lay/lie", "led/lead", "lent/lend",
]);
function nameChecks(lineText, tok) {
  const surf = tok.surface || "";
  // contractions (I'm, Rob's — both apostrophe forms) and parenthetical
  // ad-libs/echoes ((Woah), (Totally)) are never proper names
  if (/['\u2019\u2018]/.test(surf) || surf.startsWith("(")) return [];
  const letters = surf.replace(/[^A-Za-z]/g, "");
  if (letters.length < 2) return [];
  if (!(letters[0] === letters[0].toUpperCase() && letters[1] === letters[1].toLowerCase())) return [];
  if (lineText.indexOf(surf) <= 0) return []; // line-initial → indistinguishable from common words
  const fa = tok.translationFa || "";
  const flags = [];
  if (!/[\u0600-\u06FF]/.test(fa)) flags.push("name-in-english");
  // dictionary multi-sense gloss on a name — unless it is explicitly
  // annotated as a name («جک؛ نام خاص» is fine, «مربا؛ گیرکردن» is not)
  else if (fa.includes("؛") && !fa.includes("نام")) flags.push("name-dict-gloss");
  const lex = (tok.lexemeId || "").replace(/^en:/, "").replace(/[^a-z]/g, "");
  if (lex) {
    const sw = letters.toLowerCase();
    if (!sw.includes(lex) && !lex.includes(sw) && !SUPPLETION.has(`${sw}/${lex}`)) {
      flags.push("name-wrong-lex");
    }
  }
  return flags;
}

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const onlyArg = args.find((a) => a.startsWith("--only="))?.slice(7);
const only = onlyArg ? new Set(onlyArg.split(",")) : null;
const want = (name) => !only || only.has(name);

const dirs = readdirSync(ROOT, { withFileTypes: true }).filter((d) => d.isDirectory());
const candidates = { idioms: [], ff: [], anomaly: [], register: [], names: [], untranslated: [] };
let lines = 0;

for (const dir of dirs) {
  const folder = join(ROOT, dir.name);
  for (const song of readdirSync(folder, { withFileTypes: true })) {
    if (!song.isDirectory()) continue;
    const songDir = join(folder, song.name);
    const draftName = readdirSync(songDir).find((name) => name.endsWith(".rddraft.json"));
    if (!draftName) continue;
    let draft;
    try {
      draft = JSON.parse(readFileSync(join(songDir, draftName), "utf8"));
    } catch {
      continue;
    }
    for (const line of draft.lyrics ?? []) {
      lines += 1;
      const en = line.text ?? "";
      const fa = line.translationFa ?? "";
      const ref = { file: `${dir.name}/${song.name}`, id: line.id, en, fa };
      if (want("idioms")) {
        for (const [name, re] of IDIOMS) {
          if (re.test(en)) {
            candidates.idioms.push({ ...ref, match: name });
            break;
          }
        }
      }
      if (want("ff")) {
        for (const [name, enRe, faRe] of FALSE_FRIENDS) {
          if (enRe.test(en) && faRe.test(fa)) {
            candidates.ff.push({ ...ref, match: name });
          }
        }
      }
      if (want("anomaly")) {
        const flags = anomalyChecks(en, fa);
        if (flags.length) candidates.anomaly.push({ ...ref, match: flags.join(",") });
      }
      if (want("register")) {
        const words = registerCheck(fa);
        if (words.length) candidates.register.push({ ...ref, match: words.join(",") });
      }
      if (want("names")) {
        const flags = [];
        for (const tok of line.tokens || []) flags.push(...nameChecks(en, tok));
        if (flags.length) candidates.names.push({ ...ref, match: [...new Set(flags)].join(",") });
      }
      if (want("untranslated")) {
        for (const tok of line.tokens || []) {
          const g = tok.translationFa ?? "";
          const wordish = /[A-Za-z0-9]/.test(tok.surface ?? "");
          if (wordish && g && !/[\u0600-\u06FF]/.test(g)) {
            candidates.untranslated.push({ ...ref, match: `"${tok.surface}" -> "${g}"` });
          }
        }
      }
    }
  }
}

if (asJson) {
  console.log(JSON.stringify(candidates, null, 2));
} else {
  console.log(`lyric lines scanned: ${lines}`);
  for (const [group, items] of Object.entries(candidates)) {
    console.log(`\n== ${group}: ${items.length}`);
    for (const item of items.slice(0, 400)) {
      console.log(`- [${item.file} ${item.id}] ${item.match}`);
      console.log(`    EN: ${item.en}`);
      console.log(`    FA: ${item.fa}`);
    }
    if (items.length > 400) console.log(`  … and ${items.length - 400} more`);
  }
}
