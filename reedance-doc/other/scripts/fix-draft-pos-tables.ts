/**
 * fix.ts — mechanical content fixes for Reedance song drafts (batch 02).
 *
 *   npx tsx .content-review/fix02/fix.ts <file.json> [--write]
 *   npx tsx .content-review/fix02/fix.ts --all <dir> [--write]
 *
 * What it does (validator-driven, scripts/validate-draft.ts):
 *  1. POS retag: cards whose partEn claims a verb but the word never is one
 *     (til/hundred/times/…), and auxiliary contractions tagged "pronoun + verb
 *     contraction". Evidence-based map; only applied when translationEn is the
 *     bare lemma (template card, no gloss of its own).
 *  2. Conjugation tables for every remaining verb-tagged card without tables —
 *     in the tense the song actually uses (DRAFT_GENERATION_GUIDE_FA §8-3):
 *     real forms, Persian readings, per-person Persian meanings, intro quoting
 *     an actual lyric line, principal-parts footer.
 *
 * Never touches lyrics, lexemeIds, questions, or anything else — baseline-safe.
 */
import fs from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------- constants

const VERB_TAG = /\bverb\b/;
const AUX_OR_MODAL = /auxiliary|modal/i;

/** partEn / partFa replacements for cards that are not verbs at all. */
const RETAG: Record<string, [partEn: string, partFa: string]> = {
  til: ["conjunction / preposition", "حرف ربط / حرف اضافه"],
  hundred: ["numeral", "عدد"],
  times: ["noun (plural)", "اسم (جمع)"],
  mine: ["possessive pronoun", "ضمیر ملکی"],
  above: ["preposition / noun", "حرف اضافه / اسم"],
  behind: ["preposition / adverb", "حرف اضافه / قید"],
  while: ["conjunction / noun", "حرف ربط / اسم"],
  signs: ["noun (plural)", "اسم (جمع)"],
  off: ["adverb / preposition", "قید / حرف اضافه"],
  forward: ["adverb / preposition", "قید / حرف اضافه"],
  "ain't": ["auxiliary verb contraction", "ترکیب فعل کمکی"],
};

