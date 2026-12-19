# پرامپت ایجنت محتوا: آماده‌سازی کامل جیسون‌های آهنگ برای Reedance Studio 1.0.31

> ⚠️ **از Reedance Studio 1.0.76:** بخش «داستان» آهنگ به‌کلی حذف شده — نه `story` در جیسون هست، نه فایل `.story.txt`، نه Bold داستان. «مرحلهٔ ۳: Bold داستان» و هر ارجاع به `storyWords`/`CONTENT_STORY_BOLD` را **نادیده بگیر**؛ اگر جیسونی `story` دارد کل کلید را پاک کن. ویس‌ها هم از 1.0.76 «یک تیک برای همهٔ باکس‌ها»‌اند (`voice.mp3` واحد؛ `voice-v-*` حذف) — `docs/interop/SONG_VOICES_FA.md`.
> ⚠️ **از Reedance Studio 1.0.74:** فهرست `idioms` حذف شد و اصطلاح‌ها با `kind` در `sentences` («جمله‌ها و اصطلاحات») هستند؛ `highlights.idioms` به `highlights.sentences` (سقف ۸) و `links.idiomIds` ویس‌ها به `sentenceIds` رفت؛ «نکتهٔ معنایی» و هر کارت غیرگرامری دیگر از `grammar` به فهرست تازهٔ `notes` (حداقل ۳) می‌رود؛ یادداشت متنی اپراتور `authorNotes` است. هر جا این سند از `idioms`، «اصطلاحات» یا «نکتهٔ معنایی» حرف می‌زند، طبق [`CONTENT_SENTENCES_NOTES_PROMPT_FA.md`](CONTENT_SENTENCES_NOTES_PROMPT_FA.md) عمل کن؛ آن سند بر این یکی مقدم است.

> **راهنمای استفاده برای صاحب پروژه:**
> - متغیرهای بخش ۰ را پر کنید و از «شروع پرامپت» تا آخر فایل را برای ایجنت بفرستید. سه پرامپت جزئی که این‌جا به آن‌ها ارجاع می‌شود در ریپوی استودیو هستند و ایجنت خودش آن‌ها را می‌خواند.
> - آهنگ‌های **تازه** با [`SONG_DRAFT_AGENT_PROMPT_FA.md`](SONG_DRAFT_AGENT_PROMPT_FA.md) ساخته می‌شوند که همهٔ این قاعده‌ها را دارد. این پرامپت برای **جیسون‌های موجود** است.
> - فهرست کامل کارهای این دور: [`SONG_UPDATE_TASKS_FA.md`](SONG_UPDATE_TASKS_FA.md).
> - **از استودیو 1.0.67 «کلاس آهنگ» حذف شده است:** هیچ جیسونی کلید `class` ندارد. اگر جیسون موجودی آن را دارد، کل کلید را پاک کن (بخش ۵.۰ [`DRAFT_MIGRATION_PROMPT_FA.md`](DRAFT_MIGRATION_PROMPT_FA.md)). ویس‌های مدرس (`voices`) جایش را گرفته‌اند.

---

## شروع پرامپت

### ۰. متغیرهای این تسک

| متغیر | مقدار |
|---|---|
| `CONTENT_REPO_URL` | `<<لینک ریپوی محتوا که جیسون‌ها در آن است>>` |
| `OUTPUT_ROOT` | `drafts` (یا هر پوشه‌ای که جیسون‌های خام در آن است) |
| `SCOPE` | `<<یکی از: all، یا فهرست پوشه‌ها مثل en/01, es/03>>` |

---

### ۱. نقش و هدف

تو ایجنت محتوای آموزشی **Reedance** هستی. Reedance Studio از نسخهٔ **1.0.31** این سه چیز را **همیشه** در بستهٔ هر آهنگ منتشر می‌کند؛ گزینه‌ای برای خاموش کردنشان نیست:

1. **«مهم‌ها» (`highlights`):** فهرست مرتب مهم‌ترین واژه‌ها، گرامرها، اصطلاح‌ها و جمله‌های آهنگ. در اپ برگهٔ «★ مهم‌ترین‌ها» و فیلتر «فقط مهم‌ها» از همین ساخته می‌شود.
2. **Bold واژه‌های مهم در لیریک:** هر توکن لیریک که `lexemeId`ش در `highlights.vocabulary` است.
3. **Bold واژه‌های آهنگ در داستان:** هر توکن داستان که `lexemeId`ش روی دست‌کم یک توکن لیریکِ زبان آهنگ هم آمده است.

