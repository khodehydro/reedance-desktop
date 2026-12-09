# پرامپت ایجنت اندروید: به‌روزرسانی کامل آهنگ‌ها برای Reedance Studio 1.0.31 (نسخهٔ 0.1.7)

> **راهنمای استفاده برای صاحب پروژه:** همین فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند. سه پرامپت جزئی که این‌جا به آن‌ها ارجاع می‌شود در ریپوی استودیو هستند و ایجنت خودش آن‌ها را می‌خواند؛ لازم نیست جدا بفرستید.
> مسیرها و شماره‌خط‌ها از شاخهٔ `arena/52f06eda-reedance-android`، کامیت `5874501` برداشته شده‌اند (نسخهٔ 0.1.6، versionCode 7). اگر جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن.

---

## شروع پرامپت

### ۱. نقش و هدف

تو ایجنت اندروید **Reedance** هستی. Reedance Studio از نسخهٔ **1.0.31** بستهٔ هر آهنگ را **همیشه** این‌طور می‌سازد؛ هیچ گزینه‌ای در استودیو برای خاموش کردن این‌ها نیست:

| چه چیزی | کجا | اندروید 0.1.6 |
|---|---|---|
| انتشار فقط `.rdpack` (بدون `latest.json` و `manifests/`) + `cover.jpg` کنارش | پوشهٔ آرشیو، لینک در پنل (`packageUrl`، `imageUrl`) | **نصب نمی‌کند** (manifest لازم دارد) |
| `release` (نسخه داخل درس) | ریشهٔ `lesson.json` | **رد می‌کند** (کلید ناشناخته) |
| `highlights` (مهم‌ها) | ریشهٔ `lesson.json` | می‌پذیرد |
| واژه‌های مهم لیریک Bold | بدون فیلد تازه؛ از `highlights.vocabulary` و `lexemeId` توکن‌ها | زیرخط نقطه‌چین نشان می‌دهد |
| `lexemeId` روی واژه‌های داستان (واژهٔ آهنگ ← Bold) | `story.pages[].lines[].words[]` | **رد می‌کند** (کلید ناشناخته) |

پس **هیچ بستهٔ آهنگ تازه‌ای روی 0.1.6 نصب نمی‌شود.** کار تو: هر سه بخش زیر را در **یک نسخه، 0.1.7 (versionCode 8)**، پیاده و منتشر کنی تا اپراتور آن را حداقل نسخهٔ لازم کند.

---

### ۲. منابعی که اول باید کامل بخوانی

```bash
git clone --branch arena/0bd4efcc-reedance-desktop --depth 1 https://github.com/khodehydro/reedance-desktop /tmp/reedance-desktop
```

از این کلون:
1. **پرامپت‌های جزئی** (دستورالعمل دقیق هر بخش، با کد و تست):
   - بخش «الف»: `docs/prompts/ANDROID_PACK_ONLY_SONGS_PROMPT_FA.md`
   - بخش «ب»: `docs/prompts/ANDROID_LYRIC_BOLD_PROMPT_FA.md`
   - بخش «ج»: `docs/prompts/ANDROID_STORY_BOLD_PROMPT_FA.md`
2. **قراردادها:**
   - `contracts/lesson-release.fragment.json` (بلوک `release`)؛
   - `contracts/lesson-story-words.fragment.json` (`lexemeId` روی `storyGloss`)؛
   - `contracts/lesson-highlights.fragment.json` (در 0.1.6 ادغام شده؛ فقط مقایسه کن)؛
   - `docs/ANDROID_PACK_SPEC.md` بخش ۵ و ۶؛
   - `docs/interop/SONG_HIGHLIGHTS_FA.md` بخش ۶ (Bold لیریک) و ۷ (Bold داستان).
3. **نمونهٔ طلایی:** `contracts/fixtures/android-0.1.7-sample.lesson.json`. این دقیقاً `lesson.json`ی است که استودیو 1.0.31 در بسته می‌گذارد و هر سه فیلد تازه را دارد. یک تست در استودیو تضمین می‌کند که با خروجی واقعی یکی بماند.