/** Contractions whose second half is an auxiliary → the studio's own label. */
const AUX_CONTRACTION_BASES = new Set([
  "am", "is", "are", "was", "were", "be", "been",
  "have", "has", "had",
  "do", "does", "did",
  "will", "would", "can", "could", "may", "might", "must", "should",
  // subjects that contract onto auxiliaries: it's, i'm, you're, we've, they'll…
  "i", "you", "we", "they", "it", "he", "she", "that", "what", "who", "there", "here",
]);
function contractionBase(lemma: string): string | null {
  const m = lemma.match(/^(\w+)'(s|t|m|re|ve|ll|d)$/i);
  if (!m) return null;
  return m[1].toLowerCase();
}
function isAuxContraption(lemma: string): boolean {
  const l = lemma.toLowerCase();
  const neg = l.match(/^(\w+)'t$/);
  if (neg) {
    const base = neg[1];
    if (base === "wo" || base === "ca" || base === "sha") return true;
    return AUX_CONTRACTION_BASES.has(base);
  }
  const base = contractionBase(lemma);
  return !!base && AUX_CONTRACTION_BASES.has(base);
}

/** lemma → the root whose forms we conjugate (past/ing cards). */
const ROOT: Record<string, string> = {
  took: "take", fell: "fall", died: "die", sunk: "sink", broke: "break",
  missed: "miss", tried: "try", redefined: "redefine", used: "use",
  held: "hold", paid: "pay", lost: "lose", made: "make", found: "find",
  gave: "give", heard: "hear", kept: "keep", left: "leave", met: "meet",
  ran: "run", said: "say", saw: "see", sold: "sell", sent: "send",
  slept: "sleep", spent: "spend", stood: "stand", taught: "tell",
  understood: "understand", won: "win", wrote: "write", drove: "drive",
  chose: "choose", caught: "catch", built: "build", bought: "buy",
  brought: "bring", began: "begin", forgot: "forget", got: "get",
  went: "go", knew: "know", lent: "lend", read: "read", set: "set",
  cut: "cut", put: "put", hit: "hit", let: "let", shut: "shut",
  spread: "spread", cost: "cost", held2: "hold",
  holding: "hold", leading: "lead", living: "live", loving: "love",
  making: "make", taking: "take", giving: "give", going: "go",
  coming: "come", running: "run", singing: "sing", writing: "write",
  reading: "read", driving: "drive", feeling: "feel", keeping: "keep",
  hoping: "hope", thinking: "think", knowing: "know", working: "work",
  playing: "play", finding: "find", waiting: "wait", watching: "watch",
  missing: "miss", changing: "change", holding2: "hold", smoking: "smoke",
  rolling: "roll", roaring: "roar", dying: "die", trying: "try",
  falling: "fall", breaking: "break", calling: "call", dancing: "dance",
  holdingOn: "hold",
  wanna: "want", gonna: "go", being: "be",
};

/** Irregular principal parts (root → past, pp). */
const IRREG: Record<string, [string, string]> = {
  be: ["was/were", "been"], have: ["had", "had"], do: ["did", "done"],
  go: ["went", "gone"], say: ["said", "said"], get: ["got", "got/gotten"],
  make: ["made", "made"], know: ["knew", "known"], think: ["thought", "thought"],
  take: ["took", "taken"], see: ["saw", "seen"], come: ["came", "come"],
  want: ["wanted", "wanted"], use: ["used", "used"], find: ["found", "found"],
  give: ["gave", "given"], tell: ["told", "told"], work: ["worked", "worked"],
  call: ["called", "called"], try: ["tried", "tried"], ask: ["asked", "asked"],
  need: ["needed", "needed"], feel: ["felt", "felt"], become: ["became", "become"],
  leave: ["left", "left"], put: ["put", "put"], mean: ["meant", "meant"],
  keep: ["kept", "kept"], let: ["let", "let"], begin: ["began", "begun"],
  seem: ["seemed", "seemed"], help: ["helped", "helped"], talk: ["talked", "talked"],
  turn: ["turned", "turned"], start: ["started", "started"], show: ["showed", "shown"],
  hear: ["heard", "heard"], play: ["played", "played"], run: ["ran", "run"],
  move: ["moved", "moved"], live: ["lived", "lived"], believe: ["believed", "believed"],
  hold: ["held", "held"], bring: ["brought", "brought"], happen: ["happened", "happened"],
  write: ["wrote", "written"], provide: ["provided", "provided"], sit: ["sat", "sat"],
  stand: ["stood", "stood"], lose: ["lost", "lost"], pay: ["paid", "paid"],
  meet: ["met", "met"], include: ["included", "included"], continue: ["continued", "continued"],
  set: ["set", "set"], learn: ["learned", "learned"], change: ["changed", "changed"],
  lead: ["led", "led"], understand: ["understood", "understood"], watch: ["watched", "watched"],
  stop: ["stopped", "stopped"], create: ["created", "created"], speak: ["spoke", "spoken"],
  read: ["read", "read"], allow: ["allowed", "allowed"], add: ["added", "added"],
  spend: ["spent", "spent"], grow: ["grew", "grown"], open: ["opened", "opened"],
  walk: ["walked", "walked"], win: ["won", "won"], offer: ["offered", "offered"],
  remember: ["remembered", "remembered"], love: ["loved", "loved"], consider: ["considered", "considered"],
  appear: ["appeared", "appeared"], buy: ["bought", "bought"], wait: ["waited", "waited"],
  serve: ["served", "served"], die: ["died", "died"], send: ["sent", "sent"],
  expect: ["expected", "expected"], build: ["built", "built"], stay: ["stayed", "stayed"],
  fall: ["fell", "fallen"], cut: ["cut", "cut"], reach: ["reached", "reached"],
  kill: ["killed", "killed"], remain: ["remained", "remained"], suggest: ["suggested", "suggested"],
  raise: ["raised", "raised"], pass: ["passed", "passed"], sell: ["sold", "sold"],
  require: ["required", "required"], report: ["reported", "reported"], decide: ["decided", "decided"],
  pull: ["pulled", "pulled"], return: ["returned", "returned"], explain: ["explained", "explained"],
  hope: ["hoped", "hoped"], develop: ["developed", "developed"], carry: ["carried", "carried"],
  break: ["broke", "broken"], receive: ["received", "received"], agree: ["agreed", "agreed"],
  support: ["supported", "supported"], hit: ["hit", "hit"], produce: ["produced", "produced"],
  eat: ["ate", "eaten"], teach: ["taught", "taught"], catch: ["caught", "caught"],
  draw: ["drew", "drawn"], fly: ["flew", "flown"], forget: ["forgot", "forgotten"],
  drink: ["drank", "drunk"], sing: ["sang", "sung"], sink: ["sunk", "sunk"],
  sleep: ["slept", "slept"], drive: ["drove", "driven"], ride: ["rode", "ridden"],
  rise: ["rose", "risen"], choose: ["chose", "chosen"], hide: ["hid", "hidden"],
  lie: ["lay", "lain"], hang: ["hung", "hung"], lay: ["laid", "laid"],
  seek: ["sought", "sought"], fight: ["fought", "fought"], freeze: ["froze", "frozen"],
  forget2: ["forgot", "forgotten"], throw: ["threw", "thrown"], wear: ["wore", "worn"],
  tear: ["tore", "torn"], shine: ["shone", "shone"], wake: ["woke", "woken"],
  mistake: ["mistook", "mistaken"], undertake: ["undertook", "undertaken"],
};

/** Persian present stems for the most common infinitives (first sense). */
const FA_PRESENT_STEM: Record<string, string> = {
  "کردن": "کن", "شدن": "شو", "داشتن": "دار", "بودن": "هست", "دانستن": "دان",
  "رفتن": "رو", "آمدن": "آ", "خواستن": "خواه", "توانستن": "توان",
  "دیدن": "بین", "گفتن": "گو", "خوردن": "خور", "نوشتن": "نویس",
  "فهمیدن": "فهم", "گرفتن": "گیر", "دادن": "ده", "رساندن": "رسون",
  "کشیدن": "کش", "بستن": "بند", "نشستن": "نشین", "ایستادن": "ایست",
  "مردن": "میر", "خندیدن": "خند", "دویدن": "دو", "نشاندن": "نشون",
  "خوابیدن": "خواب", "گشودن": "گشا", "انداختن": "انداز",
  "پریدن": "پر", "دواندن": "دون", "ماندن": "مون", "توانستن ": "توان",
  "خواستن ": "خواه", "کندن": "کن", "بافتن": "باف", "ساختن": "ساز",
  "شناختن": "شناس", "پوشیدن": "پوش", "دوست داشتن": "دوست دار",
  "نگه داشتن": "نگه دار", "گم کردن": "گم کن", "بیدار شدن": "بیدار شو",
  "عوض کردن": "عوض کن", "تمام کردن": "تمام کن", "شروع کردن": "شروع کن",
  "ادامه دادن": "ادامه ده", "فهمیدن ": "فهم",
};

const PERSON_FA = ["من", "تو", "او", "ما", "شما", "اونا"];
const PERSON_EN = ["I", "you", "he/she/it", "we", "you (plural)", "they"];

/** Persian infinitive per root — template cards for past/ing lemmas carry a
 *  past-tense meaning («گرفت»), so faPast needs the real infinitive. */
const ROOT_FA: Record<string, string> = {
  take: "گرفتن", fall: "افتادن", die: "مردن", sink: "غرق شدن", break: "شکستن",
  miss: "از دست دادن", try: "تلاش کردن", redefine: "بازتعریف کردن", use: "استفاده کردن",
  hold: "نگه داشتن", pay: "پرداخت کردن", lose: "از دست دادن", make: "ساختن",
  find: "پیدا کردن", give: "دادن", hear: "شنیدن", keep: "نگه داشتن", leave: "ترک کردن",
  meet: "ملاقات کردن", run: "دویدن", say: "گفتن", see: "دیدن", sell: "فروختن",
  send: "فرستادن", sleep: "خوابیدن", spend: "صرف کردن", stand: "ایستادن", teach: "آموزش دادن",
  understand: "فهمیدن", win: "بردن", write: "نوشتن", drive: "راندن", choose: "انتخاب کردن",
  catch: "گرفتن", build: "ساختن", buy: "خریدن", bring: "آوردن", begin: "شروع کردن",
  forget: "فراموش کردن", get: "گرفتن", go: "رفتن", know: "دانستن", lend: "قرض دادن",
  read: "خواندن", set: "تنظیم کردن", cut: "بریدن", put: "گذاشتن", hit: "زدن",
  let: "اجازه دادن", shut: "بستن", spread: "پخش کردن", cost: "هزینه داشتن",
  have: "داشتن", be: "بودن", do: "کردن", love: "دوست داشتن", live: "زندگی کردن",
  play: "بازی کردن", kiss: "بوسیدن", back: "پشتیبانی کردن", work: "کار کردن",
  place: "قرار دادن", tell: "گفتن", make2: "ساختن", hope: "امید داشتن", think: "اندیشیدن",
  help: "کمک کردن", change: "عوض کردن", mark: "نشانه گذارتن", sign: "امضا کردن",
  miss2: "دلتنگ شدن", try2: "تلاش کردن", lead: "رهبری کردن", call: "تماس گرفتن",
  want: "خواستن", need: "نیاز داشتن", feel: "احساس کردن", look: "نگاه کردن",
  start: "شروع کردن", stop: "متوقف شدن", turn: "چرخیدن", open: "باز کردن",
  close: "بستن", come: "آمدن", get2: "گرفتن", hear2: "شنیدن", sing: "خواندن",
  drive2: "راندن", break2: "شکستن", bring2: "آوردن", begin2: "شروع کردن",
  pay2: "پرداخت کردن", lose2: "باختن", meet2: "ملاقات", leave2: "ترک",
  stand2: "ایستادن", teach2: "آموزش", catch2: "گرفتن", choose2: "انتخاب",
  drink: "نوشیدن", eat: "خوردن", sleep2: "خواب", speak: "صحبت کردن",
  build2: "ساختن", send2: "فرستادن", spend2: "خرج کردن", grow: "رشد کردن",
  win2: "پیروزی", fight: "جنگیدن", throw: "پرتاب کردن", wear: "پوشیدن",
  wake: "بیدار شدن", sit: "نشستن", put2: "گذاشتن", cut2: "برش",
  become: "شدن", mean: "به معنی بودن", seem: "به نظر رسیدن", talk: "صحبت کردن",
  show: "نشان دادن", move: "حرکت کردن", believe: "باور کردن", happen: "اتفاق افتادن",
  provide: "فراهم کردن", continue: "ادامه دادن", include: "شامل شدن", learn: "یاد گرفتن",
  create: "ایجاد کردن", allow: "اجازه دادن", add: "افزودن", offer: "پیشنهاد دادن",
  remember: "به یاد آوردن", consider: "در نظر گرفتن", appear: "ظاهر شدن",
  serve: "سرو کردن", expect: "انتظار داشتن", remain: "باقی ماندن", suggest: "پیشنهاد کردن",
  raise: "بالا بردن", pass: "قبول شدن", require: "نیازمند بودن", report: "گزارش دادن",
  decide: "تصمیم گرفتن", pull: "کشیدن", return: "بازگشتن", explain: "توضیح دادن",
  develop: "توسعه دادن", carry: "حمل کردن", receive: "دریافت کردن", agree: "موافقت کردن",
  support: "حمایت کردن", produce: "تولید کردن", wait: "صبر کردن", turn2: "چرخش",
  stop2: "توقف", walk: "قدم زدن", create2: "خلق", speak2: "گفتن", add2: "اضافه",
  reach: "رسیدن", kill: "کشتن", raise2: "بلند کردن", pass2: "عبور کردن",
  sell2: "فروش", require2: "لازم داشتن", pull2: "کشش", return2: "برگشت",
  explain2: "شرح", hope2: "امید", develop2: "پرورش", carry2: "حمل",
  receive2: "قبول", agree2: "رضایت", support2: "پشتیبانی", hit2: "ضربه",
  produce2: "محصول", eat2: "طعام", teach3: "تدریس", catch3: "دام",
  draw: "کشیدن", fly: "پرواز کردن", freeze: "یخ زدتن", throw2: "پرتاب",
  tear: "پاره کردن", shine: "درخشیدن", wake2: "بیداری", sit2: "نشست",
  seek: "جستجو کردن", fight2: "مبارزه", mistake: "اشتباه کردن", hang: "آویزان شدن",
  lay: "قرار دادن", lay2: "گذاشتن", ride: "سوار شدن", rise: "بالا رفتن",
  hide: "پنهان شدن", lie: "دراز کشیدن", wear2: "پوشیدن", wear3: "استفاده کردن",
};

/** Clean Persian readings for roots (template faReading fields mix Latin and
 *  Persian script, e.g. "tاُk" — unusable). */
const ROOT_READING: Record<string, string> = {
  have: "هاو", love: "لاو", live: "لیو", play: "پلِی", find: "فایند", take: "تِیک",
  kiss: "کیس", back: "بَک", work: "وورک", place: "پلِیس", tell: "تِل", keep: "کیپ",
  make: "مِیک", hope: "هوپ", think: "سینک", know: "نو", help: "هِلپ", change: "چِینج",
  mark: "مارک", read: "رِید", set: "سِت", sign: "ساین", miss: "میس", try: "ترای",
  die: "دای", fall: "فُل", sink: "سینک", hold: "هوولد", lead: "لید", call: "کُل",
  want: "وانت", need: "نید", feel: "فیل", look: "لوک", start: "ستارت", stop: "ستاپ",
  turn: "تِرن", open: "اوپِن", close: "کلوز", give: "گیو", go: "گو", come: "کام",
  say: "سِی", get: "گِت", see: "سی", hear: "هیر", run: "رَن", sing: "سینگ",
  write: "رایت", drive: "درایو", break: "برِیک", buy: "بای", bring: "برینگ",
  begin: "بیگِن", forget: "فورگِت", pay: "پِی", lose: "لوز", meet: "میت",
  leave: "لیو", stand: "ستَند", understand: "اندرستَند", teach: "تیچ", catch: "کَچ",
  choose: "چوز", drink: "درینک", eat: "ایت", sleep: "سلیپ", speak: "سپیک",
  build: "بیلد", send: "سِند", spend: "سپِند", grow: "گرو", win: "وین",
  fight: "فایت", throw: "سرو", wear: "وِر", wake: "وِیک", sit: "سیت", put: "پوت",
  cut: "کَت", let: "لِت", hit: "هیت", shut: "شَت", spread: "سپرِد", cost: "کاست",
  become: "بیکَم", mean: "مین", seem: "سیم", talk: "توک", show: "شو", move: "موف",
  believe: "بیلیو", happen: "هَپِن", provide: "پروواید", continue: "کانتینیو",
  include: "اینکلود", learn: "لِرن", create: "کریِیت", allow: "اَلاو", add: "اَد",
  offer: "آفِر", remember: "ریمِمبر", consider: "کانسیدِر", appear: "اَپیر",
  serve: "سِرو", expect: "اکسپِکت", remain: "ریمِین", suggest: "سَجِست",
  raise: "رِیز", pass: "پَس", require: "ریکوایِر", report: "ریپورت",
  decide: "دیساید", pull: "پول", return: "ریتِرن", explain: "اکسپلِین",
  develop: "دیوِلِپ", carry: "کَری", receive: "ریسیو", agree: "اگری",
  support: "سَپورت", produce: "پرادیوس", wait: "وِیت", walk: "ووک",
  reach: "ریچ", kill: "کیل", draw: "درُ", fly: "فلای", freeze: "فریز",
  tear: "تیر", shine: "شاین", seek: "سیک", hang: "هَنگ", lay: "لِی",
  ride: "راید", rise: "رایز", hide: "هاید", lie: "لای", be: "بی", do: "دو",
  redefine: "ری‌دیفاین", use: "یوز", redefine2: "ری‌دیفاین",
};

/** Readings for irregular / suppletive forms that cannot be derived. */
const FORM_READING: Record<string, string> = {
  took: "توک", went: "وِنت", knew: "نیو", saw: "سو", made: "مِید", found: "فاند",
  gave: "گِیو", told: "توُلد", thought: "سوت", felt: "فِلت", became: "بیکَمت",
  left: "لِفت", met: "مِت", ran: "رَن", said: "سِد", sold: "سوُلد", sent: "سِنت",
  slept: "سلِپت", spent: "سپِنت", stood: "ستود", won: "وَن", wrote: "روُت",
  drove: "دروُو", chose: "چوز", caught: "کاوت", built: "بیلت", bought: "باوت",
  brought: "براوت", began: "بیگَن", begun: "بیگَن", forgot: "فورگات", got: "گات",
  gone: "گان", had: "هَد", did: "دید", done: "دان", was: "وُز", were: "وِر",
  been: "بین", ate: "ایت", eaten: "ایتِن", drank: "درَنک", drunk: "درَنک",
  sung: "سَنگ", sang: "سَنگ", sunk: "سَنک", rode: "روُد", ridden: "ریدِن",
  rose: "روُز", risen: "ریزِن", hid: "هید", hidden: "هیدِن", worn: "وُرن",
  tore: "توُر", torn: "توُرن", shook: "شوک", shaken: "شیکِن", swore: "سوُر",
  sworn: "سوُرن", swam: "سواَم", swum: "سواَم", flew: "فلیو", flown: "فلون",
  froze: "فروُز", frozen: "فروزن", grew: "گریو", grown: "گرون", knew2: "نیو",
  lay2: "لی", lain: "لین", led: "لِد", held: "هِلд", kept: "کِپت", lent: "لِنت",
  read2: "رِد", sat: "سَت", shot: "شات", shut2: "شَت", hit2: "هیت",
  let2: "لِت", cut2: "کَت", put2: "پوت", cost2: "کاست", spread2: "سپرِد",
  sought: "سووت", fought: "فووت", bought2: "باوت", caught2: "کاوت",
  taught: "تووت", brought2: "براوت", caught3: "کاوت",
  "i'm": "آی اَم", "it's": "اِتس",
  heard: "هیرد", meant: "مِنت", paid: "پِید", lost: "لاست",
  has: "هاز", had: "هاَد", does: "دَز", says: "سِز", is: "ایز",
  understood: "اندرستود", broke: "بروک", broken: "بروکِن", chosen: "چوزِن",
  forgotten: "فورگاتِن", given: "گیوِن", taken: "تیکِن", written: "ریتِن",
  driven: "دریوِن", spoken: "سپوکِن", known: "نوُن", stole: "ستول",
  wore: "وُر",
};

// ------------------------------------------------------------ conjugation

function sForm(base: string): string {
  if (base === "have") return "has";
  if (base === "do") return "does";
  if (base === "go") return "goes";
  if (/[^aeiou]y$/.test(base)) return base.slice(0, -1) + "ies";
  if (/(s|sh|ch|x|z|o)$/.test(base)) return base + "es";
  return base + "s";
}

const DOUBLING = new Set([
  "stop", "drop", "plan", "chat", "fit", "hit", "ship", "grab", "hug",
  "occur", "permit", "prefer", "submit", "control", "begin", "forget",
  "regret", "commit", "admit", "propose", "expose",
]);
function edForm(root: string): string {
  if (IRREG[root]) return IRREG[root][0];
  if (/e$/.test(root)) return root + "d";
  if (/[^aeiou]y$/.test(root)) return root.slice(0, -1) + "ied";
  if (DOUBLING.has(root) && root.length >= 3 && !/(ll|ss|ff|zz)$/.test(root)) return root + root.slice(-1) + "ed";
  return root + "ed";
}
function ppForm(root: string): string {
  if (IRREG[root]) return IRREG[root][1];
  return edForm(root);
}
function ingForm(root: string): string {
  if (/ie$/.test(root)) return root.slice(0, -2) + "ying";
  if (/e$/.test(root) && !/(ee|oe|ye)$/.test(root)) return root.slice(0, -1) + "ing";
  if (DOUBLING.has(root) && root.length >= 3 && !/(ll|ss|ff|zz)$/.test(root)) return root + root.slice(-1) + "ing";
  return root + "ing";
}

const PERSIAN_RE = /^[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u064B-\u065F\u0670\u06D6-\u06ED\u0640\s]+$/;
function cleanPersian(s: string | undefined): boolean {
  return !!s && PERSIAN_RE.test(s.trim());
}

/** Persian reading of an English form: exact-form map → derived from the
 *  root's clean reading → the card's own faReading if it is Persian script. */
function readingOf(cardReading: string | undefined, form: string, root: string, kind: "base" | "s" | "past" | "ing" | "aux"): string {
  if (kind === "aux") {
    const auxReading: Record<string, string> = { am: "اَم", is: "ایز", are: "آر", have: "هاو", has: "هاز", had: "هاَد" };
    if (auxReading[form]) return auxReading[form];
  }
  if (FORM_READING[form]) return FORM_READING[form];
  const rootReading = ROOT_READING[root] ?? (cleanPersian(cardReading) && form === root ? (cardReading as string).trim() : undefined);
  const base = rootReading ?? (cleanPersian(cardReading) ? (cardReading as string).trim() : "");
  if (!base) return translit(form === root ? root : form);
  if (kind === "base") return base;
  if (kind === "s") {
    const stem = root.replace(/e$/, "");
    if (form.endsWith("es") && /(s|x|z|ch|sh)$/.test(stem)) return base + "ِز"; // misses → میسِز
    const voiced = /[aeiouywlmnrvzjbdg]$/.test(stem);
    return base + (voiced ? "ز" : "س");
  }
  if (kind === "past") {
    if (/[td]$/.test(base)) return base + "ِد";
    if (/[پچژکگ]$/.test(base)) return base + "ت";
    return base + "د";
  }
  return base + "ینگ";
}

/** The Persian infinitive a table should conjugate: the card's own sense
 *  first (past cards carry past meanings like «گرفت» → «گرفتن»), then the
 *  hand-authored root map. */
function infinitiveFor(lemma: string, root: string, transFa: string | undefined): string {
  const first = firstSense(transFa);
  if (first && first.endsWith("ن") && first.length >= 3) return first;
  if (first && first.length >= 3 && /(ت|د|ش|م|ی|ک|گ)$/.test(first.split(/\s+/).pop() ?? "")) return first + "ن"; // گرفت → گرفتن
  const l = lemma.toLowerCase();
  if (ROOT_FA[l]) return ROOT_FA[l];
  if (ROOT_FA[root]) return ROOT_FA[root];
  return first;
}

/** First sense of translationFa (cards may list several, split by «،». */
function firstSense(t: string | undefined): string {
  if (!t) return "";
  return t.split(/[،,]/)[0].trim();
}

/** Past-tense Persian conjugation of an infinitive: کردن → کردم/کردی/… */
function faPast(infinitive: string): string[] | null {
  const word = infinitive.trim();
  if (!word || !word.endsWith("ن") || word.length < 3) return null;
  const stem = word.slice(0, -1); // کردن → کر
  return [stem + "م", stem + "ی", stem, stem + "یم", stem + "ید", stem + "ند"];
}

/** Verbs whose present tense has no می‌ (داشتن: دارم، نه می‌دارم). */
const NO_MI = new Set(["داشتن"]);

/** Present-tense Persian conjugation when the stem is known: می‌کنم/… */
function faPresent(infinitive: string): string[] | null {
  const key = infinitive.trim();
  const stem = FA_PRESENT_STEM[key];
  if (!stem) return null;
  if (NO_MI.has(key)) return [`${stem}م`, `${stem}ی`, `${stem}د`, `${stem}یم`, `${stem}ید`, `${stem}ند`];
  return [
    `می‌${stem}م`, `می‌${stem}ی`, `می‌${stem}د`,
    `می‌${stem}یم`, `می‌${stem}ید`, `می‌${stem}ند`,
  ];
}

function faFallback(infinitive: string): string[] {
  const sense = infinitive || "این معنی";
  return PERSON_FA.map((p) => `${sense}، مطابق شخص ${p}`);
}

// --------------------------------------------------- POS decision data

/** Base verbs we can conjugate (song vocabulary across batch 02). */
const KNOWN_VERBS = new Set(`
act aim answer daydream arrive ask attack attempt avoid bake balance ban band? beat believe belong bend bet bind bite blame bless blow board boil bomb book boss bounce bow breathe build burn buy calculate capture carry catch cause? challenge? change charge chase chat check cheer choose claim clean climb close coach collapse collect combine compare complain complete concern confess confirm confuse connect consider control convert convince cook copy correct count cover crack crash cross cry cure dance deal debate declare defeat defend delay demand depend describe deserve destroy determine develop dial differ dig direct disappear discuss dismiss display disturb dive divide doubt dream dress drink drive drop dry earn edit elect embrace employ enable encourage end? engage ensure escape establish evaluate examine exceed exchange excite excuse exercise exist expect experience explain explode export express extend face fade fail fasten? fear? feed feel fight fill film? finish fit fix flip? flow fly focus follow force form? found? frame free freeze frighten? gather glow go grant grieve? guard guess guide handle happen harm heal hear heat? help hide hire? hit hope hunt? hurry? hurt identify ignore illustrate imagine impress improve include indicate influence inform inject? injure? install? involve judge? join? knock label? lack? land? laugh launch? lay lead lean lend lie light like limit? listen live lock look lose love lower? make manage? mark marry? matter mean measure meet melt? mention? mind? miss mix? monitor? motivate? murder? need notice occur offer? open order? own pack? paint park pass perform? permit? pick picture pin plan? plant? please? point? polish? pour practice? praise? pray predict? prefer? press? pretend? prevent? promise? promote? protect? prove? pull punch? push question? rage? rain? raise? reach realize? recall? receive? recognize? record? reduce? refuse? regret? relax? release? rely? remain? remember? remind? remove? rent? repair? repeat? replace? reply report require? rescue? resist? respect? rest? result? retire? reveal? reward? ride ring? rise roll rot? rule? run sail save? scan? scare? scatter? search? seat? seem sense? separate? serve settle? shape? share? shed? shine shoot? shop? shout? show sign sing sink sit sleep slide? slip? smell smile smoke solve? sound? sow? speak specify? spill? split? spoil? spread stare? start state? stay steal stick? store? strength? stress? stretch? strike? struggle? study? submit? succeed? suffer? suggest? supply? support? suppose? surround survive? suspend? swear sweep? swim switch? talk taste tell tend? thank? threaten? throw tie? touch trade? transfer? travel? treat? trick? try turn twist? understand unlock? upset? use validate? visit vote? wait walk want warn? waste watch wave? wear welcome? whisper? win wind? wish wonder? work worry? wrap? yell? yield? argue move grow reload leave keep read need serve settle shape share shine sleep slide smile smoke sound speak spend stand start state stay steal stick stop store stress stretch strike study suffer supply suppose surround survive swear swim switch talk taste tell tend thank threaten throw touch trade travel treat trick turn twist understand use validate visit vote wait walk want waste watch wave wear welcome whisper win wind work worry wrap yell yield?
`.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/\?$/, "")));