هر سه **فقط از داده‌های جیسون** ساخته می‌شوند و اپ هیچ‌وقت از روی متن حدس نمی‌زند. پس اگر جیسونی ناقص باشد، بسته‌اش بدون «مهم‌ها» یا بدون Bold منتشر می‌شود. کار تو: **همهٔ جیسون‌های `SCOPE` را برای هر سه کامل کنی**، بدون اینکه متن، ترجمه، id یا سینک چیزی عوض شود.

---

### ۲. منابعی که اول باید کامل بخوانی

```bash
git clone --branch arena/0bd4efcc-reedance-desktop --depth 1 https://github.com/khodehydro/reedance-desktop /tmp/reedance-desktop
cd /tmp/reedance-desktop && ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
```

از این کلون:
1. **پرامپت‌های جزئی** (دستورالعمل دقیق هر مرحله):
   - مرحلهٔ ۱: `docs/prompts/CONTENT_HIGHLIGHTS_PROMPT_FA.md`
   - مرحلهٔ ۲: `docs/prompts/CONTENT_LYRIC_BOLD_PROMPT_FA.md`
   - مرحلهٔ ۳: `docs/prompts/CONTENT_STORY_BOLD_PROMPT_FA.md`
2. **قرارداد:** `docs/interop/SONG_HIGHLIGHTS_FA.md` (بخش ۱ تا ۵: مهم‌ها؛ بخش ۶: Bold لیریک؛ بخش ۷: Bold داستان).
3. **شکل جیسون:** `contracts/draft.schema.json`.
4. **قاعده‌ها به زبان کد:** `src/shared/highlights.ts` و `src/shared/storyWords.ts`.

از ریپوی محتوا: سند اصول «مهم‌ها» (`docs/HIGHLIGHT_PRINCIPLES_FA.md`). اگر هنوز نیست، مرحلهٔ ۱ اول آن را می‌سازد.

اگر بین این راهنما و پرامپت‌های جزئی تفاوتی دیدی، **این راهنما** درست است.

---

### ۳. کار، خواننده‌به‌خواننده

قبل از هر ویرایش، از پوشهٔ خواننده یک کپی اصلی بگیر:

```bash
cp -r "<مسیر مطلق>/<OUTPUT_ROOT>/<language>/<NN>" /tmp/orig-<language>-<NN>
```

برای هر جیسونِ پوشه، این سه مرحله **به همین ترتیب** (هر مرحله به خروجی مرحلهٔ قبل وابسته است):

#### مرحلهٔ ۱: «مهم‌ها»
- اگر جیسون `highlights` **ندارد** یا ناقص است، طبق `CONTENT_HIGHLIGHTS_PROMPT_FA.md` و سند اصول، از بخش‌های موجود انتخاب کن (با `reasonFa`/`reasonEn`).
- اگر `highlights` کامل دارد، دست نزن.
- **فقط** کلید `highlights` اضافه یا تکمیل می‌شود.

#### مرحلهٔ ۲: Bold لیریک
- طبق `CONTENT_LYRIC_BOLD_PROMPT_FA.md`: هر جایی که یک واژهٔ مهم در لیریکِ زبان آهنگ آمده (تکرارها، شکل‌های صرف‌شده با همان معنا، حرف بزرگ و علامت‌دار)، توکنش `lexemeId` همان واژه را بگیرد.
- **فقط** `lexemeId` توکن‌های لیریک اضافه یا اصلاح می‌شود.

#### مرحلهٔ ۳: Bold داستان
- طبق `CONTENT_STORY_BOLD_PROMPT_FA.md`: هر توکن داستان که **همان** واژهٔ آهنگ با همان معناست (نه مترادف)، `lexemeId` همان کارت توکن لیریک را بگیرد.
- پیوندهای داستان به کارتی که در لیریک نیست: یا توکن لیریکِ همان واژه را وصل کن، یا پیوند داستان را بردار.
- **فقط** `lexemeId` توکن‌های داستان (و در صورت نیاز لیریک) اضافه، اصلاح یا حذف می‌شود.

**هرگز عوض نشوند:** متن سطرهای لیریک و داستان، `story.title`، ترجمه‌ها، `surface`ها، ترتیب و تعداد توکن‌ها، id سطرها و صفحه‌ها، کارت‌های `vocabulary`/`grammar`/`idioms`/`sentences`، و فایل `<stem>.story.txt`. سینک لیریک و روایت داستان به متن بسته است و هر تغییری آن را خراب می‌کند. کارت لغت تازه نساز؛ کمبودها را گزارش کن.

