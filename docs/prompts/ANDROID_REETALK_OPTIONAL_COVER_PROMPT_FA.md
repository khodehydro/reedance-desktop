# پرامپت ایجنت اندروید: کاور در بستهٔ ری‌تاک اختیاری شود

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند. همهٔ مسیرها و شماره‌خط‌ها از شاخهٔ `arena/52f06eda-reedance-android` در کامیت `5c39f7f` برداشته شده‌اند (نسخهٔ 0.1.4، versionCode 5). اگر شماره‌خط‌ها جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. از Reedance Studio نسخهٔ **1.0.24** به بعد، **کاور داخل بستهٔ ری‌تاک اختیاری است**. اپ تصویر هر سناریو را از لینک کاتالوگ (`coverUrl`) نشان می‌دهد، و کاربر آن را قبل از دانلود بسته می‌بیند. پس بسته دیگر مجبور نیست تصویر را با خودش بیاورد.

دو شکل بسته از این به بعد معتبر است:

| شکل | فایل‌های داخل ZIP | `dialogue.json` → `media` |
| --- | --- | --- |
| بدون کاور (جدید) | `dialogue.json`، `audio.(mp3\|m4a\|wav)` | فقط `audio` (کلید `cover` وجود ندارد) |
| با کاور (مثل قبل) | `dialogue.json`، `audio.*`، `cover.(jpg\|png\|webp)` | `audio` و `cover` |

**قاعده:** اگر `media.cover` در `dialogue.json` باشد، فایل کاور باید داخل بسته باشد و هش، MIME و ابعاد آن مثل قبل بررسی شود. اگر نباشد، **هیچ** فایل `cover.*` نباید داخل بسته باشد. استودیو هر دو حالت را همین‌طور می‌سازد و خودش بررسی می‌کند.

**مشکل فعلی:** نسخهٔ 0.1.4 بستهٔ بدون کاور را رد می‌کند و هرگز نصبش نمی‌کند.

---

## جاهایی که باید عوض شوند

### ۱. `install/StrictPackZip.kt` خط 58

```kotlin
require(if(reeTalk) covers == 1 && stories == 0 else covers <= 1 && stories <= 1)
```

برای ری‌تاک `covers <= 1` شود (`stories == 0` بماند):

```kotlin
require(if(reeTalk) covers <= 1 && stories == 0 else covers <= 1 && stories <= 1)
```

### ۲. `install/ReeTalkInstaller.kt`

- خط 18: `InstalledReeTalk(val dialogue: JsonObject, val audio: File, val cover: File)` شود `val cover: File?`.
- خط 64 (`install`): `File(active, result.cover.name)` شود `result.cover?.let { File(active, it.name) }`.
- خطوط 81 تا 85 (`readContent`):
  - کاور را فقط وقتی بخوان که `media.has("cover")` باشد.
  - اگر هست، همان شرط‌های فعلی (نام مجاز، `parentFile == dir`، `isFile`) را نگه دار.
  - مجموعهٔ فایل‌های پوشه باید دقیقاً `setOf("dialogue.json", audio.name) + listOfNotNull(cover?.name)` باشد.
  - اگر `media.cover` نیست ولی فایل `cover.*` در پوشه هست، بسته را **رد کن**.
- خطوط 90 تا 98 (`verifyMedia`):
  - حلقهٔ بررسی هش و MIME فقط برای جفت‌های غیر null اجرا شود.
  - بررسی ابعاد با `BitmapFactory` (حداکثر 4096) فقط وقتی کاور هست.

### ۳. `ui/DialogueLearning.kt` خط 203

`artworkPath = cover.path` شود `artworkPath = cover?.path`. فیلد `DialogueDemo.artworkPath` از قبل `String?` است (`DialogueDemo.kt` خط 14).

### ۴. نمایش تصویر در خواننده (`ui/DialogueReader.kt` خط 359)

`installedArtwork(demo.artworkPath, size)` وقتی مسیر null است باید جایگزین داشته باشد. ترتیب پیشنهادی:

1. کاور داخل بسته، اگر هست؛
2. وگرنه `coverUrl` همان سناریو از کاتالوگ (`ReeTalkScenario.coverUrl` در `ReeTalkCatalog.kt` خط 63)، با همان کامپوننت `ReeTalkCatalogCover` / `RemoteCover` که در فهرست استفاده می‌شود؛
3. وگرنه drawable پیش‌فرض فعلی (`R.drawable.dialogue_art_daily`).

این کار معمولاً یعنی `coverUrl` سناریو را به `DialogueDemo` (فیلد تازه، مثلاً `artworkUrl: String? = null`) یا مستقیم به خواننده برسانی.

---

## تست‌ها

در `PackInstallValidationTest.kt` (یا یک فایل تازه) این موارد را اضافه کن:

- `StrictPackZip.extract(zip("dialogue.json", "audio.mp3"), out, reeTalk = true)` موفق شود.
- `zip("dialogue.json", "audio.mp3", "cover.jpg")` با `reeTalk = true` مثل قبل موفق شود.
- دو کاور (`cover.jpg` و `cover.png`) با `reeTalk = true` رد شود.
- `readContent` / `validateReeTalk`:
  - `dialogue.json` بدون `media.cover` در پوشه‌ای که فقط `dialogue.json` و صوت دارد پذیرفته شود؛
  - همین `dialogue.json` در پوشه‌ای که `cover.jpg` اضافه دارد رد شود.
- تست‌های فعلی بستهٔ با کاور باید بدون تغییر سبز بمانند.

---

## سازگاری و انتشار

- بسته‌هایی که الان منتشر شده‌اند همه کاور دارند و باید مثل قبل نصب شوند.
- تا این نسخهٔ اندروید منتشر نشده، استودیو برای سناریوهای منتشرشده باز هم کاور می‌گذارد. بعد از انتشار، اپراتور می‌تواند بستهٔ بدون کاور بسازد.
- `versionCode` و `versionName` را طبق روال ریپو بالا ببر و در یادداشت انتشار بنویس: «بستهٔ ری‌تاک بدون کاور پذیرفته می‌شود؛ تصویر از لینک کاتالوگ نمایش داده می‌شود».