/** Words that are never verbs — unambiguous template/song junk tags. */
const NEVER_VERB: Record<string, [partEn: string, partFa: string]> = {
  // pronouns / determiners
  most: ["determiner / adverb", "تعیین‌کننده / قید"], much: ["determiner / adverb", "تعیین‌کننده / قید"],
  both: ["determiner / pronoun", "تعیین‌کننده / ضمیر"], else: ["adverb", "قید"],
  everyone: ["indefinite pronoun", "ضمیر نامعین"], everything: ["indefinite pronoun", "ضمیر نامعین"],
  everybody: ["indefinite pronoun", "ضمیر نامعین"], someone: ["indefinite pronoun", "ضمیر نامعین"],
  something: ["indefinite pronoun", "ضمیر نامعین"], somebody: ["indefinite pronoun", "ضمیر نامعین"],
  anyone: ["indefinite pronoun", "ضمیر نامعین"], anything: ["indefinite pronoun", "ضمیر نامعین"],
  nobody: ["indefinite pronoun", "ضمیر نامعین"], myself: ["reflexive pronoun", "ضمیر بازتابی"],
  ourselves: ["reflexive pronoun", "ضمیر بازتابی"], others: ["indefinite pronoun", "ضمیر نامعین"],
  another: ["determiner / pronoun", "تعیین‌کننده / ضمیر"], whatever: ["determiner / pronoun", "تعیین‌کننده / ضمیر"],
  wherever: ["adverb", "قید"], whoever: ["pronoun", "ضمیر"],
  // prepositions / conjunctions
  after: ["preposition / conjunction", "حرف اضافه / حرف ربط"],
  until: ["preposition / conjunction", "حرف اضافه / حرف ربط"],
  upon: ["preposition", "حرف اضافه"], without: ["preposition / adverb", "حرف اضافه / قید"],
  onto: ["preposition", "حرف اضافه"], below: ["preposition / adverb", "حرف اضافه / قید"],
  between: ["preposition", "حرف اضافه"], beyond: ["preposition / adverb", "حرف اضافه / قید"],
  along: ["preposition / adverb", "حرف اضافه / قید"], although: ["conjunction", "حرف ربط"],
  since: ["preposition / conjunction", "حرف اضافه / حرف ربط"], till: ["preposition / conjunction", "حرف اضافه / حرف ربط"],
  until2: ["preposition", "حرف اضافه"], whereas: ["conjunction", "حرف ربط"],
  // adverbs / interjections
  anyway: ["adverb", "قید"], kinda: ["adverb (informal)", "قید (محاوره‌ای)"],
  alright: ["adjective / interjection", "صفت / حرف ندا"], okay: ["interjection / adjective", "حرف ندا / صفت"],
  alas: ["interjection", "حرف ندا"], whoa: ["interjection", "حرف ندا"],
  forever: ["adverb", "قید"], halfway: ["adverb / adjective", "قید / صفت"],
  straight: ["adjective / adverb", "صفت / قید"], onward: ["adverb", "قید"],
  // comparatives / superlatives (adjectives)
  happier: ["adjective (comparative)", "صفت (م 비교ی)"], happiest: ["adjective (superlative)", "صفت (مبالغه‌ای)"],
  darker: ["adjective (comparative)", "صفت (م 비교ی)"], darkest: ["adjective (superlative)", "صفت (مبالغه‌ای)"],
  brighter: ["adjective (comparative)", "صفت (م 비교ی)"], closest: ["adjective (superlative)", "صفت (مبالغه‌ای)"],
  closer: ["adjective (comparative)", "صفت (م 비교ی)"], smallest: ["adjective (superlative)", "صفت (مبالغه‌ای)"],
  higher: ["adjective (comparative)", "صفت (م 비교ی)"], wider: ["adjective (comparative)", "صفت (م 비교ی)"],
  greater: ["adjective (comparative)", "صفت (م 비교ی)"], stronger: ["adjective (comparative)", "صفت (م 비교ی)"],
  better: ["adjective (comparative)", "صفت (م 비교ی)"], best: ["adjective (superlative)", "صفت (مبالغه‌ای)"],
  // plain adjectives
  awake: ["adjective", "صفت"], balanced: ["adjective", "صفت"], auburn: ["adjective", "صفت"],
  empty: ["adjective", "صفت"], handmade: ["adjective", "صفت"], merry: ["adjective", "صفت"],
  overwhelming: ["adjective", "صفت"], troubled: ["adjective", "صفت"], incomplete: ["adjective", "صفت"],
  complicated: ["adjective", "صفت"], confined: ["adjective", "صفت"], distorted: ["adjective", "صفت"],
  porcelain: ["adjective / noun", "صفت / اسم"], grey: ["adjective", "صفت"],
  // proper nouns
  galway: ["proper noun", "اسم خاص"], tenerife: ["proper noun", "اسم خاص"],
  lego: ["proper noun", "اسم خاص"], beth: ["proper noun", "اسم خاص"],
  carrickfergus: ["proper noun", "اسم خاص"], capella: ["proper noun", "اسم خاص"],
  arthur: ["proper noun", "اسم خاص"], christmas: ["proper noun / noun", "اسم خاص / اسم"],
  december: ["proper noun / noun", "اسم خاص / اسم"], english: ["proper noun / adjective", "اسم خاص / صفت"],
  ambaraan: ["proper noun", "اسم خاص"], banaaye: ["proper noun", "اسم خاص"],
  badlaan: ["proper noun", "اسم خاص"], chaandni: ["proper noun", "اسم خاص"],
  cham: ["proper noun", "اسم خاص"], chamkaaye: ["proper noun", "اسم خاص"],
  chamke: ["proper noun", "اسم خاص"], chhadaaye: ["proper noun", "اسم خاص"],
  dhanak: ["proper noun", "اسم خاص"], jaaye: ["proper noun", "اسم خاص"],
  sitare: ["proper noun", "اسم خاص"], wargi: ["proper noun", "اسم خاص"],
  lumiere: ["proper noun", "اسم خاص"], motherland: ["noun", "اسم"],
  closure: ["noun", "اسم"], gasoline: ["noun", "اسم"], afterparty: ["noun", "اسم"],
  // clear nouns (never verbs)
  bedroom: ["noun", "اسم"], blade: ["noun", "اسم"], blood: ["noun", "اسم"],
  blues: ["noun (plural)", "اسم (جمع)"], braces: ["noun (plural)", "اسم (جمع)"],
  breakfast: ["noun", "اسم"], breeze: ["noun", "اسم"], brothers: ["noun (plural)", "اسم (جمع)"],
  candlestick: ["noun", "اسم"], childhood: ["noun", "اسم"], cigarette: ["noun", "اسم"],
  cliff: ["noun", "اسم"], clothes: ["noun (plural)", "اسم (جمع)"], clue: ["noun", "اسم"],
  coats: ["noun (plural)", "اسم (جمع)"], code: ["noun", "اسم"], colours: ["noun (plural)", "اسم (جمع)"],
  conversations: ["noun (plural)", "اسم (جمع)"], corner: ["noun", "اسم"], couple: ["noun", "اسم"],
  curtains: ["noun (plural)", "اسم (جمع)"],
  demons: ["noun (plural)", "اسم (جمع)"], dots: ["noun (plural)", "اسم (جمع)"],
  dust: ["noun", "اسم"], embers: ["noun (plural)", "اسم (جمع)"], enemy: ["noun", "اسم"],
  energy: ["noun", "اسم"], english2: ["noun", "اسم"], fingertips: ["noun (plural)", "اسم (جمع)"],
  flames: ["noun (plural)", "اسم (جمع)"], flower: ["noun", "اسم"], furnace: ["noun", "اسم"],
  grams: ["noun (plural)", "اسم (جمع)"], grip: ["noun", "اسم"], halls: ["noun (plural)", "اسم (جمع)"],
  hearts: ["noun (plural)", "اسم (جمع)"], hotel: ["noun", "اسم"], ideas: ["noun (plural)", "اسم (جمع)"],
  inch: ["noun", "اسم"], kitchen: ["noun", "اسم"], knife: ["noun", "اسم"], lady: ["noun", "اسم"],
  lights: ["noun (plural)", "اسم (جمع)"], logs: ["noun (plural)", "اسم (جمع)"],
  messages: ["noun (plural)", "اسم (جمع)"], miles: ["noun (plural)", "اسم (جمع)"],
  million: ["numeral / noun", "عدد / اسم"], mist: ["noun", "اسم"], mistletoe: ["noun", "اسم"],
  month: ["noun", "اسم"], nights: ["noun (plural)", "اسم (جمع)"], numbers: ["noun (plural)", "اسم (جمع)"],
  pages: ["noun (plural)", "اسم (جمع)"],
  pastries: ["noun (plural)", "اسم (جمع)"], peak: ["noun", "اسم"], pieces: ["noun (plural)", "اسم (جمع)"],
  roads: ["noun (plural)", "اسم (جمع)"], roses: ["noun (plural)", "اسم (جمع)"],
  rucksack: ["noun", "اسم"], scars: ["noun (plural)", "اسم (جمع)"], sheets: ["noun (plural)", "اسم (جمع)"],
  shoulders: ["noun (plural)", "اسم (جمع)"], silhouettes: ["noun (plural)", "اسم (جمع)"],
  sis: ["noun (informal)", "اسم (محاوره‌ای)"], snow: ["noun", "اسم"], souls: ["noun (plural)", "اسم (جمع)"],
  space: ["noun", "اسم"], tone: ["noun", "اسم"], toe: ["noun", "اسم"], toast: ["noun", "اسم"],
  waist: ["noun", "اسم"], week: ["noun", "اسم"], weight: ["noun", "اسم"], alcohol: ["noun", "اسم"],
  air: ["noun", "اسم"], answers: ["noun (plural)", "اسم (جمع)"], arms: ["noun (plural)", "اسم (جمع)"],
  beats: ["noun (plural)", "اسم (جمع)"], bodies: ["noun (plural)", "اسم (جمع)"],
  causes: ["noun (plural)", "اسم (جمع)"], dates: ["noun (plural)", "اسم (جمع)"],
  days: ["noun (plural)", "اسم (جمع)"], dreams: ["noun (plural)", "اسم (جمع)"],
  drinks: ["noun (plural)", "اسم (جمع)"], faces: ["noun (plural)", "اسم (جمع)"],
  fears: ["noun (plural)", "اسم (جمع)"], ideas2: ["noun (plural)", "اسم (جمع)"],
  lights2: ["noun (plural)", "اسم (جمع)"], meanings: ["noun (plural)", "اسم (جمع)"],
  nights2: ["noun (plural)", "اسم (جمع)"], papers: ["noun (plural)", "اسم (جمع)"],
  replies: ["noun (plural)", "اسم (جمع)"], roads2: ["noun (plural)", "اسم (جمع)"],
  songs: ["noun (plural)", "اسم (جمع)"], thoughts: ["noun (plural)", "اسم (جمع)"],
  things: ["noun (plural)", "اسم (جمع)"] , thousands: ["noun (plural)", "اسم (جمع)"],
};