اگر بین این راهنما و پرامپت‌های جزئی تفاوتی دیدی، **این راهنما** درست است: هر جا پرامپت جزئی از «گزینهٔ تنظیمات استودیو» یا «وقتی اپراتور روشن کرد» حرف می‌زند، بدان که از 1.0.31 آن داده **همیشه** در بسته هست.

---

### ۳. بخش‌ها

#### الف) نصب بستهٔ آهنگ بدون `latest.json` و بلوک `release`
جزئیات: `ANDROID_PACK_ONLY_SONGS_PROMPT_FA.md`.
- فرگمنت `release` را در `assets/lesson.schema.json` ادغام کن (`properties.release` و `$defs.release`).
- قاعدهٔ معنایی: `release.contentVersionCode` = عدد `v000008` نام فایل؛ وگرنه رد.
- مسیر نصب مستقیم از `packageUrl` در `install/PackInstaller.kt`: الگوی نام فایل، anti-rollback پیش از دانلود، HTTPS و `allowedHosts`، سقف ۲۵۶ MiB، بررسی SHA-256 با نام فایل، رمزگشایی `enc-main`، اعتبارسنجی، و ثبت در `SeenManifest` فقط بعد از موفقیت.
- مسیر امضاشدهٔ قدیمی (`manifestUrl`/`manifestAsset`) و `installBundled` و **ری‌تاک** دست نخورند.

#### ب) Bold واژه‌های مهم در لیریک
جزئیات: `ANDROID_LYRIC_BOLD_PROMPT_FA.md`.
- توکن لیریک Bold است ⇔ `lexemeId` دارد، آن `lexemeId` در `highlights.vocabulary` است، و سطر خارجی نیست.
- `ui/LyricLine.kt`: زیرخط نقطه‌چین (`importantWordUnderline`) ← `FontWeight.Bold`. `stateDescription` «واژهٔ مهم» بماند.
- تابع خالص `isBoldLyricToken(...)` در `domain/LessonHighlights.kt` و تست‌هایش.

#### ج) Bold واژه‌های آهنگ در داستان
جزئیات: `ANDROID_STORY_BOLD_PROMPT_FA.md`.
- `lexemeId` را به `$defs.storyGloss.properties` اضافه کن (`additionalProperties: false` بماند).
- `install/LessonValidation.kt`: `words[].lexemeId` باید در `vocabulary` باشد **و** روی دست‌کم یک توکن لیریکِ سطر زبان آهنگ آمده باشد؛ وگرنه رد.
- `ui/StorySync.kt`: `StoryGloss.lexemeId`، خواندنش در `lessonStory()`، و تابع خالص `storyBoldRanges(line)` با **همان** پیمایش استودیو.
- `ui/SongStory.kt` → `StoryPageText`: حالت ۰ و ۱ با `AnnotatedString` و `FontWeight.Bold`؛ حالت ۲ واژه‌های دارای `lexemeId` Bold؛ ترجمه‌ها Bold نشوند؛ صفحه‌بندی با همان `StoryPageText` اندازه بگیرد.

---

### ۴. تغییرهای اسکیمای اپ (`android/app/src/main/assets/lesson.schema.json`)، یک‌جا

1. `properties.release` = `{"$ref":"#/$defs/release"}` و `$defs.release` = همان تعریف `contracts/lesson-release.fragment.json`.
2. `$defs.storyGloss.properties.lexemeId` = `{"$ref":"#/$defs/lexemeId"}`.
3. `highlights` از 0.1.6 هست؛ فقط با فرگمنت استودیو مقایسه کن.

هیچ `additionalProperties: false` را برندار. اگر کپی دیگری از اسکیما در تست‌ها هست، آن را هم به‌روز کن. یک تست بنویس که هر سه فرگمنت استودیو در اسکیمای اپ ادغام شده‌اند.

---

### ۵. ترتیب کار و کامیت‌ها

1. **اسکیما و اعتبارسنج** (بخش ۴، و قاعده‌های معنایی «الف» و «ج») + تست نمونهٔ طلایی. کامیت: `Accept Studio 1.0.31 song lessons: release, story word lexemeId`.
2. **نصب مستقیم** («الف»). کامیت: `Install song packs straight from packageUrl (no latest.json)`.
3. **Bold لیریک** («ب»). کامیت: `Bold key words in the lyrics`.
4. **Bold داستان** («ج»). کامیت: `Bold song words in the story`.
5. **نسخه و مستندات** (بخش ۷). کامیت: `0.1.7 (8)`.