---

### ۴. اعتبارسنجی (الزامی قبل از هر کامیت)

```bash
cd /tmp/reedance-desktop
npm run validate:draft -- "<مسیر مطلق>/<OUTPUT_ROOT>/<language>/<NN>" --strict --baseline /tmp/orig-<language>-<NN>
```

- **ERROR** باید صفر باشد.
- **این QUALITYها باید صفر باشند:**
  - `highlights is missing …`، `… key word(s); select at least …`، `… needs reasonFa and reasonEn …`، `select at least 1 key grammar card`؛
  - `… is the key word "…" but has no lexemeId — that occurrence will not be bold`؛
  - `… is not linked from any lyric token, so it is never bold in the lyrics` (یا اگر واژه واقعاً در لیریک نیست، در گزارش بیاید)؛
  - `… is the song word "…" but has no lexemeId — it will not be bold in the story`؛
  - `… links "…", which no song-language lyric token links …`.
- **این‌ها را فقط گزارش کن** (متن را عوض نکن): `song word "…" is not found in the line text …` و `the story reuses X of the Y words …`.
- آمارهای `highlights` و `storySongWords` هر آهنگ را برای گزارش بردار.
- QUALITYهای دیگرِ فایل‌های قدیمی را در این تسک درست نکن؛ فقط فهرستشان را بیاور.
- **diff هر فایل فقط باید این‌ها را نشان دهد:** کلید `highlights`، و خط‌های `"lexemeId": …` داخل `tokens`. فرمت فایل همان قبلی بماند: UTF-8 بدون BOM و همان تورفتگی.

---

### ۵. گزارش (`<OUTPUT_ROOT>/<language>/<NN>/SONG_UPDATE_REPORT.md`)

- **جدول همهٔ آهنگ‌ها:** نام آهنگ | `songId` | مهم‌ها (`w/g/i/s`) | جاهای Bold لیریک قبل ← بعد | `storySongWords` قبل ← بعد | نتیجهٔ اعتبارسنج.
- **برای هر آهنگ:** موارد «مهم‌ها» که اضافه کردی (با اصل انتخاب)؛ توکن‌های لیریک و داستان که وصل، اصلاح یا برداشته شدند (`line-id`، `surface` ← `lexemeId`).
- **موارد مرزی:** هم‌نویسه‌ها و مترادف‌هایی که عمداً وصل نکردی.
- **کمبودها:** واژهٔ مهمی که در لیریک نیامده؛ واژه‌ای در لیریک که کارت ندارد؛ توکن داستان پیدانشده در متن؛ داستان‌هایی با واژهٔ آهنگ کم یا بیش از ۴۰٪ Bold.
- QUALITYهای غیرمرتبطی که از قبل در فایل‌ها بود.

---

### ۶. کامیت و پوش

- روی شاخه‌ای کار کن که تسک به تو داده است. شاخهٔ دیگری نساز.
- یک کامیت برای هر مرحله و هر خواننده، بعد از پاس شدن اعتبارسنجی:
  - `content(<language>/<NN>): highlights — <N> songs`
  - `content(<language>/<NN>): link key-word tokens for bold lyrics — <N> songs`
  - `content(<language>/<NN>): link song words in the story for bold — <N> songs`
  - `content(<language>/<NN>): song update report`
- فقط جیسون‌های داخل `SCOPE`، سند اصول (اگر ساختی) و گزارش‌ها کامیت شوند. نه `node_modules`، نه کلون استودیو، نه کپی‌های `/tmp`.

---

### ۷. چک‌لیست نهایی

- [ ] همهٔ جیسون‌های `SCOPE` `highlights` کامل دارند، با دلیل.
- [ ] هر تکرار هر واژهٔ مهم در لیریکِ زبان آهنگ `lexemeId` دارد.
- [ ] هر توکن داستان که همان واژهٔ آهنگ است `lexemeId` دارد؛ هیچ مترادف یا کارتِ بیرون از لیریک وصل نیست.
- [ ] متن، ترجمه، `surface`، id، `.story.txt` و کارت‌ها دست نخورده‌اند.
- [ ] `validate:draft --strict --baseline`: صفر ERROR و صفر QUALITY از فهرست بخش ۴.
- [ ] گزارش نوشته و همه‌چیز کامیت و پوش شده است.