/** Modal verbs (already excluded by the validator when tagged modal — but the
 *  template sometimes tags them plain "verb"). */
const MODAL_WORDS = new Set(["may", "should", "can", "will", "might", "must", "could", "would", "shall"]);

/** Crude English→Persian transliteration for readings with no other source. */
const TRANSLIT: Record<string, string> = {
  a: "اَ", b: "ب", c: "ک", d: "د", e: "ِ", f: "ف", g: "گ", h: "ه", i: "ی",
  j: "ج", k: "ک", l: "ل", m: "م", n: "ن", o: "اُ", p: "پ", q: "ک", r: "ر",
  s: "س", t: "ت", u: "اُ", v: "و", w: "و", x: "کس", y: "ی", z: "ز",
};
function translit(word: string): string {
  let out = "";
  const w = word.toLowerCase();
  for (let i = 0; i < w.length; i++) {
    const ch = w[i];
    if (ch === "s" && w[i + 1] === "h") { out += "ش"; i++; continue; }
    if (ch === "c" && w[i + 1] === "h") { out += "چ"; i++; continue; }
    if (ch === "t" && w[i + 1] === "h") { out += "ث"; i++; continue; }
    if (ch === "p" && w[i + 1] === "h") { out += "ف"; i++; continue; }
    if (ch === "e" && w[i + 1] === "e") { out += "ی"; i++; continue; }
    if (ch === "o" && w[i + 1] === "o") { out += "او"; i++; continue; }
    if (ch === "a" && w[i + 1] === "i") { out += "ای"; i++; continue; }
    if (ch === "o" && w[i + 1] === "u") { out += "او"; i++; continue; }
    out += TRANSLIT[ch] ?? (/[a-z]/.test(ch) ? "" : ch);
  }
  return out || word;
}

