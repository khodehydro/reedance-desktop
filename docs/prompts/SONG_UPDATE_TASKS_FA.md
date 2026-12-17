# فهرست کارهای این دور: آهنگ‌ها در Reedance Studio 1.0.31

> ⚠️ **از Reedance Studio 1.0.74:** فهرست `idioms` حذف شد و اصطلاح‌ها با `kind` در `sentences` («جمله‌ها و اصطلاحات») هستند؛ `highlights.idioms` به `highlights.sentences` (سقف ۸) و `links.idiomIds` ویس‌ها به `sentenceIds` رفت؛ «نکتهٔ معنایی» و هر کارت غیرگرامری دیگر از `grammar` به فهرست تازهٔ `notes` (حداقل ۳) می‌رود؛ یادداشت متنی اپراتور `authorNotes` است. هر جا این سند از `idioms`، «اصطلاحات» یا «نکتهٔ معنایی» حرف می‌زند، طبق [`CONTENT_SENTENCES_NOTES_PROMPT_FA.md`](CONTENT_SENTENCES_NOTES_PROMPT_FA.md) عمل کن؛ آن سند بر این یکی مقدم است.

> **به‌روزرسانی 1.0.67:** «کلاس آهنگ» به‌کلی حذف شده است. هیچ جیسون آهنگی (`.rddraft.json` یا `lesson.json`) کلید `class` ندارد و بسته فایل `class-teacher.*`/`class-model.*` ندارد. ویس‌های مدرس (`voices`) جایش را گرفته‌اند. راهنمای کامل: [`SONG_DRAFT_AGENT_PROMPT_FA.md`](SONG_DRAFT_AGENT_PROMPT_FA.md) بند ۴ بخش ۱.

> **چه چیزی عوض شد:** از استودیو **1.0.31** هیچ گزینه‌ای برای خاموش کردن انتشار نمانده است. بستهٔ هر آهنگ **همیشه** این‌ها را دارد:
> 1. فقط `.rdpack` + `cover.jpg` کنارش (بدون `latest.json` و `manifests/`)؛
> 2. نسخه داخل `lesson.json` (`release`)؛
> 3. «مهم‌ها» (`highlights`) و Bold واژه‌های مهم در لیریک؛
> 4. `lexemeId` روی واژه‌های آهنگ در داستان، و Bold آن‌ها.
>
> اندروید تا 0.1.6 بند ۲ و ۴ را رد می‌کند، پس **بسته‌های تازه فقط روی اندروید 0.1.7 نصب می‌شوند.**

**راهنماهایی که باید بفرستید:**

| برای | فایل |
|---|---|
| ایجنت محتوا | [`CONTENT_SONG_UPDATE_PROMPT_FA.md`](CONTENT_SONG_UPDATE_PROMPT_FA.md) (خودش سه پرامپت جزئی را می‌خواند) |
| ایجنت اندروید | [`ANDROID_SONG_UPDATE_0.1.7_PROMPT_FA.md`](ANDROID_SONG_UPDATE_0.1.7_PROMPT_FA.md) (خودش سه پرامپت جزئی را می‌خواند) |

پرامپت‌های جزئی (لازم نیست جدا بفرستید): محتوا ← `CONTENT_HIGHLIGHTS_PROMPT_FA.md`، `CONTENT_LYRIC_BOLD_PROMPT_FA.md`، `CONTENT_STORY_BOLD_PROMPT_FA.md`؛ اندروید ← `ANDROID_PACK_ONLY_SONGS_PROMPT_FA.md`، `ANDROID_LYRIC_BOLD_PROMPT_FA.md`، `ANDROID_STORY_BOLD_PROMPT_FA.md`.

---

## قاعده‌های مشترک (استودیو، محتوا و اندروید)

- **Bold لیریک:** توکن لیریک Bold است ⇔ `lexemeId` دارد، آن `lexemeId` در `highlights.vocabulary` است، و سطرش به زبان آهنگ است.
- **Bold داستان:** توکن داستان Bold است ⇔ `lexemeId` دارد و همان `lexemeId` روی دست‌کم یک توکن لیریکِ زبان آهنگ آمده است. همهٔ واژه‌های لیریک حساب‌اند، نه فقط «مهم‌ها»؛ مترادف حساب نمی‌شود.
- **هیچ حدسی از روی متن زده نمی‌شود.** فقط `lexemeId` ملاک است.
- **`release`:** `{ contentVersionCode, displayVersion }` (از 1.0.72 بدون `releasedAt`)؛ `contentVersionCode` = نسخه‌ای که صاحب کار در استودیو انتخاب می‌کند = عدد نام فایل `v00000N.rdpack`.
- **پیش‌نویس (`.rddraft.json`)** فیلد تازه‌ای ندارد. **بسته (`lesson.json`)** دو فیلد تازه دارد: `release` و `story.pages[].lines[].words[].lexemeId`.
- **نمونهٔ طلایی:** `contracts/fixtures/android-0.1.7-sample.lesson.json`، همان چیزی که استودیو 1.0.31 در بسته می‌گذارد.

---

## ۱. Reedance Studio (انجام شد، 1.0.31)

