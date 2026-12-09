# پرامپت ایجنت اندروید: Bold کردن واژه‌های آهنگ داخل داستان

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند.
> مسیرها و شماره‌خط‌ها از شاخهٔ `arena/52f06eda-reedance-android`، کامیت `5874501` برداشته شده‌اند (نسخهٔ 0.1.6، versionCode 7). اگر جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن. همهٔ مسیرهای کاتلین زیر `android/app/src/main/java/com/hydro/reedance/` هستند.
> قرارداد مرجع در ریپوی استودیو (`khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`): بخش ۷ از `docs/interop/SONG_HIGHLIGHTS_FA.md` و فایل `contracts/lesson-story-words.fragment.json`. این کار بخش «ج» از راهنمای کامل این دور است: `docs/prompts/ANDROID_SONG_UPDATE_0.1.7_PROMPT_FA.md`. فهرست کارها: `docs/prompts/SONG_UPDATE_TASKS_FA.md`.
> **برخلاف Bold لیریک، این تغییر یک فیلد اختیاری تازه به `lesson.json` اضافه می‌کند.** پس اسکیما و اعتبارسنج نصب هم باید عوض شوند.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. داستان هر آهنگ با واژه‌های خود آهنگ نوشته شده است. صاحب محصول می‌خواهد **هر واژهٔ داستان که از متن آهنگ آمده Bold نمایش داده شود** تا زبان‌آموز آن را به آهنگ ربط بدهد. Reedance Studio همین را در شبیه‌ساز و ویرایشگرش نشان می‌دهد و از نسخهٔ **1.0.31** فیلدش را **همیشه** در بستهٔ آهنگ می‌نویسد.

---

## ۱. قرارداد داده

هر واژه در `story.pages[].lines[].words[]` (تعریف `$defs/storyGloss` در اسکیما) یک کلید اختیاری تازه می‌گیرد: `lexemeId`.

```json
{
  "text": "Night falls, and the street is quiet.",
  "meaningFa": "شب می‌رسد و خیابان آرام است.",
  "meaningEn": "Night falls, and the street is quiet.",
  "words": [
    { "text": "Night", "meaningFa": "شب", "meaningEn": "night", "lexemeId": "en:night" },
    { "text": "falls,", "meaningFa": "می‌رسد", "meaningEn": "falls" },
    { "text": "and", "meaningFa": "و", "meaningEn": "and" },
    { "text": "the", "meaningFa": "—", "meaningEn": "the" },
    { "text": "street", "meaningFa": "خیابان", "meaningEn": "street" },
    { "text": "is", "meaningFa": "است", "meaningEn": "is" },
    { "text": "quiet.", "meaningFa": "آرام", "meaningEn": "quiet", "lexemeId": "en:quiet" }
  ],
  "startMs": 0,
  "endMs": 2400
}
```

- استودیو `lexemeId` را **فقط** روی «واژهٔ آهنگ» می‌نویسد: کارتی که در `vocabulary[]` هست **و** دست‌کم یک توکن لیریک روی سطر زبان آهنگ (`!isForeignLyric`) به آن وصل است.
- پس قاعدهٔ نمایش در اپ ساده است: **هر واژهٔ داستان که `lexemeId` دارد Bold است.** اپ هیچ‌وقت از روی متن حدس نمی‌زند.
- داستان بدون این فیلد (همهٔ بسته‌های فعلی) دقیقاً مثل قبل نمایش داده می‌شود.
- **گزینه‌ای در استودیو برای خاموش کردنش نیست.** هر بستهٔ آهنگ استودیو 1.0.31 که داستانش واژهٔ آهنگ دارد این فیلد را دارد. نسخه‌های تا 0.1.6 آن را رد می‌کنند (بخش ۲)، پس این نسخه باید منتشر و حداقل نسخهٔ لازم شود.

---

## ۲. اسکیما و اعتبارسنج نصب