/** True root of a possibly inflected lemma (asked → ask, comes → come, …). */
function deriveRoot(lemma: string): string | null {
  const l = lemma.toLowerCase().replace(/\u2019/g, "'");
  if (ROOT[l]) return ROOT[l];
  if (KNOWN_VERBS.has(l)) return l;
  for (const [root, [p, pp]] of Object.entries(IRREG)) {
    if ([...p.split("/"), ...pp.split("/")].includes(l)) return root;
  }
  const cands: string[] = [];
  const push = (c: string): void => { if (c && c.length > 1 && !cands.includes(c)) cands.push(c); };
  if (/'s$/.test(l)) push(l.slice(0, -2));
  if (/ying$/.test(l)) push(l.slice(0, -4) + "ie");
  if (/ied$/.test(l)) push(l.slice(0, -3) + "y");
  if (/ies$/.test(l)) push(l.slice(0, -3) + "y");
  if (/(in)($|')/.test(l)) {
    const x = l.replace(/'$/, "").replace(/in$/, "");
    push(x); push(x + "e");
    if (/(..)\1$/.test(x)) push(x.slice(0, -1));
  }
  if (/ing$/.test(l)) {
    const x = l.slice(0, -3);
    push(x); push(x + "e");
    if (/(..)\1$/.test(x)) push(x.slice(0, -1));
  }
  if (/ed$/.test(l)) {
    const x = l.slice(0, -2);
    push(x); push(x + "e");
    if (/(..)\1$/.test(x)) push(x.slice(0, -1));
  }
  if (/es$/.test(l)) { push(l.slice(0, -2)); push(l.slice(0, -1)); }
  else if (/s$/.test(l) && !/(ss|us|is)$/.test(l)) push(l.slice(0, -1));
  for (const c of cands) if (KNOWN_VERBS.has(c)) return c;
  return cands[0] ?? null;
}

// ------------------------------------------------------- lyric form detection

interface Occurrence { lineId: string; lineText: string; form: string; context: "conj" | "bare" | "aux" }

function tokenize(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}
function normTok(t: string): string {
  return t.toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, "");
}
const MODALS = new Set(["will", "would", "can", "could", "may", "might", "must", "should", "shall", "ca", "wo", "sha"]);
const AUX_BEFORE = new Set(["is", "are", "was", "were", "am", "be", "been", "being", "has", "have", "had", "do", "does", "did"]);
const BARE_BEFORE = new Set(["to", "wanna", "gonna", "let", "let's", "lets"]);

/** Find where a root's forms actually occur, classifying conjugation context. */
function findOccurrences(lyrics: { id: string; text: string }[], root: string): Occurrence[] {
  const forms = new Map<string, "base" | "s" | "past" | "ing">();
  forms.set(root, "base");
  forms.set(sForm(root), "s");
  const past = edForm(root);
  forms.set(past, "past");
  const ing = ingForm(root);
  forms.set(ing, "ing");
  if (IRREG[root]) {
    forms.set(IRREG[root][0].split("/")[0], "past");
    const pp = IRREG[root][1].split("/")[0];
    forms.set(pp, "past");
    if (IRREG[root][0].includes("/")) forms.set(IRREG[root][0].split("/")[1], "past");
    if (IRREG[root][1].includes("/")) forms.set(IRREG[root][1].split("/")[1], "past");
  }
  const out: Occurrence[] = [];
  for (const line of lyrics) {
    const toks = tokenize(line.text);
    toks.forEach((tok, i) => {
      const n = normTok(tok);
      const kind = forms.get(n);
      if (!kind || !n) return;
      const prev = i > 0 ? normTok(toks[i - 1]) : "";
      let context: Occurrence["context"] = "conj";
      if (BARE_BEFORE.has(prev) || (prev === "and" && i > 1 && BARE_BEFORE.has(normTok(toks[i - 2])))) context = "bare";
      else if (MODALS.has(prev) || AUX_BEFORE.has(prev) || prev === "not" || prev === "n't" || normTok(tok) === "n't") context = "aux";
      out.push({ lineId: line.id, lineText: line.text, form: n, context });
    });
  }
  return out;
}

// ------------------------------------------------------------- table builder

interface Table {
  titleFa: string; titleEn: string;
  columns: { fa: string; en: string }[];
  rows: (string | { fa: string; en: string })[][];
  rowHeader: true;
  introFa: string; introEn: string;
  footerFa: string; footerEn: string;
}

const COLUMNS = [
  { fa: "ضمیر", en: "Pronoun" },
  { fa: "شکل", en: "Form" },
  { fa: "تلفظ فارسی", en: "Persian reading" },
  { fa: "معنی", en: "Meaning" },
];

function quote(line: string): string {
  const t = line.trim();
  return t.length > 70 ? t.slice(0, 67) + "…" : t;
}

function buildTable(
  word: { lemma: string; translationFa?: string; translationEn?: string; faReading?: string },
  root: string,
  tense: "present" | "past" | "progressive" | "perfect",
  occ: Occurrence | null,
): Table {
  const lemma = word.lemma;
  const sense = infinitiveFor(lemma, root, word.translationFa);
  const reading = word.faReading;
  const rows: (string | { fa: string; en: string })[][] = [];

  if (tense === "present") {
    const forms = [root, root, sForm(root), root, root, root];
    const fa = faPresent(sense) ?? faFallback(sense);
    PERSON_EN.forEach((p, i) => {
      const form = forms[i];
      const kind = form === root ? "base" : "s";
      rows.push([p, form, readingOf(reading, form, root, kind), { fa: fa[i], en: `${p} ${form}` }]);
    });
  } else if (tense === "past") {
    const past = IRREG[root] ? IRREG[root][0].split("/")[0] : edForm(root);
    const fa = faPast(sense) ?? faFallback(sense);
    PERSON_EN.forEach((p, i) => {
      rows.push([p, past, readingOf(reading, past, root, "past"), { fa: fa[i], en: `${p} ${past}` }]);
    });
  } else if (tense === "progressive") {
    const ing = ingForm(root);
    const aux = ["am", "are", "is", "are", "are", "are"];
    const fa = PERSON_FA.map((p) => `${sense ? `در حال ${sense}` : "استمرار"}، مطابق شخص ${p}`);
    PERSON_EN.forEach((p, i) => {
      const form = `${aux[i]} ${ing}`;
      rows.push([p, form, `${readingOf(reading, aux[i], root, "aux")} ${readingOf(reading, ing, root, "ing")}`, { fa: fa[i], en: `${p} ${form}` }]);
    });
  } else {
    // present perfect
    const pp = ppForm(root);
    const aux = ["have", "have", "has", "have", "have", "have"];
    const fa = faFallback(sense);
    PERSON_EN.forEach((p, i) => {
      const form = `${aux[i]} ${pp}`;
      rows.push([p, form, `${readingOf(reading, aux[i], root, "aux")} ${readingOf(reading, pp, root, "past")}`, { fa: fa[i], en: `${p} ${form}` }]);
    });
  }

  const titleEn =
    tense === "present" ? `${cap(root)} — Present simple`
    : tense === "past" ? `${cap(root)} — Past simple`
    : tense === "progressive" ? `${cap(root)} — Present progressive`
    : `${cap(root)} — Present perfect`;
  const titleFa =
    tense === "present" ? `صرف ${root} — حال ساده`
    : tense === "past" ? `صرف ${root} — گذشتهٔ ساده`
    : tense === "progressive" ? `صرف ${root} — استمراری`
    : `صرف ${root} — حال کامل`;

  // Intro: quote a real lyric line and say exactly what is there.
  let introFa: string;
  let introEn: string;
  const quoted = occ ? `«${quote(occ.lineText)}»` : null;
  if (occ && occ.context === "bare") {
    const after = tense === "present" ? "فعلِ پایه (بدون to) آمده" : "شکل فعلی در بافتِ بدونِ صرفِ کامل آمده";
    introFa = `${quoted} شکل «${occ.form}» را می‌بینیم؛ در این بافت ${after}. جدول، شکل‌های ${root} را برای همهٔ شخص‌ها نشان می‌دهد.`;
    introEn = `In ${quoted} the form “${occ.form}” appears in a non-finite position. The table repeats ${root} across the persons.`;
  } else if (occ && occ.context === "aux") {
    introFa = `${quoted} شکل «${occ.form}» پس از فعل کمکی/مدال آمده و خودِ فعل صرف نشده است؛ جدول، صورتِ ${tense === "past" ? "گذشتهٔ ساده" : "فعل"} را برای شخص‌ها مرور می‌کند.`;
    introEn = `In ${quoted} “${occ.form}” follows an auxiliary/modal, so the verb itself is not inflected there. The table reviews the forms across persons.`;
  } else if (occ) {
    introFa = `${quoted} شکل «${occ.form}» آمده؛ جدول همین صورت را با ضمیرهای دیگر تکرار می‌کند، بی‌آنکه شکلش عوض شود.`;
    introEn = `“${occ.form}” in ${quoted} is the form this table teaches; the rows repeat it for the other persons without changing shape.`;
  } else {
    introFa = `جدول شکل‌های ${root} را در ${tense === "present" ? "حال ساده" : tense === "past" ? "گذشتهٔ ساده" : tense === "progressive" ? "زمان استمراری" : "حال کامل"} نشان می‌دهد؛ در آهنگ این واژه در موقعیت‌هایی آمده که صرف کامل نمی‌شود.`;
    introEn = `The table shows ${root} in the ${tense === "present" ? "present simple" : tense === "past" ? "past simple" : tense === "progressive" ? "present progressive" : "present perfect"}; in the song the word appears where the verb is not fully inflected.`;
  }

  const parts = IRREG[root] ? `${root} – ${IRREG[root][0]} – ${IRREG[root][1]}` : `${root} – ${edForm(root)} – ${ppForm(root)}`;
  const lemmaNote = lemma.toLowerCase() !== root.toLowerCase() ? ` (${lemma} در آهنگ همین شکل است)` : "";
  const footerFa = `${parts}.${lemmaNote}`;
  const footerEn = `Principal parts: ${parts}.`;

  return { titleFa, titleEn, columns: COLUMNS, rows, rowHeader: true, introFa, introEn, footerFa, footerEn };
}

function cap(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }

// ------------------------------------------------------------------- main

interface Draft {
  vocabulary: Record<string, any>[];
  lyrics: { id: string; text: string; tokens?: { surface: string }[] }[];
  [k: string]: any;
}

const SUBJ_POSITION = new Set(["i", "you", "we", "they", "he", "she", "it", "that", "who", "what", "never", "nobody", "everybody", "everyone", "somebody", "someone", "here", "there"]);
const NOUN_POSITION = new Set(["the", "a", "an", "my", "your", "his", "her", "its", "our", "their", "this", "these", "those", "one", "some", "any", "no", "all", "each", "every", "of", "in", "on", "at", "for", "with", "from", "by", "as", "or", "and", "but", "than"]);

/** Does the song use the word in a verb slot, a noun slot, or neither? */
function positionEvidence(lyrics: { text: string }[], lemma: string): "verb" | "noun" | "none" {
  const target = lemma.toLowerCase();
  let verbHits = 0;
  let nounHits = 0;
  for (const line of lyrics) {
    const toks = line.text.split(/\s+/).map((t) => t.toLowerCase().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ""));
    toks.forEach((tok, i) => {
      if (tok !== target) return;
      const prev = i > 0 ? toks[i - 1] : "";
      if (SUBJ_POSITION.has(prev) || AUX_BEFORE.has(prev) || MODALS.has(prev) || BARE_BEFORE.has(prev)) verbHits++;
      else if (NOUN_POSITION.has(prev)) nounHits++;
    });
  }
  if (verbHits && !nounHits) return "verb";
  if (nounHits && !verbHits) return "noun";
  return "none";
}

function fixFile(file: string, write: boolean): string[] {
  const report: string[] = [];
  const draft: Draft = JSON.parse(fs.readFileSync(file, "utf8"));

  for (const word of draft.vocabulary) {
    const lemma: string = word.lemma;
    const partEn: string = word.partEn ?? "";
    const partFa: string = word.partFa ?? "";
    const bareCard = (word.translationEn ?? "").trim() === lemma.trim();

    // --- 1. retag: honest part-of-speech for words that are not verbs ----
    if (VERB_TAG.test(partEn) && !AUX_OR_MODAL.test(partEn)) {
      let target: [string, string] | undefined;
      const lower = lemma.toLowerCase();
      if (isAuxContraption(lemma)) target = ["auxiliary verb contraction", "ترکیب فعل کمکی"];
      else if (RETAG[lower]) target = RETAG[lower];
      else if (MODAL_WORDS.has(lower)) target = ["modal verb", "فعل کمکی"];
      else if (NEVER_VERB[lower]) target = NEVER_VERB[lower];
      else if (/'s$/.test(lower)) {
        const base = lower.slice(0, -2);
        if (!KNOWN_VERBS.has(base) && !ROOT[base] && !IRREG[base]) target = ["possessive form", "شکل ملکی"];
      }
      if (target) {
        report.push(`retag  ${lemma}: ${partEn} → ${target[0]}`);
        word.partEn = target[0];
        word.partFa = target[1];
        continue;
      }
      // Lyric evidence: no verb usage + a partFa that names a real class.
      const root0 = deriveRoot(lemma);
      const evidence = root0 ? "verb" : positionEvidence(draft.lyrics, lemma);
      if (!root0 && evidence === "noun" && /^(اسم|صفت|قید|عدد|ضمیر|حرف اضافه|حرف ربط|حرف تعریف|حرف ندا)/.test(partFa.trim())) {
        const plural = partFa.trim().startsWith("اسم") && (partFa.includes("جمع") || /s$/.test(lower));
        const map: Record<string, [string, string]> = {
          "اسم": ["noun", "اسم"], "صفت": ["adjective", "صفت"], "قید": ["adverb", "قید"],
          "عدد": ["numeral", "عدد"], "ضمیر": ["pronoun", "ضمیر"],
          "حرف اضافه": ["preposition", "حرف اضافه"], "حرف ربط": ["conjunction", "حرف ربط"],
          "حرف تعریف": ["article", "حرف تعریف"], "حرف ندا": ["interjection", "حرف ندا"],
        };
        const key = Object.keys(map).find((k) => partFa.trim().startsWith(k)) ?? "اسم";
        target = plural ? ["noun (plural)", "اسم (جمع)"] : map[key];
        report.push(`retag  ${lemma}: ${partEn} → ${target[0]} (no verb use in lyrics)`);
        word.partEn = target[0];
        word.partFa = target[1];
        continue;
      }
    }

    // --- 2. conjugation tables -----------------------------------------
    if (!VERB_TAG.test(partEn) || AUX_OR_MODAL.test(partEn)) continue;
    if (Array.isArray(word.tables) && word.tables.length) continue;

    const root = deriveRoot(lemma) ?? ROOT[lemma] ?? lemma;
    const occs = findOccurrences(draft.lyrics, root);
    // Prefer a finite occurrence; then bare; then aux; else none.
    const occ = occs.find((o) => o.context === "conj") ?? occs.find((o) => o.context === "bare") ?? occs.find((o) => o.context === "aux") ?? null;

    if (root === "be" || lemma.toLowerCase() === "be") {
      word.tables = [buildBeTable(word, occ)];
      report.push(`table  be ← ${lemma} → ${occ ? `"${occ.form}" @ ${occ.lineId}` : "no lyric occurrence"}`);
      continue;
    }

    // Tense follows the form actually found in the song (guide §8-3).
    let tense: "present" | "past" | "progressive" | "perfect";
    const lower = lemma.toLowerCase();
    if (lower !== root && /(ing|in)$/.test(lower) && !isPastLemma(lower)) tense = "progressive";
    else if (isPastLemma(lower) && (!occ || classify(root, occ.form) !== "base")) tense = "past";
    else tense = "present";
    if (occ) {
      const kind = classify(root, occ.form);
      if (kind === "ing") tense = "progressive";
      else if (kind === "past") {
        const prev = prevOf(draft.lyrics, occ);
        tense = prev && ["have", "has", "had"].includes(prev) ? "perfect" : "past";
      } else if (kind === "base" || kind === "s") tense = "present";
    }

    const table = buildTable(word, root, tense, occ);
    word.tables = [table];
    report.push(`table  ${lemma} → ${root !== lemma ? root + " / " : ""}${tense} (${occ ? `"${occ.form}" @ ${occ.lineId}` : "no lyric occurrence"})`);
  }

  if (write) fs.writeFileSync(file, JSON.stringify(draft, null, 2) + "\n");
  return report;
}

function isPastLemma(lemma: string): boolean {
  const l = lemma.toLowerCase();
  if (l.length > 3 && /ed$/.test(l)) return true;
  return Object.values(IRREG).some(([p, pp]) => [...p.split("/"), ...pp.split("/")].includes(l));
}

/** Tables for "be" — its forms do not follow any regular rule. */
function buildBeTable(word: { translationFa?: string; faReading?: string }, occ: Occurrence | null): Table {
  const sense = firstSense(word.translationFa) || "بودن";
  const rows: (string | { fa: string; en: string })[][] = [];
  const isPastTense = occ ? ["was", "were"].includes(occ.form) : false;
  const isPerfect = occ ? occ.form === "been" : false;
  let titleEn: string, titleFa: string, introFa: string, introEn: string;
  if (isPerfect) {
    const aux = ["have", "have", "has", "have", "have", "have"];
    const forms = ["been", "been", "been", "been", "been", "been"];
    const fa = faFallback(sense);
    PERSON_EN.forEach((p, i) => rows.push([p, `${aux[i]} ${forms[i]}`, `${readingOf(undefined, aux[i], "be", "aux")} بین`, { fa: fa[i], en: `${p} ${aux[i]} been` }]));
    titleEn = "Be — Present perfect"; titleFa = "صرف be — حال کامل";
  } else if (isPastTense) {
    const forms = ["was", "were", "was", "were", "were", "were"];
    const fa = faPast("بودن") ?? faFallback("بودن");
    const readings = ["واز", "وِر", "واز", "وِر", "وِر", "وِر"];
    PERSON_EN.forEach((p, i) => rows.push([p, forms[i], readings[i], { fa: fa[i], en: `${p} ${forms[i]}` }]));
    titleEn = "Be — Past simple"; titleFa = "صرف be — گذشتهٔ ساده";
  } else {
    const forms = ["am", "are", "is", "are", "are", "are"];
    const fa = ["هستم", "هستی", "هست", "هستیم", "هستید", "هستند"];
    const readings = ["اَم", "آر", "ایز", "آر", "آر", "آر"];
    PERSON_EN.forEach((p, i) => rows.push([p, forms[i], readings[i], { fa: fa[i], en: `${p} ${forms[i]}` }]));
    titleEn = "Be — Present simple"; titleFa = "صرف be — حال ساده";
  }
  const quoted = occ ? `«${quote(occ.lineText)}»` : null;
  const introFa2 = quoted
    ? `${quoted} شکل «${occ!.form}» از be را می‌بینیم؛ جدول همین صورت را با ضمیرهای دیگر تکرار می‌کند، بی‌آنکه شکلش عوض شود.`
    : "جدول شکل‌های be را نشان می‌دهد؛ در آهنگ این واژه در موقعیت‌هایی آمده که صرف کامل نمی‌شود.";
  const introEn2 = quoted
    ? `${quoted} carries the form “${occ!.form}” of be; the rows repeat it for the other persons without changing shape.`
    : "The table shows the forms of be; in the song the word appears where the verb is not fully inflected.";
  return {
    titleFa, titleEn, columns: COLUMNS, rows, rowHeader: true,
    introFa: introFa2, introEn: introEn2,
    footerFa: "be – was/were – been.", footerEn: "Principal parts: be – was/were – been.",
  };
}

function classify(root: string, form: string): "base" | "s" | "past" | "ing" | null {
  const f = form.toLowerCase();
  if (f === ingForm(root)) return "ing";
  if (f === root) return "base";
  if (f === sForm(root)) return "s";
  const past = IRREG[root] ? IRREG[root][0].split("/") : [edForm(root)];
  if (past.includes(f)) return "past";
  const pp = IRREG[root] ? IRREG[root][1].split("/") : [ppForm(root)];
  if (pp.includes(f)) return "past";
  return null;
}

function prevOf(lyrics: { id: string; text: string }[], occ: Occurrence): string | null {
  const line = lyrics.find((l) => l.id === occ.lineId);
  if (!line) return null;
  const toks = tokenize(line.text);
  const idx = toks.findIndex((t) => normTok(t) === occ.form);
  return idx > 0 ? normTok(toks[idx - 1]) : null;
}

// ------------------------------------------------------------------ entry

function main(): void {
  const args = process.argv.slice(2);
  const write = args.includes("--write");
  const files: string[] = [];
  if (args[0] === "--all") {
    const dir = args[1];
    const walk = (d: string): void => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name.endsWith(".rddraft.json")) files.push(p);
      }
    };
    walk(dir);
  } else {
    files.push(args[0]);
  }
  let total = 0;
  for (const file of files) {
    const report = fixFile(file, write);
    if (report.length) {
      console.log(`\n== ${file}`);
      for (const line of report) console.log("   " + line);
      total += report.length;
    }
  }
  console.log(`\n${total} fix(es) across ${files.length} file(s)${write ? "" : "  [dry-run — pass --write to apply]"}`);
}

main();