- [x] گزینه‌های «انتشار «مهم‌ها»»، «نسخه داخل lesson.json» و «واژه‌های آهنگ در داستان» **حذف شدند**؛ هر سه همیشه منتشر می‌شوند. مقدارهای قدیمی ذخیره‌شده هم پاک می‌شوند.
- [x] Bold لیریک (1.0.29): پیش‌نمایش، «وصل کردن همه»، شبیه‌ساز، هشدارها.
- [x] Bold داستان (1.0.30): `src/shared/storyWords.ts`؛ خروجی `lexemeId` فقط روی واژه‌های آهنگ؛ زبانهٔ «داستان» با پیش‌نمایش Bold، شمارش و «وصل کردن همه»؛ شبیه‌ساز؛ اعتبارسنج بسته (خطا) و پیش‌نویس (هشدار)؛ QUALITYهای `validate:draft`.
- [x] قراردادها: `contracts/lesson-release.fragment.json`، `contracts/lesson-story-words.fragment.json`، `contracts/lesson-highlights.fragment.json`.
- [x] نمونهٔ طلایی برای اندروید، با تستی که آن را با خروجی واقعی یکی نگه می‌دارد.
- [x] پرامپت ساخت آهنگ تازه (`SONG_DRAFT_AGENT_PROMPT_FA.md`) همهٔ قاعده‌ها را دارد.

---

## ۲. ایجنت محتوا (`CONTENT_SONG_UPDATE_PROMPT_FA.md`)

برای همهٔ جیسون‌های موجود، به این ترتیب:

- [ ] **مهم‌ها:** هر آهنگی که `highlights` ندارد یا ناقص است، طبق سند اصول ریپوی محتوا کامل شود (اگر سند نیست، اول نوشته شود).
- [ ] **Bold لیریک:** هر تکرار هر واژهٔ مهم در لیریکِ زبان آهنگ `lexemeId` بگیرد (شامل شکل‌های صرف‌شده با همان معنا).
- [ ] **Bold داستان:** هر توکن داستان که همان واژهٔ آهنگ است `lexemeId` بگیرد؛ مترادف و کارتِ بیرون از لیریک وصل نشود؛ پیوندهای غلط درست یا برداشته شوند.
- [ ] متن، ترجمه، `surface`، id، `.story.txt` و کارت‌ها **دست نخورند** (سینک به متن بسته است).
- [ ] `validate:draft --strict --baseline` بدون ERROR و بدون QUALITYهای مربوط.
- [ ] گزارش `SONG_UPDATE_REPORT.md` برای هر خواننده؛ کامیت جدا برای هر مرحله؛ پوش.

---

## ۳. ایجنت اندروید (`ANDROID_SONG_UPDATE_0.1.7_PROMPT_FA.md`)

همه در **یک نسخه: 0.1.7 (versionCode 8)**:

- [ ] **اسکیما:** ادغام `release` و `storyGloss.lexemeId` در `assets/lesson.schema.json` (`additionalProperties: false` بماند).
- [ ] **اعتبارسنج نصب:** `release.contentVersionCode` = عدد نام فایل؛ `words[].lexemeId` در `vocabulary` و شنیده‌شده در لیریکِ زبان آهنگ.
- [ ] **نصب مستقیم از `packageUrl`** بدون `latest.json`: الگوی نام، anti-rollback، HTTPS و میزبان مجاز، سقف حجم، SHA-256، رمزگشایی، ثبت نسخه. مسیر قدیمی، bundled و ری‌تاک دست نخورند.
- [ ] **Bold لیریک:** زیرخط نقطه‌چین ← `FontWeight.Bold`.
- [ ] **Bold داستان:** `StoryGloss.lexemeId`، `storyBoldRanges`، `AnnotatedString` در حالت ۰ و ۱، Bold در حالت ۲، صفحه‌بندی درست.
- [ ] **تست‌ها:** نمونهٔ طلایی بدون خطا نصب می‌شود؛ درس‌های قدیمی معتبر می‌مانند؛ کلید ناشناخته رد می‌شود؛ تست‌های هر بخش؛ همهٔ تست‌های قبلی سبز.
- [ ] **تحویل:** نسخه 0.1.7/8، مستندات، یادداشت انتشار، اسکرین‌شات، و اعلام نسخه‌ای که باید حداقل نسخهٔ لازم شود.

---

## ۴. ترتیب انتشار (اپراتور)

1. **Studio 1.0.31** را نصب کنید (انجام شد).
2. **ایجنت محتوا** و **ایجنت اندروید** را هم‌زمان اجرا کنید؛ به هم وابسته نیستند.
3. اندروید **0.1.7** را منتشر کنید و آن را **حداقل نسخهٔ لازم** کنید. تا این کار نشده، بسته‌های تازهٔ آهنگ را برای کاربران منتشر نکنید، چون نسخه‌های قبلی آن‌ها را نصب نمی‌کنند.
4. جیسون‌های کامل‌شده را در استودیو وارد کنید (یا جایگزین کنید؛ سینک‌ها حفظ می‌شوند)، از هر آهنگ دوباره خروجی بگیرید و لینک `.rdpack` و `cover.jpg` را در پنل بگذارید.