### `android/app/src/main/assets/lesson.schema.json`
الان `$defs/storyGloss` این است: `additionalProperties: false` و فقط `text`، `meaningFa`، `meaningEn`. اعتبارسنج اسکیما (`install/LessonValidation.kt` خط ۳۹) کلید ناشناخته را رد می‌کند؛ به همین دلیل نسخه‌های تا 0.1.6 بستهٔ دارای این فیلد را **نصب نمی‌کنند**.

این property را به `$defs.storyGloss.properties` اضافه کن:

```json
"lexemeId": {"$ref":"#/$defs/lexemeId"}
```

فرگمنت کامل استودیو (قاعدهٔ ادغام: هر کلید `defs.<name>.properties` را به `$defs.<name>.properties` اسکیمای اپ اضافه کن، اگر نیست):

<!-- story-words-fragment -->

```json
{
  "$comment": "Reedance lesson v1 extension: song words in the story (Studio 1.0.30; always published since 1.0.31). Adds the optional `lexemeId` to `$defs/storyGloss` (one word of story.pages[].lines[].words[]). It is present only on a story word that is borrowed from the song lyrics: the lexeme exists in vocabulary[] and is linked from a token on a song-language lyric line. The app draws such words bold. Merge rule: add every key of `defs.<name>.properties` to `$defs.<name>.properties` of lesson.schema.json when missing. Since Studio 1.0.31 the studio always writes it on song words (Android builds without this property reject it via additionalProperties:false, so they cannot install new song packs). Only keywords the Android evaluator supports are used.",
  "defs": {
    "storyGloss": {
      "properties": {
        "lexemeId": { "$ref": "#/$defs/lexemeId" }
      }
    }
  }
}
```

- `additionalProperties: false` **بماند**؛ کلید ناشناختهٔ دیگری (مثلاً `bold`) همچنان رد شود.
- `$defs/lexemeId` از قبل در اسکیما هست.

### `install/LessonValidation.kt` (بررسی معنایی)
کنار بررسی توکن‌های لیریک (حدود خط ۱۳۱: `line.a("tokens").forEach { if(it.has("lexemeId")) require(it.s("lexemeId") in words) }`) این را اضافه کن، با همان رفتار استودیو (`validatePublishedStoryWords`):

```kotlin
// Studio 1.0.30: a story word may link the song word it borrows, never anything else.
val songWords = lesson.a("lyrics").filterNot { lesson.isForeignLyric(it) }
    .flatMap { line -> line.a("tokens").mapNotNull { it.s("lexemeId").ifBlank { null } } }.toSet()
lesson.obj("story").getAsJsonArray("pages")?.filter { it.isJsonObject }?.forEach { page ->
    page.asJsonObject.a("lines").forEach { line ->
        line.a("words").forEach { word ->
            if(word.has("lexemeId")) {
                val id = word.s("lexemeId")
                require(id in knownWords) { "Unknown story word" }
                require(id in songWords) { "Story word not in the song" }
            }
        }
    }
}
```

- `isForeignLyric` در `domain/CardClips.kt` است. اگر `story` نیست یا صفحه‌ها رشته‌ای (prose) هستند، چیزی بررسی نمی‌شود. اگر `lesson.obj("story")` روی درس بدون داستان خطا می‌دهد، اول `has("story")` را چک کن.
- اگر نسخهٔ محلی اسکیما در جای دیگری هم کپی شده (مثلاً تست‌ها)، همان‌جا هم به‌روزش کن.

---

## ۳. خواندن داده (`ui/StorySync.kt`)

```kotlin
internal data class StoryGloss(val text: String, val meaningFa: String, val meaningEn: String,
    val lexemeId: String? = null) {
    fun meaning(fa: Boolean) = if(fa) meaningFa.ifBlank { meaningEn } else meaningEn.ifBlank { meaningFa }
    /** Borrowed from the song lyrics (Studio 1.0.30): drawn bold. */
    val fromSong: Boolean get() = lexemeId != null
}
```

در `lessonStory()` (حدود خط ۶۰):

```kotlin
line.a("words").map { StoryGloss(it.s("text"), it.tr("meaning", true), it.tr("meaning", false),
    it.s("lexemeId").ifBlank { null }) },
```