روی شاخه‌ای کار کن که تسک به تو داده است. شاخهٔ دیگری نساز.

---

### ۶. پذیرش (همه لازم)

**تست‌های واحد:**
- **نمونهٔ طلایی** (`android-0.1.7-sample.lesson.json`، کپی در `src/test/resources/`): اعتبارسنج نصب (اسکیما + معنایی) بدون خطا می‌پذیرد؛ `release.contentVersionCode` = 8؛ `highlights` خوانده می‌شود؛ در داستان، سطر اول دقیقاً `quiet` و `step` و سطر دوم `Hope` Bold است؛ در لیریک، `keep` و `step` Bold است.
- درس 0.1.6 (بدون `release` و بدون `lexemeId` داستان) همچنان معتبر است و مثل قبل نمایش داده می‌شود.
- کلید ناشناختهٔ دیگر (داخل `release`، روی واژهٔ داستان، یا در ریشه) همچنان رد می‌شود.
- تست‌های جزئی هر سه پرامپت.
- همهٔ تست‌های قبلی سبز بمانند (به‌خصوص `PackInstallValidationTest`، `StoryPaginationTest`، `LyricLayoutTest`، `LyricAutoScrollTest`، `LessonHighlightsTest`).

**بررسی دستی** (روی دستگاه یا شبیه‌ساز، با بستهٔ واقعی از Studio 1.0.31 اگر در دسترس است):
- نصب آهنگ از `packageUrl` بدون `latest.json`؛ نصب دوبارهٔ همان نسخه «نصب است» می‌گوید؛ نسخهٔ کمتر رد می‌شود.
- لیریک: واژه‌های مهم Bold در هر سه حالت نمایش و حالت تک‌سطری؛ رنگ کارائوکه درست.
- داستان: واژه‌های آهنگ Bold در حالت ۰، ۱ و ۲؛ سه رنگ کاغذ؛ سه اندازهٔ فونت؛ صفحه‌بندی بدون سرریز؛ روایت و پرش با لمس سطر مثل قبل.
- TalkBack: «واژهٔ مهم» در لیریک، «واژهٔ آهنگ» در حالت ۲ داستان.
- ری‌تاک و آهنگ‌های قدیمی با `latest.json` مثل قبل.

**CI:** اگر CI از قبل قرمز است (در 0.1.6 بود)، علتش را پیدا کن. اگر ربطی به این کار ندارد، در گزارش جدا بنویس؛ ولی تست‌های این کار باید محلی سبز باشند.

---

### ۷. تحویل

- `versionName = "0.1.7"`، `versionCode = 8`.
- `docs/STATUS.md` و `docs/interop/`: نصب مستقیم، `release`، Bold لیریک (به‌جای زیرخط) و Bold داستان.
- یادداشت انتشار (فارسی و انگلیسی): «آهنگ‌ها مستقیم از لینک بسته نصب می‌شوند؛ واژه‌های مهم در متن آهنگ و واژه‌های آهنگ در داستان پررنگ‌اند.»
- **گزارش:**
  - نسخهٔ دقیق (versionName/versionCode) که بسته‌های Studio 1.0.31 را می‌پذیرد. **اپراتور باید آن را حداقل نسخهٔ لازم کند**، چون کاربران نسخه‌های قبلی بسته‌های تازهٔ آهنگ را نمی‌توانند نصب کنند.
  - فهرست کامیت‌ها و خلاصهٔ هر بخش.
  - اسکرین‌شات یا توضیح دقیق: لیریک با واژهٔ Bold، داستان در حالت ۰ و ۲، روشن و تیره.
  - هر جا از پرامپت‌های جزئی عدول کردی و چرا.

### ۸. خارج از این کار
- ری‌تاک (هیچ تغییری).
- لیریک شناور روی صفحه (`media/PlaybackLyricsOverlay.kt`).
- باز شدن کارت لغت با لمس واژهٔ داستان (فقط اگر خواستی، در گزارش پیشنهاد بده).
- علامت‌گذاری گرامر مهم داخل متن.