یک تابع خالص هم کنارش بگذار که **دقیقاً** همان پیمایش استودیو (`storySegments` در `src/shared/storyWords.ts`) را انجام دهد. حالت‌های ۰ و ۱ متن کامل سطر را نشان می‌دهند، نه واژه‌ها را؛ پس باید جای هر واژه را در متن پیدا کرد:

```kotlin
/**
 * Character ranges of `line.text` to draw bold. Walks `words` in order: each `text`
 * is searched from the end of the previous match, case-sensitive first, then
 * ignoring case. A word that cannot be found is skipped; the text is never altered.
 */
internal fun storyBoldRanges(line: StoryLine): List<IntRange> {
    val ranges = mutableListOf<IntRange>()
    var cursor = 0
    for(word in line.words) {
        if(word.text.isEmpty()) continue
        var at = line.text.indexOf(word.text, cursor)
        if(at < 0) at = line.text.indexOf(word.text, cursor, ignoreCase = true)
        if(at < 0) continue
        if(word.fromSong) ranges += at until at + word.text.length
        cursor = at + word.text.length
    }
    return ranges
}
```

- **مهم:** واژهٔ پیدانشده `cursor` را جلو نمی‌برد، و واژهٔ بدون `lexemeId` هم `cursor` را جلو می‌برد. این‌طور تکرارها درست پیدا می‌شوند (`the step and the step`: فقط `step` اول، اگر فقط آن `lexemeId` دارد).
- **برای prose** (صفحه‌های رشته‌ای) `words` خالی است و هیچ چیز Bold نمی‌شود.

---

## ۴. نمایش (`ui/SongStory.kt`، تابع `StoryPageText` حدود خط ۴۰۶)

### حالت ۰ و ۱ (متن سطر)
به‌جای `Text(line.text, …)` (حدود خط ۴۳۵):

```kotlin
val styled = remember(line) {
    buildAnnotatedString {
        append(line.text)
        storyBoldRanges(line).forEach { addStyle(SpanStyle(fontWeight = FontWeight.Bold), it.first, it.last + 1) }
    }
}
Text(styled, fontFamily = FontFamily.Serif, fontSize = font, lineHeight = lineHeight, textAlign = TextAlign.Center)
```

ترجمهٔ سطر (`mode == 1`) Bold **نشود**.

### حالت ۲ (واژه‌به‌واژه)
در `FlowRow` (حدود خط ۴۲۷):

```kotlin
Text(word.text, fontFamily = FontFamily.Serif, fontSize = font, textAlign = TextAlign.Center,
    fontWeight = if(word.fromSong) FontWeight.Bold else null)
```

- معنای زیر واژه Bold **نشود**.
- **دسترس‌پذیری:** روی `Column` هر واژهٔ آهنگ `Modifier.semantics { stateDescription = tr("واژهٔ آهنگ", "Song word") }` بگذار. در حالت ۰ و ۱ متن کامل سطر یک گره است؛ لازم نیست چیزی اعلام شود و متن نباید تکه‌تکه خوانده شود. رفتار فعلی TalkBack (کلیک «پخش از این سطر») دست نخورد.

### نکته‌ها
- **وزن:** دقیقاً `FontWeight.Bold` (700). وزن پایهٔ متن داستان همان فعلی (Normal) بماند.
- **رنگ:** همان رنگ `ink`. پس‌زمینهٔ سطر در حال روایت (`activeIndex`) روی واژهٔ Bold هم درست باشد. Bold ثابت است و با زمان عوض نمی‌شود.
- **صفحه‌بندی:** `StoryViewport` (حدود خط ۳۸۴) ارتفاع هر سطر را با **همان** `StoryPageText` اندازه می‌گیرد. چون Bold داخل `StoryPageText` است، اندازه‌گیری خودبه‌خود درست می‌ماند. Bold را فقط در یکی از دو مسیر نگذار، وگرنه صفحه‌ها سرریز می‌کنند.
- **سه رنگ کاغذ** (سفید، کرم، تیره) و **سه اندازهٔ فونت** را نگاه کن. فونت Serif باید Bold واقعی یا synthetic bold خوانا داشته باشد، برای همهٔ زبان‌های داستان.
- اگر متن داستان جای دیگری هم با `words` نمایش داده می‌شود (با جست‌وجوی `.words` پیدا کن)، همان قاعده را آن‌جا هم بگذار. اگر لازم نیست، در گزارش بنویس.

### چیزهایی که عوض **نمی‌شوند**
- Bold لیریک (`highlights`)، برگهٔ «★ مهم‌ترین‌های این آهنگ»، سینک روایت، ری‌تاک.
- لمس واژهٔ داستان کار تازه‌ای نمی‌کند (کارت لغت باز نمی‌شود). اگر خواستی، در گزارش پیشنهاد بده.

---

## ۵. تست‌ها (لازم)

در `StorySyncTest.kt`:
- **parser:** `words[].lexemeId` خوانده می‌شود؛ نبودنش `null` است؛ prose هیچ `words` ندارد.
- **`storyBoldRanges`** با همان نمونه‌های تست استودیو (`tests/story-bold.test.ts`):
  - `"One quiet step starts the night."` با `quiet` و `step` دارای `lexemeId` ← دو بازه، دقیقاً روی `quiet` و `step`.
  - `"HOPE, then quiet... and hope."` با واژه‌های `Hope`(link)، `missing`(link)، `quiet`(link)، `hope.`(link) ← `HOPE` (بدون حساسیت به بزرگی)، `quiet` و `hope.` Bold؛ `missing` نادیده گرفته می‌شود و علامت‌ها بیرون می‌مانند.
  - `"the step and the step"` با فقط `step` اول دارای link ← فقط بازهٔ `4..7`.
  - سطر بدون `words` یا بدون هیچ `lexemeId` ← فهرست خالی.

در `PackInstallValidationTest.kt`:
- درس با `words[].lexemeId` معتبر (کارت هست و روی لیریک زبان آهنگ وصل است) ← نصب می‌شود.
- `lexemeId` ناشناخته ← رد می‌شود.
- `lexemeId` کارتی که فقط روی سطر لیریک خارجی وصل است یا هیچ‌جا وصل نیست ← رد می‌شود.
- کلید ناشناختهٔ دیگر روی واژهٔ داستان (مثلاً `"bold": true`) ← همچنان رد می‌شود.

**نمونهٔ طلایی:** فایل `contracts/fixtures/android-0.1.7-sample.lesson.json` از ریپوی استودیو را در تست‌ها کپی کن (مثلاً `src/test/resources/`). این دقیقاً همان `lesson.json` است که استودیو 1.0.31 در بسته می‌گذارد (`release`، `highlights` و `words[].lexemeId` روی `quiet`، `step` و `Hope`). تست کن که:
- اعتبارسنج نصب (اسکیما + معنایی) آن را **بدون خطا** می‌پذیرد؛
- `lessonStory()` برای سطر اول دقیقاً بازه‌های `quiet` و `step` را Bold می‌دهد.

همهٔ تست‌های قبلی، به‌خصوص `StoryPaginationTest`، سبز بمانند.

---

## ۶. تحویل

- این کار همراه «نصب آهنگ بدون latest.json» و «Bold لیریک» در **یک نسخه: 0.1.7 (versionCode 8)** منتشر می‌شود.
- `docs/STATUS.md` و `docs/interop/SONG_HIGHLIGHTS.md` (یا سند قرارداد داستان) را با فیلد تازه و قاعدهٔ Bold به‌روز کن.
- یک اسکرین‌شات (یا توضیح دقیق) از صفحهٔ داستان با واژهٔ Bold در حالت ۰ و ۲، روی کاغذ روشن و تیره، در گزارش بگذار.
- **در گزارش، نسخهٔ دقیق اپ (versionName و versionCode) را که این فیلد را می‌پذیرد بنویس** تا اپراتور آن را حداقل نسخهٔ لازم کند؛ کاربرانِ نسخه‌های قبلی بسته‌های تازهٔ آهنگ را نمی‌توانند نصب کنند.
- خلاصهٔ تغییرات و commit را گزارش بده.
