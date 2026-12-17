# ReeView در اندروید: راهنمای کامل ایجنت اندروید

> قرارداد `urn:reedance:reeview:v1` (Studio 1.0.51) · اپ هدف: **Android 0.1.10 (versionCode 11)**، از روی 0.1.9 (کد 10)
> همهٔ فایل‌های مرجع در ریپوی دسکتاپ `khodehydro/reedance-desktop` هستند (جدول §۲).
> این راهنما جای بخش ۳ فایل [`REEVIEW_FA.md`](REEVIEW_FA.md) را می‌گیرد. هر جا این دو با هم فرق داشتند، این فایل معتبر است.

این سند برای ایجنتی است که پشتیبانی ReeView را به اپ اندروید اضافه می‌کند. همهٔ عددها، نام فایل‌ها، قاعده‌ها و پیام‌ها نهایی‌اند. اگر در کد اندروید چیزی با این سند نخواند، اول §۱۵ (حالت‌های مرزی) را ببین، بعد بپرس. حدس نزن.

## فهرست

- [۰. خلاصه در ده خط](#۰-خلاصه-در-ده-خط)
- [۱. تصمیم‌های قطعی](#۱-تصمیمهای-قطعی)
- [۲. فایل‌های مرجع](#۲-فایلهای-مرجع)
- [۳. بسته (`.rdpack`) و ZIP](#۳-بسته-rdpack-و-zip)
- [۴. `reeview.json` فیلد به فیلد](#۴-reeviewjson-فیلد-به-فیلد)
- [۵. اعتبارسنجی: schema و قاعده‌های RV](#۵-اعتبارسنجی-schema-و-قاعدههای-rv)
- [۶. رسانه: کلیپ‌های MP4](#۶-رسانه-کلیپهای-mp4)
- [۷. نصب‌کننده `ReeViewInstaller`](#۷-نصبکننده-reeviewinstaller)
- [۸. کاتالوگ](#۸-کاتالوگ)
- [۹. شناسه‌ها، لایتنر، نشان‌ها و نتیجه‌ها](#۹-شناسهها-لایتنر-نشانها-و-نتیجهها)
- [۱۰. صفحه‌ها و رفتار](#۱۰-صفحهها-و-رفتار)
- [۱۱. پیشرفت](#۱۱-پیشرفت)
- [۱۲. فیکسچرهای واقعی](#۱۲-فیکسچرهای-واقعی)
- [۱۳. تست‌ها](#۱۳-تستها)
- [۱۴. فهرست تغییر فایل‌ها و انتشار 0.1.10](#۱۴-فهرست-تغییر-فایلها-و-انتشار-0110)
- [۱۵. حالت‌های مرزی و پرسش‌ها](#۱۵-حالتهای-مرزی-و-پرسشها)
- [۱۶. پرامپت آماده برای ایجنت اندروید](#۱۶-پرامپت-آماده-برای-ایجنت-اندروید)

---

## ۰. خلاصه در ده خط

1. ReeView نوع سوم محتواست، کنار آهنگ و ری‌تاک. هر فیلم یا هر قسمت سریال **یک بسته** دارد که در آن ۵ تا ۳۵ «کارت» هست. هر کارت یک صحنهٔ کوتاه (یک کلیپ MP4) است با ۲ تا ۵ جمله و واژه، گرامر، جمله‌ها و اصطلاحات، نکته و سؤال.
2. بسته همان کانتینر `RDPACK1` با AES-GCM و کلید `enc-main` آهنگ‌ها و ری‌تاک است. `PackInstaller.decrypt` بدون تغییر کار می‌کند.
3. داخل ZIP فقط این‌ها هست: `reeview.json` و `clip-c-1.mp4` تا `clip-c-N.mp4`. یعنی ۲ تا ۳۶ فایل.
4. `StrictPackZip` یک پروفایل سوم `reeView` می‌گیرد (§۳.۴). کد آهنگ و ری‌تاک دست نمی‌خورد.
5. اعتبارسنجی دو قسمت دارد. اول schema، با یک فایل شمای خودبسنده که آماده است: `contracts/reeview.android.schema.json` → `assets/reeview.schema.json`. این فایل را همان `LessonValidation` موجود اجرا می‌کند. بعد ۱۲ قاعدهٔ معنایی RV1 تا RV12 (§۵).
6. برای هر کلیپ این‌ها بررسی می‌شود: هش sha256، `ftyp`، داشتن ویدئو و صدا، عرض و ارتفاع، و مدت با خطای حداکثر ±1000 میلی‌ثانیه (§۶).
7. نصب‌کننده الگوی `ReeTalkInstaller` را تکرار می‌کند: پوشهٔ `reeview/<movieId>-<sha>`، رکورد `.state`، بدون بازگشت به نسخهٔ قدیمی‌تر، و جابه‌جایی اتمیک (§۷).
8. کاتالوگ یک فایل داخل اپ است: `assets/reeview_catalog.json`. بدون sha256، حجم و نسخه هیچ دانلودی شروع نمی‌شود (§۸).
9. صفحهٔ کارت این‌ها را دارد: پلیر ویدئو با `FLAG_SECURE` و زیرنویس روی تصویر، و هفت تب «جمله‌ها»، «کلمه‌به‌کلمه»، «واژگان»، «گرامر»، «جمله‌ها و اصطلاحات»، «نکته‌ها» و «تمرین» (از Studio 1.0.74 گرامر، جمله‌ها/اصطلاحات و نکته‌ها تب‌های جدا هستند). با زدن هر جمله **فقط صدای** همان جمله از خود کلیپ پخش می‌شود (§۱۰).
10. پایگاه Room تغییر نمی‌کند و در نسخهٔ 4 می‌ماند. لایتنر، نشان‌ها و نتیجه‌ها همان جدول‌ها را با شناسهٔ `reeview:<movieId>` استفاده می‌کنند. پیشرفت کارت‌ها در SharedPreferences ذخیره می‌شود (§۹ و §۱۱).

---

## ۱. تصمیم‌های قطعی

| # | تصمیم | چرا |
|---|---|---|
| D1 | **Room دست نمی‌خورد** (نسخهٔ 4 می‌ماند و `MIGRATION_4_5` ساخته نمی‌شود). `ReviewCard`، `Bookmark` و `QuizResult` همان جدول‌ها هستند و فقط `songId` فضای نام `reeview:` می‌گیرد. | مهاجرت پایگاه پرریسک‌ترین تغییر اپ است. ستون‌های فعلی برای ReeView کافی‌اند. |
| D2 | پیشرفت کارت‌ها (دیده‌شده، تمرین‌شده، آخرین کارت) در SharedPreferences `reeview_progress` است، مثل `VoicesProgressStore`. | داده کوچک و محلی است و به جست‌وجوی SQL نیازی ندارد. |
| D3 | شمای ReeView **یک فایل خودبسنده** است (`reeview.schema.json`). تعریف‌های درس آهنگ (word، grammarItem، phrase، question و…) داخل همین فایل ادغام شده‌اند و همهٔ `$ref`ها به شکل `#/$defs/...` هستند. | `LessonValidation` فقط `$ref` محلی را می‌فهمد. فایل را استودیو می‌سازد و تست استودیو نشان می‌دهد که فقط کلیدواژه‌های پشتیبانی‌شدهٔ اندروید در آن هست. |
| D4 | اپ **دقیقاً همان قاعده‌هایی** را اجرا می‌کند که استودیو هنگام ساختن بسته اجرا می‌کند (schema + RV1 تا RV12)، نه بیشتر. شمار کارت‌ها (۵ تا ۳۵)، شمار جمله‌ها (۲ تا ۵) و قاعده‌های کیفیت W* فقط کار استودیو هستند. | نباید پیش بیاید که استودیو بسته‌ای را بپذیرد و اپ ردش کند. حد سخت را schema می‌گذارد: ۱ تا ۳۵ کارت و ۱ تا ۱۶ جمله. |
| D5 | **(بازنویسی 1.0.62، طبق [`PREMIUM_ACCESS_ANDROID_FA.md`](PREMIUM_ACCESS_ANDROID_FA.md) P10)** نوع دسترسی از `access.tier` خود بسته است (اجباری؛ بستهٔ بی‌`access` رد می‌شود) و رکورد کاتالوگ باید با آن برابر باشد (`premium` = `paid`). فیلم پریمیوم فقط با اشتراک دانلود می‌شود. اگر بسته نصب باشد و اشتراک تمام شود، `LessonAccess.limit("reeview") = 0`: **هیچ** کارتی باز نیست (کارت اول هم نه). | خواستهٔ محصول: کل محتوای پریمیوم تا تمدید قفل است؛ پیش‌نمایش وجود ندارد. |
| D6 | پلیر کارت و صفحهٔ کارت با `FLAG_SECURE` قفل‌اند (`SecureWindow`). روی `SurfaceView` هم `setSecure(true)` صدا زده می‌شود. | محتوای فیلم دارای حق نشر است. |
| D7 | پخش جمله فقط صوتی است: همان فایل `clip-c-N.mp4`، با یک ExoPlayer جدا، تراک ویدئو خاموش، و clipping از `startMs` تا `endMs` همان جمله. | خواستهٔ قطعی محصول. این روش کلیپ جدا یا فایل صوتی جدا لازم ندارد. |
| D8 | به وابستگی تازه نیازی نیست. ویدئو با `ExoPlayer.setVideoSurfaceView` روی یک `SurfaceView` داخل `AndroidView` نمایش داده می‌شود و `media3-ui` لازم نیست. | APK کوچک می‌ماند و ریسک نسخهٔ کتابخانه هم نیست. |
| D9 | زمان جمله‌ها در `reeview.json` **نسبت به شروع کلیپ همان کارت** است (0 یعنی اولین فریم کلیپ). `sourceStartMs` و `sourceEndMs` فقط برای اطلاع‌اند. | استودیو هنگام انتشار زمان‌ها را نسبی می‌کند. |
| D10 | کدک ویدئوی کلیپ معمولاً H.264 است ولی می‌تواند HEVC باشد: استودیو اگر روی سیستم اپراتور H.264 نسازد، HEVC می‌سازد. اپ **کدک را محدود نمی‌کند** و فقط بررسی می‌کند که ویدئو و صدا وجود داشته باشند. صدا همیشه AAC استریو با ۴۸ کیلوهرتز است. | `src/renderer/reeview/media.ts`: `getFirstEncodableVideoCodec(["avc","hevc"])`. |

---

## ۲. فایل‌های مرجع

همهٔ مسیرها نسبت به ریشهٔ ریپوی دسکتاپ هستند.

| فایل | چیست | در اندروید |
|---|---|---|
| `contracts/reeview.android.schema.json` | شمای خودبسندهٔ `reeview.json`، ساختهٔ `npm run schema:reeview-android` | عیناً کپی کن در `android/app/src/main/assets/reeview.schema.json` و `contracts/reeview/reeview.android.schema.json` |
| `contracts/reeview.schema.json` | شمای اصلی (پیش‌نویس + منتشرشده، با `$ref` به `urn:reedance:lesson:v1`) | فقط برای مطالعه؛ در اپ استفاده نکن |
| `contracts/fixtures/android-packs/reeview/` | ۸ بستهٔ واقعی، `reeview.v1.json` و `index.json` (۱۳ حالت پذیرش) | کپی در `android/app/src/test/resources/reeview/` (§۱۲) |
| `contracts/fixtures/reeview-lighthouse.reeview.json` | پیش‌نویس منبع فیکسچرها (زمان‌ها نسبت به فیلم) | لازم نیست |
| `src/main/packCheck.ts` | قاعده‌های اپ‌طرف، نوشته‌شده با TypeScript: `inspectPack`، `decideUpdate`، `checkAgainstCatalog` (شاخهٔ reeview) | مرجع رفتار نصب و دکمه‌ها |
| `src/main/reeviewValidation.ts` | `validatePublishedReeview`: schema + `clip.path` + زمان جمله داخل کلیپ | مرجع RV4 و RV6 |
| `src/shared/reeview.ts` → `reeviewRules` | قاعده‌های R1 تا R18 پیش‌نویس | مرجع RV1 تا RV12 (§۵.۳) |
| `src/main/crypto/zip.ts` | پروفایل ZIP `reeview` | مرجع §۳.۴ |
| `src/main/reeviewAndroidSchema.ts` | سازندهٔ شمای اندروید و فهرست کلیدواژه‌های مجاز | فقط برای مطالعه |
| `tests/reeview-fixtures.test.ts` | یک پورت TypeScript خط‌به‌خط از `LessonValidation.check` که شمای اندروید را روی فیکسچر و ۲۰ نسخهٔ خراب اجرا می‌کند | الگوی `ReeViewValidationTest` |
| `scripts/make-reeview-fixtures.ts` | سازندهٔ فیکسچرها (`FFMPEG=<path> npm run fixture:reeview`) | لازم نیست |

> هر بار که schema در استودیو عوض شود، فایل `reeview.android.schema.json` دوباره ساخته می‌شود و تست استودیو برابری آن را بررسی می‌کند. در اندروید، تست §۱۳ برابری asset با `contracts/reeview/` را بررسی می‌کند. این‌طوری کپی کهنه زود معلوم می‌شود.

---

## ۳. بسته (`.rdpack`) و ZIP

### ۳.۱ نام و مسیر

- در آرشیو استودیو: `<archive>/<lang>/<movieId>/v<NNNNNN>-<sha256>.rdpack`، مثلاً `en/en-the-lighthouse-keeper/v000001-c2fb…14ab.rdpack`.
- نام فایل همان الگوی `DirectSongPack` است: `^v([0-9]{6,10})-([a-f0-9]{64})\.rdpack$`. عدد، همان `contentVersionCode` است با حداقل ۶ رقم (صفر در ابتدا). هش، sha256 کل فایل رمزشده است.
- روی میزبان: `https://dl.reedance.ir/reeview/<lang>/<movieId>/<نام فایل>` (پیشنهاد). میزبان‌های مجاز همان سه میزبان ری‌تاک‌اند: `github.com`، `raw.githubusercontent.com` و `dl.reedance.ir`.
- نام ساده (مثل `01.rdpack`) هم پذیرفته است، به این شرط که کاتالوگ sha256 و حجم را داشته باشد (که برای ReeView همیشه اجباری است؛ §۸.۲). هیچ عددی از نام ساده خوانده نمی‌شود.

### ۳.۲ کانتینر

همان `RDPACK1` است: magic، طول شناسهٔ کلید، `enc-main`، nonce، طول متن باز (big-endian)، و بعد متن رمزشده با تگ ۱۶ بایتی GCM. `PackInstaller.decrypt(pack, zip, payload)` با `payload = {"package":{"encryptionKeyId":"enc-main"}}` همین الان درست کار می‌کند. حداکثر حجم کانتینر و متن باز **۲۵۶ مگابایت** (`268435456`) است. هر اجرای استودیو nonce تازه می‌سازد، پس دو خروجی از یک محتوا بایت‌ها و هش متفاوت دارند.

### ۳.۳ محتوای ZIP

| فایل | روش | حداکثر | توضیح |
|---|---|---|---|
| `reeview.json` | deflate (8) | 4 MiB | دقیقاً یکی |
| `clip-c-1.mp4` … `clip-c-35.mp4` | STORE (0) | 252 MiB هر فایل | برای هر کارت `c-N` یک فایل `clip-c-N.mp4` |

- هیچ فایل دیگری مجاز نیست: نه `lesson.json`، نه `dialogue.json`، نه `audio.*`، نه `cover.*`. فیلم کامل هرگز داخل بسته نیست.
- همه در ریشهٔ ZIP هستند. استودیو `version needed = 20` و `flags = 0` می‌نویسد، بدون ZIP64، extra و data descriptor. این همان قید ساختاری `StrictPackZip` است.
- جمع حجم باز همهٔ فایل‌ها حداکثر **252 MiB** است (برابر `ZIP_MAX_TOTAL` استودیو و حد فعلی `StrictPackZip`).
- نسبت فشرده‌سازی برای کلیپ‌ها همان `size <= compressed * 100` است. برای `reeview.json` استثنا دارد، مثل `lesson.json`.
- طولانی‌ترین نام `clip-c-35.mp4` با ۱۳ نویسه است، که در حد فعلی `1..17` جا می‌شود.

### ۳.۴ تغییر `StrictPackZip`

یک پارامتر تازه اضافه کن. رفتار آهنگ و ری‌تاک باید بایت‌به‌بایت همان بماند.

```kotlin
private val clipFile = Regex("clip-c-([1-9][0-9]?)\\.mp4")
private fun isClip(name: String) = clipFile.matchEntire(name)?.groupValues?.get(1)?.toInt()?.let { it in 1..35 } == true

suspend fun extract(zip: File, destination: File, reeTalk: Boolean = false, reeView: Boolean = false) {
    require(!(reeTalk && reeView))
    // ...
    // ReeView (REEVIEW_ANDROID_FA.md §3.3): reeview.json + 1..35 clips -> 2..36 entries.
    val count = input.u16()
    require(when { reeView -> count in 2..36; reeTalk -> count in 2..3; else -> count in 2..10 } && input.u16() == count)
    // ... inside the central-directory loop:
    val limit = if(reeView) when {
        name == "reeview.json" -> 4L * 1024 * 1024
        isClip(name) -> 252L * 1024 * 1024
        else -> error("Unexpected ZIP path")
    } else when(name) { /* existing table unchanged: reeview.json and clip-c-N.mp4 fall into else -> error */ }
    require(size in 1..limit && compressed in 1..268435456L)
    require(name in setOf("lesson.json", "dialogue.json", "reeview.json") || size <= compressed * 100)
    // ... after the loop:
    if(reeView) {
        require(entries.count { it.name == "reeview.json" } == 1)
    } else {
        /* existing song/ReeTalk checks unchanged (metadata, audio, covers, stories, voices) */
    }
    require(entries.sumOf { it.size } <= 252L * 1024 * 1024)
    // extraction loop unchanged
}
```

بعد از استخراج و خواندن `reeview.json`، نصب‌کننده مجموعهٔ فایل‌های پوشه را **دقیقاً** با مجموعهٔ اعلام‌شده مقایسه می‌کند (§۶.۱). این مقایسه فایل اضافه (`clip-c-6.mp4` بدون کارت c-6) و فایل گم‌شده را رد می‌کند.

---

## ۴. `reeview.json` فیلد به فیلد

مرجع دقیق شمای §۲ است. این جدول برای فهمیدن و نوشتن کد نمایش است.

### ۴.۱ ریشه

| فیلد | نوع | الزام | توضیح |
|---|---|---|---|
| `contentType` | `"reeview"` | ✓ | |
| `schemaVersion` | `1` | ✓ | |
| `contentVersionCode` | عدد صحیح ≥1 | ✓ | نسخهٔ بسته. باید با کاتالوگ و نام فایل یکی باشد (RV1) |
| `movieId` | رشته، `^(?:en\|es\|ko\|tr\|de\|fr\|ru)-[a-z0-9]+(?:-[a-z0-9]+)*$`، با طول 4 تا 80 | ✓ | شناسهٔ ثابت فیلم در همهٔ نسخه‌ها |
| `targetLanguage` | یکی از `en es ko tr de fr ru` | ✓ | |
| `locale` | مثل `en-US` | ✓ | |
| `level` | `A1` تا `C2` | ✓ | |
| `title` | `{fa, en}` | ✓ | |
| `work` | `{kind: movie\|animation\|series, originalTitle, year?, season?, episode?, studio?}` | ✓ | |
| `summaryFa` | رشته | ✓ | |
| `summaryEn` | رشته | – | |
| `speakers` | ۱ تا ۴۰ مورد `{id, name, nameFa?, gender?}` | ✓ | `gender` یکی از `male`، `female` یا `unknown` است |
| `cards` | ۱ تا ۳۵ کارت | ✓ | به ترتیب فیلم |

`unevaluatedProperties: false` است: هر کلید ناشناخته، در هر سطحی، کل بسته را رد می‌کند.

### ۴.۲ کارت

| فیلد | توضیح |
|---|---|
| `id` | `c-1`، `c-2`، … به ترتیب (RV4) |
| `titleFa`، `titleEn` | عنوان صحنه |
| `contextFa`، `contextEn?` | یک‌دو جمله دربارهٔ اینکه پیش از صحنه چه شده |
| `startMs`، `endMs` | زمان صحنه در فیلم اصلی، برابر `clip.sourceStartMs` و `clip.sourceEndMs`. **فقط برای اطلاع** |
| `clip` | `{path: "clip-c-N.mp4", mimeType: "video/mp4", durationMs 1000..300000, sha256, width 16..4096, height 16..4096, sourceStartMs, sourceEndMs}` |
| `lines` | ۱ تا ۱۶ جمله (§۴.۳) |
| `vocabulary` | ۰ تا ۱۵ مورد با شکل `word` درس آهنگ (`lexemeId`، `lemma`، `normalizedKey`، `translationFa/En`، `partFa/En`، `example`، …) |
| `grammar` | ۰ تا ۶ مورد با شکل `grammarItem` درس آهنگ (`id`، `lineIds`، `tagFa`، `titleFa`، `bodyFa`، `example`، …) |
| `sentences` | ۰ تا ۱۰ مورد «جمله‌ها و اصطلاحات» با شکل `sentence` درس آهنگ (`id`، `kind`، `text`، `translationFa/En`، `literalFa/En?`، `contextFa/En?`، `lineId?`، `tone?`). از 1.0.74 جای `idioms` را گرفت |
| `notes` | ۰ تا ۸ مورد `{id, kind, titleFa, titleEn?, bodyFa, bodyEn?, lineIds?}` (همان `note` درس آهنگ؛ نکتهٔ بی‌`lineIds` دربارهٔ کل صحنه است) |
| `questions` | ۰ تا ۶ مورد با شکل `question` درس آهنگ (`choice`، `match`، `order` و `typing`) |

کلیدهای `vocabulary`، `grammar`، `sentences`، `notes` و `questions` در هر کارت **همیشه هستند**، حتی وقتی آرایه خالی است. `contextEn` اختیاری است.

`kind` نکته‌ها و برچسب نمایشی هر کدام (همان برچسب‌های استودیو):

| `kind` | فارسی | English |
|---|---|---|
| `colloquial` | محاوره و شکسته | Colloquial |
| `pronunciation` | تلفظ | Pronunciation |
| `listening` | شنیدن (وصل‌گویی، حذف) | Listening |
| `culture` | نکتهٔ فرهنگی | Culture |
| `background` | پیش‌زمینه | Background |
| `humor` | شوخی و طعنه | Humor |
| `usage` | کاربرد واقعی | Usage |
| `mistake` | اشتباه رایج فارسی‌زبان‌ها | Common mistake |

### ۴.۳ جمله (`line`)

| فیلد | توضیح |
|---|---|
| `id` | `c-N-l-M` (RV5) |
| `speakerId` | یکی از `speakers[].id` (RV3) |
| `startMs`، `endMs` | **نسبت به شروع کلیپ**. `0 <= startMs < endMs <= clip.durationMs + 50` (RV6) |
| `text` | متن به زبان فیلم |
| `subtitleText?` | متن زیرنویس اصلی، وقتی با `text` فرق دارد. **نمایش نده**؛ فقط برای مقایسه است |
| `translationFa`، `translationEn` | |
| `tokens` | ۱ تا ۲۰۰ مورد `{surface, translationFa, translationEn, lexemeId?}`. یک token می‌تواند چندواژه‌ای باشد، مثل `made it` |
| `noteFa?` | نکتهٔ کوتاه زیر همان جمله |

---

## ۵. اعتبارسنجی: schema و قاعده‌های RV

### ۵.۱ ترتیب

```
strictJson(reeview.json, 4 MiB)
  → ReeViewValidation.schema(json)        // LessonValidation(reeview.schema.json).validate(json)
  → ReeViewValidation.semantics(json)     // RV1..RV12, first failure throws with a bilingual message
  → reeViewMediaFiles(dir, json)          // exact file set (§6.1)
  → verifyMedia(...)                      // sha256, magic, MediaMetadataRetriever (§6.2)
```

اگر هر مرحله خطا بدهد، بسته نصب نمی‌شود و نسخهٔ نصب‌شدهٔ قبلی بی‌تغییر می‌ماند.

### ۵.۲ schema

```kotlin
internal object ReeViewValidation {
    @Volatile private var validator: LessonValidation? = null
    fun schema(context: Context, json: JsonObject) {
        val v = validator ?: LessonValidation(context.assets.open("reeview.schema.json").bufferedReader()
            .use { JsonParser.parseReader(it).asJsonObject }).also { validator = it }
        try { v.validate(json) } catch(e: IllegalArgumentException) {
            throw IllegalArgumentException("ساختار reeview.json معتبر نیست / reeview.json does not match the schema", e)
        }
    }
}
```

- ریشهٔ این فایل `{"$ref": "#/$defs/reeview", "$defs": {...35 تعریف}}` است و `LessonValidation.check(value, root)` آن را مستقیم اجرا می‌کند.
- فقط این کلیدواژه‌ها در آن هست: `$ref allOf oneOf const enum type required properties additionalProperties unevaluatedProperties items minItems maxItems uniqueItems minLength maxLength pattern minimum maximum description`. هیچ `format`، `anyOf`، `if/then`، `not`، `patternProperties`، `number` یا `null` در آن نیست. تست استودیو (`androidSchemaProblems`) این را تضمین می‌کند.
- سؤال‌ها با `oneOf` چهار شاخهٔ `choice`، `match`، `order` و `typing` بررسی می‌شوند. هر شاخه `type` را با `const` ثابت می‌کند، پس همیشه فقط یک شاخه می‌خورد.

### ۵.۳ قاعده‌های معنایی RV1 تا RV12

این قاعده‌ها **همان قاعده‌های خطای استودیو** هستند که در بستهٔ منتشرشده معنا دارند (R1، R2، R3، R6، R7، R10، R12، R13، R14، R15 و R16 از `reeviewRules`، و دو قاعدهٔ `validatePublishedReeview`). هر کدام با `require(...) { پیام }` نوشته می‌شود. ترتیب اجرا مهم نیست؛ اولین خطا پیام را تعیین می‌کند. `lang = targetLanguage`.

| کد | قاعده | پیام |
|---|---|---|
| RV1 | `contentVersionCode == spec.version` | `نسخهٔ داخل بسته با نام فایل یا کاتالوگ یکی نیست / Pack version does not match the file name or catalog` |
| RV2 | `movieId == spec.movieId`، `targetLanguage == spec.language` و `movieId.startsWith("$lang-")` | `این بسته مال فیلم دیگری است / This pack belongs to another film` |
| RV3 | شناسه‌های `speakers[].id` تکراری نیستند و `speakerId` هر جمله در آن‌ها هست | `گوینده‌ها در بسته ناسازگارند / Unknown or duplicate speaker` |
| RV4 | کارت شمارهٔ i (از صفر) شناسهٔ `c-${i+1}` دارد و `clip.path == "clip-${card.id}.mp4"` | `شمارهٔ کارت یا نام کلیپ درست نیست / Card id or clip name is wrong` |
| RV5 | جملهٔ شمارهٔ j از کارت، شناسهٔ `${card.id}-l-${j+1}` دارد و `startMs` جمله‌ها نزولی نیست (`>=` جملهٔ قبلی) | `شمارهٔ جمله یا ترتیب جمله‌ها درست نیست / Line id or line order is wrong` |
| RV6 | برای هر جمله: `0 <= startMs < endMs <= clip.durationMs + 50` | `زمان یک جمله بیرون از کلیپ است / A line is outside its clip` |
| RV7 | `grammar[].lineIds`، `sentences[].lineId`، `notes[].lineIds` و `questions[].lineId` فقط به جمله‌های **همان کارت** اشاره می‌کنند | `پیوند به جملهٔ ناموجود / Link to an unknown line` |
| RV8 | `lexemeId` هر token و هر واژهٔ `vocabulary` با `"$lang:"` شروع می‌شود | `شناسهٔ واژه با زبان فیلم نمی‌خواند / Word id does not match the film language` |
| RV9 | داخل هر کارت، شناسه‌های `grammar`، `sentences`، `notes` و `questions` روی هم تکراری نیستند | `شناسهٔ تکراری در کارت / Duplicate id in a card` |
| RV10 | در سؤال `choice`، `correctId` یکی از `options[].id` است | `جواب درست سؤال در گزینه‌ها نیست / The correct answer is not an option` |
| RV11 | `clip.sourceStartMs` کارت‌ها نزولی نیست (کارت‌ها به ترتیب فیلم‌اند) | `ترتیب کارت‌ها درست نیست / Cards are out of film order` |
| RV12 | `cards.size` برابر شمار فایل‌های `clip-c-*.mp4` پوشه است و هیچ دو کارتی یک `clip.path` ندارند (نتیجهٔ RV4 + §۶.۱؛ جدا بنویس تا پیام روشن باشد) | `فایل‌های کلیپ با کارت‌ها نمی‌خوانند / Clip files do not match the cards` |

**این‌ها را بررسی نکن:** شمار کارت (جز حد ۱ تا ۳۵ schema)، شمار جمله در کارت (جز حد ۱ تا ۱۶)، طول کارت یا جمله، اینکه tokenها پشت سر هم در متن باشند (R11)، تکراری نبودن `lexemeId` بین کارت‌ها، و قاعده‌های نوع‌به‌نوع سؤال در `LessonValidation.semantics` آهنگ (تکراری نبودن id گزینه‌ها، `accepted` و…). استودیو این‌ها را یا هشدار می‌داند یا اصلاً بررسی نمی‌کند. اگر اپ ردشان کند، بسته‌ای که استودیو ساخته در اپ نصب نمی‌شود. سؤالی که برای کامپوننت تمرین قابل استفاده نیست را در **نمایش** کنار بگذار (`usablePracticeQuestion` موجود)، ولی بسته را رد نکن.

---

## ۶. رسانه: کلیپ‌های MP4

### ۶.۱ مجموعهٔ دقیق فایل‌ها

```kotlin
internal fun reeViewMediaFiles(dir: File, film: JsonObject): Map<String, File> {
    val clips = film.a("cards").associate { card ->
        val name = card.obj("clip").s("path")
        require(name == "clip-${card.s("id")}.mp4") { "شمارهٔ کارت یا نام کلیپ درست نیست / Card id or clip name is wrong" }
        card.s("id") to File(dir, name)
    }
    require(clips.values.map { it.name }.toSet().size == clips.size) { "فایل‌های کلیپ با کارت‌ها نمی‌خوانند / Clip files do not match the cards" }
    require(dir.list()?.toSet() == setOf("reeview.json") + clips.values.map { it.name }) {
        "فایل‌های کلیپ با کارت‌ها نمی‌خوانند / Clip files do not match the cards"
    }
    clips.values.forEach { require(it.parentFile == dir && it.isFile && it.length() >= 1024) }
    return clips
}
```

### ۶.۲ بررسی هر کلیپ (`verifyMedia`)

این ترتیب را رعایت کن. بررسی‌های ارزان اول می‌آیند.

1. `clip.mimeType == "video/mp4"`. schema هم همین را بررسی می‌کند. در `PackMedia` یک ورودی تازه بگذار: `"clip.mp4" to "video/mp4"`، و برای kind `"clip"` این کار را بکن: `mimeName = "clip.mp4"`.
2. **magic:** بایت‌های 4 تا 8 فایل برابر `ftyp` باشند. در `PackMedia.checkTypeAndMagic` شاخهٔ `"mp4" -> magic.substring(4, 8) == "ftyp"` را اضافه کن.
3. **sha256:** `transport.hash(file) == clip.sha256`. فیکسچر `reeview-broken-clip` همین‌جا رد می‌شود.
4. **MediaMetadataRetriever** (در `try/finally { release() }`):
   - `METADATA_KEY_HAS_VIDEO == "yes"` و `METADATA_KEY_HAS_AUDIO == "yes"`.
   - `METADATA_KEY_VIDEO_WIDTH == clip.width` و `METADATA_KEY_VIDEO_HEIGHT == clip.height`. استودیو بُعد را زوج و بدون چرخش می‌نویسد، پس برابری دقیق درست است.
   - `METADATA_KEY_DURATION` عددی بزرگ‌تر از صفر باشد و `abs(duration - clip.durationMs) <= 1000`. این همان تحمل صدای ری‌تاک است. استودیو مدت را از خود فایل نوشته‌شده اندازه می‌گیرد.
   - پیام خطا: `کلیپ کارت ${id} سالم نیست / Clip of ${id} is damaged`.

مدت هر کلیپ معمولاً ۶ تا ۳۵ ثانیه است و حداکثرش ۶۰ ثانیه. برای ۳۵ کلیپ، `MediaMetadataRetriever` روی گوشی متوسط چند صد میلی‌ثانیه طول می‌کشد. همه در `Dispatchers.IO` داخل نصب‌کننده اجرا می‌شوند و در پیشرفت نصب، مرحلهٔ `"validate"` را نشان بده.

---

## ۷. نصب‌کننده `ReeViewInstaller`

فایل تازهٔ `install/ReeViewInstaller.kt`، تقریباً کپی ساختاری `ReeTalkInstaller` است. فرق‌ها در این جدول آمده و بقیه عیناً همان است.

| موضوع | ری‌تاک | ReeView |
|---|---|---|
| spec | `ReeTalkPackSpec(id, categoryId, language, url, bytes, sha256, version)` | `ReeViewPackSpec(movieId, language, url, bytes, sha256, version)` |
| ریشه | `filesDir/reetalk` | `filesDir/reeview` |
| پوشهٔ فعال | `<id>-<sha>` | `<movieId>-<sha>` |
| رکورد | `reetalk/.state/<id>.json` | `reeview/.state/<movieId>.json` با همان `{version, sha256, highestSeenVersion}` |
| الگوی پوشه | `([a-z]{2}-t[0-9]{2}-s[0-9]{2})-([a-f0-9]{64})` | `((?:en\|es\|ko\|tr\|de\|fr\|ru)-[a-z0-9]+(?:-[a-z0-9]+)*)-([a-f0-9]{64})` |
| بررسی spec | `id` با الگوی ری‌تاک | `movieId` با الگوی schema و طول 4..80، و `language == movieId.substringBefore('-')`، `bytes in 1..268435456`، `version > 0` |
| extract | `StrictPackZip.extract(zip, out, reeTalk = true)` | `StrictPackZip.extract(zip, out, reeView = true)` |
| محتوا | `validateReeTalk` + `reeTalkMediaFiles` | `ReeViewValidation.schema` + `semantics` + `reeViewMediaFiles` |
| رسانه | صدا + کاور | همهٔ کلیپ‌ها (§۶.۲) |
| `adoptLegacy` | دارد | **ندارد** (نصب قدیمی‌ای وجود ندارد) |

ترتیب `install(spec, allowed, progress)` (همه زیر `lock.withLock` و در `Dispatchers.IO`):

1. `check(allowed()) { "Premium required" }`. `allowed` برای فیلم رایگان همیشه `true` است و برای فیلم پولی `PremiumEntitlement.active.value`.
2. `path(spec)` (بررسی spec) و ساختن ریشه.
3. وضعیت فعلی: `activeLocked(spec)` و `record(movieId)`. اگر همین نسخه با همین هش نصب است، همان را برگردان.
4. `repair`: پوشهٔ فعال گم شده ولی رکورد دقیقاً همین نسخه و همین هش را می‌گوید، پس دوباره دانلود مجاز است.
5. `PackVersions.requireInstallable(spec.version, spec.sha256, installedNow, record?.highestSeen)`. این مرحله همان نسخه، نسخهٔ پایین‌تر و نسخهٔ پایین‌تر از بالاترین نسخهٔ دیده‌شده را رد می‌کند.
6. `removeReplaced()`، پاک کردن `.stage-*` رهاشده، و بررسی فضا: `root.usableSpace > spec.bytes * 3 + 32 MiB`.
7. `transport.download(spec.url, pack, spec.bytes, setOf("github.com", "raw.githubusercontent.com", "dl.reedance.ir"))` و پیشرفت `"download"`. در هر callback، `check(allowed())`.
8. `require(pack.length() == spec.bytes && transport.hash(pack) == spec.sha256) { "Package hash/length mismatch" }`.
9. `transport.decrypt(pack, zip, payload)` و پیشرفت `"decrypt"`. فیکسچر `reeview-tampered` این‌جا رد می‌شود.
10. `StrictPackZip.extract(zip, output, reeView = true)` و پیشرفت `"validate"`.
11. `readContent(output, spec)`: `strictJson` (4 MiB)، schema، RV1 تا RV12 و `reeViewMediaFiles`.
12. `verifyMedia` (§۶.۲).
13. `ensureActive()`، دوباره `check(allowed())`، و بعد در `NonCancellable`: `output.renameTo(active)` و `saveRecord(...)` با `highestSeen = max(spec.version, record?.highestSeen ?: 0)`. اگر ذخیرهٔ رکورد خطا بدهد، `active` پاک می‌شود.
14. `finally { stage.deleteRecursively() }`.

خروجی:

```kotlin
internal data class InstalledReeView(val film: JsonObject, val dir: File, val clips: Map<String, File>, val sha256: String? = null) {
    val version: Int get() = film.get("contentVersionCode")?.asInt ?: 0
    val movieId: String get() = film.s("movieId")
}
internal fun reeViewUpdate(spec: ReeViewPackSpec, installed: InstalledReeView?): Update =
    PackVersions.state(PackVersions.Announced(spec.version, spec.sha256),
        PackVersions.Installed(installed?.version?.takeIf { it > 0 }, installed?.sha256))
```

**حذف فیلم:** گزینهٔ «حذف بسته» در منوی صفحهٔ فیلم، زیر قفل نصب، پوشهٔ فعال را پاک می‌کند. **رکورد `.state` را نگه دار** تا قانون بدون بازگشت حفظ شود، ولی `version` را برای نمایش «نصب نیست» بی‌اعتبار کن: رکورد را با یک پرچم `removed: true` ذخیره کن، یا پوشهٔ گم‌شده را «نصب نیست» حساب کن، که الان هم `activeLocked` همین کار را می‌کند. پیشرفت (§۱۱)، لایتنر و نشان‌ها پاک نمی‌شوند.

**WorkManager:** دانلود در پیش‌زمینه است، مثل ری‌تاک (`ReeTalkCatalogScreen`). اگر بعداً لازم شد، `PackInstallWorker` الگوی آماده است. برای 0.1.10 لازم نیست.

---

## ۸. کاتالوگ

### ۸.۱ فایل `assets/reeview_catalog.json`

```json
{
  "schemaVersion": 1,
  "films": [
    {
      "movieId": "en-the-lighthouse-keeper",
      "language": "en",
      "titleFa": "نگهبان فانوس دریایی",
      "titleEn": "The Lighthouse Keeper",
      "level": "B1",
      "kind": "animation",
      "year": 2024,
      "summaryFa": "مایا تابستان را پیش پدربزرگش در فانوس دریایی می‌گذراند.",
      "coverUrl": "",
      "access": "free",
      "cardCount": 5,
      "durationMs": 70100,
      "packageUrl": "https://dl.reedance.ir/reeview/en/en-the-lighthouse-keeper/v000001-8b8356e53a110e723444b88ab3e78cbe326f36ff39f3df4d6c3b317466714b16.rdpack",
      "packageVersion": 1,
      "packageSha256": "8b8356e53a110e723444b88ab3e78cbe326f36ff39f3df4d6c3b317466714b16",
      "packageSizeBytes": 212376
    }
  ]
}
```

- نام فیلدهای بسته (`packageUrl`، `packageVersion`، `packageSha256` و `packageSizeBytes`) همان نام‌های پنل و `CatalogEntry` استودیو با `kind: "reeview"` و `movieId` است. برای ReeView نام‌های قدیمی ری‌تاک (`downloadUrl`، `downloadBytes` و…) **پذیرفته نمی‌شوند**.
- `cardCount` و `durationMs` (جمع `clip.durationMs`) فقط برای نمایش پیش از دانلودند. بعد از نصب، عدد واقعی از `reeview.json` خوانده می‌شود.
- `access` **اجباری** و یکی از `"free"` یا `"paid"` است و باید با `access.tier` بسته برابر باشد؛ رکورد بی‌`access`، مقدار ناشناخته یا ناهمسان = نصب رد می‌شود (سند پریمیوم P4). برای کاشی فیلمِ هنوز دانلودنشده، مقدار ناشناخته مثل `"paid"` نمایش داده می‌شود.
- `coverUrl` خالی یعنی کاشی رنگی با عنوان. بعد از نصب می‌شود قاب ثانیهٔ ۱ از `clip-c-1.mp4` را با `MediaMetadataRetriever.getFrameAtTime(1_000_000)` به‌عنوان کاور محلی نشان داد (در IO و با کش در حافظه). این کاور فقط داخل اپ است و صفحه‌اش هم امن است.
- **در نسخهٔ release، فهرست `films` خالی می‌ماند** تا اولین فیلم واقعی منتشر شود. کاشی ReeView در «یادگیری» فقط وقتی دیده می‌شود که برای زبان فعلی دست‌کم یک فیلم باشد (§۱۰.۱). نمونهٔ بالا فقط شکل فایل را نشان می‌دهد. برای آزمودن روی دستگاه، یک `src/debug/assets/reeview_catalog.json` بساز که به فایل فیکسچر روی یکی از سه میزبان مجاز اشاره کند (مثلاً فایل `v000001-…rdpack` را در `dl.reedance.ir/reeview/en/en-the-lighthouse-keeper/` بگذار). این فایل در release نمی‌آید.

### ۸.۲ قاعدهٔ رکورد و دکمه

`loadReeViewFilms(context, language)` مثل `loadReeTalkTopics` نوشته می‌شود. برای هر رکورد:

1. `movieId` با الگوی schema بخواند و `language == movieId.substringBefore('-')` باشد. وگرنه رکورد را نادیده بگیر.
2. `ReeViewPackSpec` فقط وقتی ساخته می‌شود که **همهٔ** این‌ها درست باشند: `packageUrl` غیرخالی و https، `packageVersion` در `1..Int.MAX_VALUE`، `packageSha256` به شکل ۶۴ نویسهٔ hex کوچک، و `packageSizeBytes` در `1..268435456`. اگر یکی نباشد، spec برابر `null` است و هیچ دکمهٔ دانلودی نشان داده نمی‌شود (حالت `reeview-catalog-without-hash`). فیلم پولی بدون لینک عمومی هم دکمه ندارد (حالت `reeview-premium-no-public-link`).
3. اگر نام فایل لینک به شکل نسخه‌دار باشد (`DirectSongPack.parse(url)`)، عدد آن باید با `packageVersion` و هشش با `packageSha256` برابر باشد. وگرنه spec برابر `null` است. نام ساده آزاد است.
4. دکمه از `reeViewUpdate(spec, installed)` می‌آید:

| `Update` | دکمه |
|---|---|
| `NOT_INSTALLED` | «دانلود (۲۰۷ کیلوبایت)» |
| `AVAILABLE` | «به‌روزرسانی» |
| `UP_TO_DATE` (شامل وقتی که کاتالوگ نسخهٔ پایین‌تر دارد) | بدون دکمه |
| `CONFLICT` (همان نسخه با هش دیگر) | بدون دکمه. نسخهٔ نصب‌شده می‌ماند |
| `UNKNOWN` | بدون دکمه |

این دقیقاً ستون `button` در `index.json` فیکسچرهاست (`download`، `update` و `none`).

---

## ۹. شناسه‌ها، لایتنر، نشان‌ها و نتیجه‌ها

### ۹.۱ فضای نام (فایل تازهٔ `domain/ReeViewIds.kt`)

```kotlin
internal const val ReeViewPrefix = "reeview:"
/** Leitner (ReviewCard.songId) and Bookmark.songId: one per film. */
internal fun reeViewFilmId(movieId: String) = "$ReeViewPrefix$movieId"
/** QuizResult.songId, PracticeKey.songId and the practice progress key: one per card. */
internal fun reeViewCardKey(movieId: String, cardId: String) = "$ReeViewPrefix$movieId#$cardId"
internal fun isReeViewSongId(id: String) = id.startsWith(ReeViewPrefix)
internal fun reeViewMovieId(id: String) = id.removePrefix(ReeViewPrefix).substringBefore('#')
internal fun reeViewLanguage(id: String) = reeViewMovieId(id).substringBefore('-')
```

`:` و `#` در `movieId` نمی‌آیند (الگوی schema)، پس تجزیه یکتاست. شناسهٔ آهنگ‌ها هیچ‌وقت با `reeview:` شروع نمی‌شود.

### ۹.۲ «درس» ساختگی برای استفادهٔ دوباره از کامپوننت‌ها (`domain/ReeViewLessons.kt`)

کامپوننت‌های موجود یک `JsonObject` به شکل درس می‌خواهند. دو تابع خالص (pure) بنویس:

```kotlin
/** One card as a song-like lesson, for WordLearningContent, LearningNote, PhraseLearningContent and practice. */
internal fun reeViewCardLesson(film: JsonObject, card: JsonObject): JsonObject = JsonObject().apply {
    addProperty("songId", reeViewCardKey(film.s("movieId"), card.s("id")))
    addProperty("targetLanguage", film.s("targetLanguage")); addProperty("locale", film.s("locale"))
    add("lyrics", JsonArray().apply { card.a("lines").forEach { line -> add(JsonObject().apply {
        for(key in listOf("id", "startMs", "endMs", "text", "translationFa", "translationEn", "tokens")) line.get(key)?.let { add(key, it.deepCopy()) }
    }) } })
    for(key in listOf("vocabulary", "grammar", "sentences", "notes", "questions")) add(key, card.get(key)?.deepCopy() ?: JsonArray())
}

/** The whole film for Leitner and the library: vocabulary merged in card order, first lexemeId wins. */
internal fun reeViewReviewLesson(film: JsonObject): JsonObject = JsonObject().apply {
    addProperty("songId", reeViewFilmId(film.s("movieId")))
    addProperty("targetLanguage", film.s("targetLanguage")); addProperty("locale", film.s("locale"))
    val seen = HashSet<String>()
    add("vocabulary", JsonArray().apply { film.a("cards").flatMap { it.a("vocabulary") }.forEach { if(seen.add(it.s("lexemeId"))) add(it.deepCopy()) } })
    add("lyrics", JsonArray()); add("grammar", JsonArray()); add("sentences", JsonArray()); add("notes", JsonArray()); add("questions", JsonArray())
}
```

- `lyrics` زمان نسبی کارت را دارد. هیچ کدی آن را با صدای آهنگ پخش نمی‌کند، چون `SongCardAudio` برای ReeView صدا زده نمی‌شود (§۱۰.۵).
- `preparePracticeQuestions(reeViewCardLesson(...))` سؤال‌های همان کارت را با `PracticeKey(cardKey, q.id)` می‌دهد. چون کلید کارت در `songId` هست، تکراری بودن `q.id` بین کارت‌ها مشکلی ایجاد نمی‌کند.

### ۹.۳ تغییرهای `AppModel`

| جا | تغییر |
|---|---|
| `reviews` (combine) | به شرط فعلی این را اضافه کن: `\|\| isReeViewSongId(it.songId) && reeViewLanguage(it.songId) == prefs.targetLanguage` |
| `bookmarks` | `settings` را به combine اضافه کن و همان شرط را بگذار |
| `lessonForReview(songId)` | `isReeViewSongId(songId) -> reeView.installedFilm(reeViewMovieId(songId))?.let(::reeViewReviewLesson)`. اگر فیلم نصب نباشد، `null` است و کارت فعلاً رد می‌شود ولی پیشرفتش می‌ماند |
| `toggleBookmark` | برای `songId` با پیشوند `reeview:`، دسترسی را از `ContentAccessStore.tierOf("reeview:<movieId>")` بگیر (همان `access.tier` بسته؛ سند پریمیوم §۴.۳)، نه از کاتالوگ. بقیه همان است: نشان واژه، یک `ReviewCard` هم می‌سازد |
| تازه: `recordReeView(entry, answer, grade)` | `QuizResult(entry.key.songId /* cardKey */, entry.key.questionId, installedVersion, json(answer), grade.correct)` + برای هر `grade.missed`: `ReviewCard(id, 1, now, old?.savedAt ?: now, reeViewFilmId(movieId))`. یعنی جواب غلط، واژه‌های مرتبط را به لایتنر فیلم می‌فرستد، مثل `record` آهنگ |
| `LessonPracticeSession` | پارامتر اختیاری `onGrade: suspend (GymQuestion, List<String>, Grade) -> Unit = model::recordGym` بگیر و صفحهٔ ReeView `model::recordReeView` را بدهد |

- `ReviewScreen`: شرط `candidates` را این‌طور کن: `it.songId in installed || isEssentialSongId(it.songId) || isReeViewSongId(it.songId)`. پیام «بستهٔ آهنگ را دوباره نصب کن» برای ReeView این است: «برای دیدن این کارت‌ها، فیلم را دوباره دانلود کن. پیشرفتت حفظ شده است. / Download the film again to see these cards. Your progress is kept.»
- `ReviewWidget`: در `lesson = …` همان شاخهٔ `isReeViewSongId` را اضافه کن.
- کتابخانه (`LibraryContentLoader`، `LibraryBookmarkCard`): نشان‌های `reeview:` با عنوان فیلم (`title.fa`) و عنوان کارت نمایش داده می‌شوند. منبع آن‌ها `ReeViewInstaller.installed(...)` است، نه dao. دکمهٔ صدا ندارند.
- `itemId` نشان: برای `vocabulary`، همان `lexemeId` است (در کل فیلم یکتاست و با لایتنر جفت می‌شود). برای `grammar`، `sentences` و `notes` به شکل `"${card.id}:${item.id}"` است، چون این شناسه‌ها فقط داخل کارت یکتا هستند. `itemType` برای نکته‌ها `"reeview-note"` است.
- `gymRound` (باشگاه): در 0.1.10 سؤال‌های ReeView را **وارد نکن**. باشگاه فقط از `dao.installedPackages()` (آهنگ‌ها) می‌خواند و این درست است.

---

## ۱۰. صفحه‌ها و رفتار

### ۱۰.۱ ورود

- مسیر تازه `ReeViewRoute = "reeview"` را به `studySectionRoutes` و `studySectionTitle` اضافه کن («ری‌ویو» / «ReeView»). در `studyTiles` یک کاشی بعد از ری‌تاک بگذار: `StudyTile(ReeViewRoute, UiIcons.Play, UiIcons.PlayFilled, Color(0xFFDC2626))`.
- کاشی فقط وقتی نشان داده می‌شود که `loadReeViewFilms(context, targetLanguage)` دست‌کم یک فیلم برگرداند. یعنی `StudyHubScreen` یک `produceState` می‌گیرد، همان‌طور که `completed` را می‌خواند.
- در `App.kt`، شاخهٔ `ReeViewRoute -> ReeViewScreen(model, targetLanguage, back, openPremium)` را بگذار. صفحهٔ فیلم و صفحهٔ کارت **داخل** همین صفحه با `rememberSaveable` (فیلم و کارت انتخاب‌شده) و `BackHandler` مدیریت می‌شوند، مثل `ReeTalkCatalogScreen`، و مسیر سراسری تازه‌ای لازم ندارند.

### ۱۰.۲ فهرست فیلم‌ها

شبکهٔ دوستونی از فیلم‌های زبان فعلی. هر کاشی کاور (یا کاشی رنگی)، عنوان فارسی، سطح، «۵ صحنه · ۱ دقیقه» و نوار پیشرفت (کارت‌های دیده‌شده تقسیم بر کل) دارد. فیلم پولی برای کاربر بدون اشتراک نشان قفل دارد و زدنش `openPremium()` را صدا می‌زند.

### ۱۰.۳ صفحهٔ فیلم

- بالای صفحه: عنوان، `work` (مثلاً «انیمیشن · ۲۰۲۴»)، سطح، `summaryFa` و دکمهٔ دانلود، به‌روزرسانی یا حذف (§۸.۲). پیشرفت دانلود سه مرحله دارد: «دانلود» با درصد، «باز کردن» و «بررسی کلیپ‌ها».
- فهرست کارت‌ها: شماره، `titleFa`، مدت کلیپ («۱۸ ثانیه»)، و وضعیت (✓ دیده‌شده و ★ تمرین‌شده، از §۱۱).
- اگر فیلم پریمیوم است و اشتراک تمام شده، `access.limit("reeview") = 0`: همهٔ کارت‌ها قفل‌اند و زدن هر کدام `openPremium()` را صدا می‌زند (D5).
- تا وقتی بسته نصب نیست، فهرست کارت‌ها نشان داده نمی‌شود (پیش از دانلود، عنوان کارت‌ها را نداریم).

### ۱۰.۴ صفحهٔ کارت: پلیر

- `SecureWindow(ScreenshotLockEnabled)` تا وقتی این صفحه باز است. در `App.kt` شرط را این‌طور کن: `page == "song-playback" || page == ReeViewRoute && reeViewCardOpen`. ساده‌تر این است که خود `ReeViewCardScreen` یک `SecureWindow(ScreenshotLockEnabled)` صدا بزند. در هر دو حالت، بعد از بستن صفحه، پرچم برداشته می‌شود.
- پلیر: یک `ExoPlayer` برای کلیپ کارت (`MediaItem.fromUri(Uri.fromFile(clip))`)، داخل `AndroidView { SurfaceView(it).apply { setSecure(ScreenshotLockEnabled) } }` و `player.setVideoSurfaceView(view)`. `Modifier.aspectRatio(clip.width / clip.height)`.
- پیش از پخش، `model.pause()` صدا زده می‌شود (آهنگ نباید هم‌زمان پخش شود). `setAudioAttributes(USAGE_MEDIA, CONTENT_TYPE_MOVIE, handleAudioFocus = true)`.
- در `ON_PAUSE` چرخهٔ عمر، پلیر مکث می‌کند. ReeView در پس‌زمینه پخش نمی‌شود و در `MediaSession` اپ نمی‌آید.
- کنترل‌ها: پخش/مکث، ۵ ثانیه عقب، تکرار کل صحنه، سرعت (۰٫۷۵، ۱ و ۱٫۲۵ با `setPlaybackSpeed`)، و نوار پیشرفت با نشانه‌های شروع جمله‌ها.
- **زیرنویس روی تصویر:** هر ۱۰۰ میلی‌ثانیه، جمله‌ای که `startMs <= position < endMs` دارد پیدا می‌شود. سطر اول `text` به زبان فیلم است (چپ‌به‌راست، به‌جز وقتی زبان راست‌به‌چپ است که در این ۷ زبان وجود ندارد) و سطر دوم `translationFa` (راست‌به‌چپ). یک کلید سه‌حالته دارد: «هر دو» / «فقط زبان فیلم» / «خاموش»، که در SharedPreferences ذخیره می‌شود. زیرنویس داخل ویدئو نیست؛ کلیپ‌ها بدون زیرنویس بریده شده‌اند.
- وقتی کلیپ تا ۹۰٪ مدت یا تا انتها دیده شود، کارت «دیده‌شده» می‌شود (§۱۱).

### ۱۰.۵ صفحهٔ کارت: تب‌ها

زیر پلیر، `contextFa` (یک پاراگراف کوچک) و بعد پنج تب با همان کنترل تب صفحهٔ آهنگ (`LessonTabs`) می‌آید.

1. **جمله‌ها:** فهرست `lines`. برای هر جمله این‌ها نشان داده می‌شود: نام گوینده (`nameFa`، و اگر نباشد `name`)، `text`، `translationFa` (با کلید «پنهان کردن ترجمه» بالای تب) و `noteFa` اگر باشد. **زدن جمله فقط صدای همان جمله را پخش می‌کند** (§۱۰.۶)، و جملهٔ در حال پخش برجسته می‌شود. دکمهٔ «تکرار» و دکمهٔ «آهسته» (۰٫۷۵) کنار هر جمله هست. اگر پلیر ویدئو در حال پخش باشد، اول مکث می‌کند.
2. **کلمه‌به‌کلمه:** برای هر جمله، tokenها به شکل چیپ‌های چپ‌به‌راست نشان داده می‌شوند که `translationFa` زیرشان است. زدن token با `lexemeId`، اگر واژه در `vocabulary` همان کارت باشد، `WordLearningContent(word)` را در `ReedanceBottomSheet` باز می‌کند. وگرنه فقط ترجمه را نشان بده. دکمهٔ پخش هر جمله اینجا هم هست.
3. **واژگان:** `vocabulary` کارت با `WordLearningContent` + `CardFooter` (بدون `SongCardAudio`) و دکمهٔ نشان (`ShareableSaveAction` یا `toggleBookmark("vocabulary", lexemeId, reeViewFilmId(movieId))`). اگر واژه در tokenهای یک جمله باشد، دکمهٔ «شنیدن جمله» صدای اولین جمله‌ای را پخش می‌کند که آن `lexemeId` را دارد.
4. **گرامر:** `grammar` با `LearningNote`.
5. **جمله‌ها و اصطلاحات:** `sentences` با `PhraseLearningContent` و برچسب `kind` (جملهٔ کاربردی، اصطلاح، عبارت ثابت، فعل عبارتی، عامیانه)؛ `literalFa` اگر باشد به‌صورت «کلمه‌به‌کلمه: …».
6. **نکته‌ها:** `notes` با کارتی که برچسب `kind` (جدول §۴.۲)، `titleFa` و `bodyFa` را نشان می‌دهد.

در تب‌های ۴ تا ۶، هر مورد که `lineIds` یا `lineId` دارد، چیپ «جملهٔ ۲» دارد که صدای همان جمله را پخش می‌کند و در تب جمله‌ها آن را برجسته می‌کند.
7. **تمرین:** این را صدا بزن: `LessonPracticeSession(model, preparePracticeQuestions(reeViewCardLesson(film, card)), progressKey = reeViewCardKey(movieId, card.id), onFinished = { correct, total -> progress.practiced(movieId, card.id, correct, total, questionCount) }, onGrade = model::recordReeView) { … }`. اگر کارت سؤال ندارد، این تب پنهان است.

ترتیب تب‌ها همین است. تب خالی (مثلاً کارتی بدون `notes`) پنهان می‌شود، به‌جز «جمله‌ها» و «کلمه‌به‌کلمه» که همیشه هستند.

### ۱۰.۶ پخش صوتی جمله (`ReeViewSentenceAudio`)

یک composable تازه در `ui/ReeViewAudio.kt` بساز که کپی `ClippedPlayback` است با سه فرق:

```kotlin
val preview = ExoPlayer.Builder(context).build().also { player = it }
// Sentence = the film's own audio only: no video decoder, no surface (REEVIEW_ANDROID_FA.md D7).
preview.trackSelectionParameters = preview.trackSelectionParameters.buildUpon()
    .setTrackTypeDisabled(C.TRACK_TYPE_VIDEO, true).build()
preview.setPlaybackSpeed(speed)                               // 1f or 0.75f
preview.setMediaItem(dialogueMediaItem(clipFile, line.startMs, line.endMs))
```

- `ClipPlaybackOwner.claim(stop)` را نگه دار تا هیچ‌وقت دو جمله یا یک جمله و صدای کارت دیگر هم‌زمان پخش نشوند.
- `beforePlay` دو کار می‌کند: `model.pause()` و مکث پلیر ویدئوی کارت.
- clipping مدیا۳ با `setStartPositionMs/EndPositionMs` روی تراک صوتی AAC دقیق است (هر فریم AAC نقطهٔ همگام است). keyframe ویدئو اینجا اهمیتی ندارد، چون ویدئو خاموش است.
- **آزمون شنیداری با فیکسچر:** در کلیپ‌های فیکسچر، داخل زمان هر جمله یک بوق خالص پخش می‌شود و بقیه سکوت است. جملهٔ ۱ ۴۴۰ هرتز، جملهٔ ۲ ۵۵۰، جملهٔ ۳ ۶۶۰ و جملهٔ ۴ ۷۷۰ هرتز است (`index.json` → `lineTonesHz`). زدن هر جمله باید **فقط یک بوق** با همان زیر و بمی بدهد، بدون سکوت طولانی و بدون تکه‌ای از بوق جملهٔ کناری (§۱۲.۳).

### ۱۰.۷ ظاهر و دسترس‌پذیری

- رنگ‌ها و فونت‌ها همان تم اپ است (Estedad برای فارسی، و برای زبان فیلم همان قاعدهٔ `LyricLanguage`: روسی Manrope، کره‌ای فونت سیستم).
- گرادیان نداشته باشد، مثل بقیهٔ صفحه‌های تازه.
- TalkBack: هر جمله «جملهٔ ۲ از ۴، پدربزرگ: …، دو بار ضربه برای شنیدن». پلیر ویدئو `contentDescription` «ویدئوی صحنه» دارد.
- حرکت کاهش‌یافته: برجسته شدن جمله بدون انیمیشن مقیاس.

---

## ۱۱. پیشرفت

فایل تازهٔ `data/ReeViewProgressStore.kt` با SharedPreferences `reeview_progress`:

| کلید | مقدار |
|---|---|
| `"$movieId.watched"` | `Set<String>` از شناسهٔ کارت‌ها |
| `"$movieId.practiced.$cardId"` | `"correct/total/questionCount"`، مثلاً `"2/3/3"` |
| `"$movieId.last"` | شناسهٔ آخرین کارت باز شده، برای «ادامه از صحنهٔ ۳» در صفحهٔ فیلم |

- کارتی ★ (تمرین‌شده) است که `practiced` داشته باشد **و** `questionCount` ذخیره‌شده با تعداد سؤال فعلی کارت برابر باشد. اگر به‌روزرسانی بسته تعداد سؤال را عوض کند، کارت دوباره «تمرین‌نشده» می‌شود، همان قاعدهٔ باکس‌های ویس.
- `watched` با به‌روزرسانی پاک نمی‌شود، چون شناسهٔ کارت‌ها (`c-N`) پایدار است.
- منوی صفحهٔ فیلم گزینهٔ «شروع دوباره» دارد که این سه کلید و `PracticeProgressStore` همهٔ `reeViewCardKey`های فیلم را پاک می‌کند (لایتنر و نشان‌ها نه).

---

## ۱۲. فیکسچرهای واقعی

### ۱۲.۱ محل و کپی

ریپوی دسکتاپ: `contracts/fixtures/android-packs/reeview/`. **از 1.0.62 همهٔ این بسته‌ها با `access` دوباره مهر شدند و نامشان عوض شد؛ نسخهٔ قبلی را پاک کن و دوباره کپی کن.** کل این پوشه (۱٫۸ مگابایت) را **عیناً** در `android/app/src/test/resources/reeview/` کپی کن (با همان زیرپوشهٔ `invalid/`). این فایل‌ها بستهٔ واقعی استودیو هستند که با `enc-main` رمز شده‌اند. بایت‌ها، هش‌ها و حجم‌ها در `index.json` آمده‌اند.

| فایل | نسخه | حجم | نتیجه |
|---|---|---|---|
| `v000001-8b8356e5…4b16.rdpack` | 1 | 212376 | ✓ نصب |
| `v000002-e7641a92…67a1.rdpack` | 2 | 212393 | ✓ نصب (فقط یک ترجمهٔ فارسی عوض شده) |
| `invalid/reeview-version-3-named-4/v000004-…` | داخل: 3 | 212394 | ✗ نام v4 است، داخل v3 (RV1) |
| `invalid/reeview-broken-clip/v000003-…` | 3 | 212394 | ✗ یک بایت `clip-c-2.mp4` عوض شده (sha256، §۶.۲) |
| `invalid/reeview-line-outside-clip/v000003-…` | 3 | 212393 | ✗ پایان `c-1-l-4` نیم ثانیه بعد از پایان کلیپ است (RV6) |
| `invalid/reeview-undeclared-clip/v000003-…` | 3 | 255974 | ✗ فایل اضافهٔ `clip-c-6.mp4` (§۶.۱) |
| `invalid/reeview-missing-clip/v000003-…` | 3 | 168814 | ✗ `clip-c-5.mp4` نیست (§۶.۱) |
| `invalid/reeview-tampered/v000002-…` | – | 212393 | ✗ یک بایت متن رمز عوض شده و تگ GCM رد می‌شود |
| `reeview.v1.json` | | | همان `reeview.json` داخل v1 (برای تست‌های schema و RV) |
| `index.json` | | | فهرست بسته‌ها و ۱۳ حالت |

کلیپ‌ها H.264 Main با ابعاد 160×90 و ۱۰ فریم در ثانیه، و AAC-LC استریو ۴۸ کیلوهرتز هستند، با faststart. یک مربع سفید روی زمینهٔ آبی حرکت می‌کند. مدت کارت‌ها: c-1 18100، c-2 11200، c-3 15100، c-4 10700 و c-5 15000 میلی‌ثانیه. کارت‌ها ۴، ۳، ۳، ۲ و ۳ جمله دارند.

### ۱۲.۲ ۱۳ حالت `index.json` (و دو حالت تست دستی)

هر حالت `installed` (یا `null`)، `catalog` (با `kind`، `movieId`، `language`، `packageVersion`، `packageSha256?`، `packageSizeBytes` و `packageUrl`)، `file` (یا `null`)، `button` و `expect` دارد. مقدار `expect` یکی از این‌هاست: `install` (فعال شود)، `reject` (بعد از دانلود رد شود و نسخهٔ قبلی بماند)، `refuse` (اصلاً دانلود نشود) یا `no-action` (به‌روز است).

| id | button | expect |
|---|---|---|
| `reeview-install-v1` | download | install |
| `reeview-update-v2` | update | install |
| `reeview-up-to-date` | none | no-action |
| `reeview-rollback-v1-after-v2` | none | refuse |
| `reeview-same-version-other-hash` | none | refuse (در `index.json` نیست؛ در تست با رکورد کاتالوگ دستی بساز) |
| `reeview-wrong-movie-id` | download | reject (RV2) |
| `reeview-wrong-language` | download | reject (RV2؛ در اندروید spec از قبل رد می‌شود، چون `es` با پیشوند `en-` نمی‌خواند: §۸.۲ بند ۱) |
| `reeview-version-differs-from-name` | update | reject (RV1) |
| `reeview-broken-clip` | update | reject |
| `reeview-line-outside-clip` | update | reject |
| `reeview-undeclared-clip` | update | reject |
| `reeview-missing-clip` | update | reject |
| `reeview-tampered-ciphertext` | update | reject |
| `reeview-catalog-without-hash` | none | refuse (در `index.json` نیست؛ در تست با رکورد کاتالوگ دستی بساز) |
| `reeview-premium-no-public-link` | none | refuse |

> `reeview-wrong-language`: کاتالوگ `language: "es"` با `movieId: "en-…"` است. در اندروید، این رکورد در بند ۱ §۸.۲ کنار گذاشته می‌شود و دکمه‌ای نمی‌گیرد. استودیو آن را بعد از دانلود رد می‌کند. هر دو رفتار نتیجهٔ یکسان دارند: نصب نمی‌شود. در تست اندروید بنویس `spec == null || install rejected`.

### ۱۲.۳ بررسی بوق هر جمله

| کارت | جمله‌ها (میلی‌ثانیه، نسبت به کلیپ) |
|---|---|
| c-1 | 700–3200 (440)، 3800–7500 (550)، 8400–11900 (660)، 12800–16400 (770) |
| c-2 | 700–3100، 3900–6400، 7100–10500 |
| c-3 | 1400–4100، 5000–7700، 8500–13000 |
| c-4 | 600–3800، 4600–10000 |
| c-5 | 700–3900، 4800–8600، 9500–13400 |

بیرون از این بازه‌ها سکوت است. **آزمون دستی روی دستگاه:** v1 را نصب کن، کارت ۱ را باز کن و جمله‌های ۱ تا ۴ را بزن. باید چهار بوق با زیر و بمی بالارونده بشنوی، هر کدام حدود ۲٫۵ تا ۴٫۵ ثانیه، بدون تصویر. **آزمون خودکار اختیاری (androidTest):** با `MediaExtractor` + `MediaCodec`، بازهٔ یک جمله را decode کن و با الگوریتم Goertzel انرژی ۴۴۰، ۵۵۰، ۶۶۰ و ۷۷۰ هرتز را بسنج. فرکانس همان جمله باید غالب باشد.

### ۱۲.۴ باز کردن فیکسچر در تست JVM

```kotlin
private fun bytes(path: String) = javaClass.getResourceAsStream("/reeview/$path")!!.readBytes()
val pack = bytes(file)
val payload = JsonObject().apply { add("package", JsonObject().apply {
    addProperty("encryptionKeyId", "enc-main"); addProperty("sha256", V.sha256(pack)); addProperty("sizeBytes", pack.size)
}) }
val zip = File(root, "authenticated.zip").apply { writeBytes(V.decryptFixture(pack, payload, mapOf("enc-main" to PackDistributionKey.load("enc-main")))) }
StrictPackZip.extract(zip, File(root, "content"), reeView = true)
```

همهٔ فیکسچرها زیر ۸ مگابایت‌اند، که حد `decryptFixture` است. بررسی `MediaMetadataRetriever` در JVM ممکن نیست. در تست JVM فقط sha256، magic و مجموعهٔ فایل‌ها را بسنج و بقیه را به androidTest یا آزمون دستی بسپار.

---

## ۱۳. تست‌ها

همان الگوی کامیت ویس‌ها (e1bdf2c). فایل‌ها در `android/app/src/test/java/com/hydro/reedance/` هستند.

| فایل | چه چیزی را ثابت می‌کند |
|---|---|
| `ReeViewZipTest` | پروفایل `reeView` در `StrictPackZip`: `reeview.json` + ۱ کلیپ (۲ فایل) و + ۳۵ کلیپ (۳۶ فایل) پذیرفته می‌شوند؛ ۳۷ فایل، `clip-c-0.mp4`، `clip-c-36.mp4`، `clip-c-01.mp4`، `Clip-c-1.mp4`، `clip-c-1.MP4`، `lesson.json`، `dialogue.json`، `audio.mp3`، `cover.jpg`، نبودن `reeview.json` و دو `reeview.json` رد می‌شوند. `reeview.json` و `clip-c-1.mp4` در ZIP آهنگ (`extract(zip, out)`) و ری‌تاک رد می‌شوند. `reeTalk = true, reeView = true` با هم رد می‌شود. همهٔ تست‌های ZIP آهنگ و ری‌تاک بی‌تغییر سبزند |
| `ReeViewValidationTest` | asset برابر `contracts/reeview/reeview.android.schema.json` است؛ `reeview.v1.json` در schema و RV1 تا RV12 قبول می‌شود؛ ۲۰ جهش تست استودیو (`tests/reeview-fixtures.test.ts` → `broken`) همه رد می‌شوند: کلید ناشناخته در ریشه و کارت، `contentType`، `schemaVersion` 2، `contentVersionCode` 0 و 1.5، الگوی `movieId`، `level`، صفر کارت، ۳۶ کارت، `clip.path`، `mimeType`، sha256 با حروف بزرگ، مدت ۵۰۰، نبودن `width`، `tokens` خالی، id جمله، `kind` نکته، نوع سؤال و کلید اضافه در سؤال. برای هر RV، یک جهش با همان پیام دوزبانهٔ §۵.۳ |
| `ReeViewPackTest` | هر ۸ فیکسچر با `decryptFixture` + `extract(reeView = true)` + اعتبارسنجی + `reeViewMediaFiles` + sha256 و magic، و نتیجه برابر ستون `installable` در `index.json`؛ هر بستهٔ invalid دقیقاً به دلیل خودش رد می‌شود (جدول §۱۲.۱) |
| `ReeViewCatalogTest` | `loadReeViewFilms` روی یک کاتالوگ آزمایشی: رکورد بدون sha256، حجم، نسخه یا لینک spec نمی‌سازد؛ لینک نسخه‌دار ناسازگار با `packageVersion` یا sha رد می‌شود؛ زبان ناسازگار با پیشوند `movieId` رد می‌شود؛ هر ۱۳ حالت `index.json`: ستون `button` از `reeViewUpdate` و نتیجهٔ `expect` (`refuse` = spec تهی یا `requireInstallable` خطا؛ `no-action` = `UP_TO_DATE`) |
| `ReeViewIdsTest` | `reeViewFilmId`، `reeViewCardKey`، `reeViewMovieId` و `reeViewLanguage` رفت‌وبرگشت درست دارند و `isReeViewSongId` برای شناسهٔ آهنگ و 504 `false` است |
| `ReeViewLessonsTest` | `reeViewCardLesson` روی کارت ۱ فیکسچر: `songId = "reeview:en-the-lighthouse-keeper#c-1"`، ۴ سطر با زمان نسبی، و `preparePracticeQuestions` سؤال‌های همان کارت را با کلید درست می‌دهد؛ `reeViewReviewLesson` واژه‌ها را بدون تکرار و به ترتیب کارت‌ها می‌دهد |
| `ReeViewProgressTest` | قاعدهٔ ★ با `questionCount`؛ «شروع دوباره» |
| `ContentAccessTest` (موجود) | `LessonAccess(true, false).limit("reeview") == 0` و برای مشترک `Int.MAX_VALUE` |
| `scripts/test_assets.py` (موجود) | `assets/reeview.schema.json` برابر `contracts/reeview/reeview.android.schema.json` است؛ با `Draft202012Validator`، `reeview.v1.json` معتبر است؛ هیچ `$ref` غیرمحلی و هیچ `format` در آن نیست |

`docs/STATUS.md`: یک بند «ReeView در Android 0.1.10 (کد ۱۱)، قرارداد Studio 1.0.51 (`docs/interop/REEVIEW_ANDROID_FA.md` دسکتاپ)» به سبک بند ویس اضافه کن، با جملهٔ «**هنوز روی دستگاه یا با Gradle ساخته و آزموده نشده است.**» اگر نشده است.

---

## ۱۴. فهرست تغییر فایل‌ها و انتشار 0.1.10

ریشهٔ کد: `android/app/src/main/java/com/hydro/reedance/`.

| فایل | کار |
|---|---|
| `assets/reeview.schema.json` | تازه، کپی عینی شمای §۲ |
| `assets/reeview_catalog.json` | تازه، `{"schemaVersion":1,"films":[]}` |
| `src/debug/assets/reeview_catalog.json` | اختیاری، برای آزمون روی دستگاه (§۸.۱) |
| `contracts/reeview/reeview.android.schema.json` و `contracts/reeview/README.md` | تازه: منبع کپی و توضیح ساخت |
| `install/StrictPackZip.kt` | پارامتر `reeView` (§۳.۴) |
| `install/PackMedia.kt` | `clip.mp4 → video/mp4` و magic `mp4` (§۶.۲) |
| `install/ReeViewValidation.kt` | تازه: `schema`، `semantics` (RV1 تا RV12) و `reeViewMediaFiles` |
| `install/ReeViewInstaller.kt` | تازه (§۷) |
| `domain/ReeViewIds.kt`، `domain/ReeViewLessons.kt` | تازه (§۹) |
| `domain/ContentAccess.kt` | `"reeview" -> 1` در `limit` |
| `data/ReeViewProgressStore.kt` | تازه (§۱۱) |
| `data/AppModel.kt` | `reviews`، `bookmarks`، `lessonForReview`، `toggleBookmark` و `recordReeView` (§۹.۳) |
| `ui/Quiz.kt` | پارامتر `onGrade` در `LessonPracticeSession` |
| `ui/ReviewScreen.kt`، `widget/ReviewWidget.kt` | شاخهٔ `isReeViewSongId` |
| `data/LibraryContentLoader.kt`، `ui/LibraryBookmarkCard.kt`، `ui/Library.kt` | نشان‌های ReeView |
| `ui/StudyHub.kt` | مسیر، عنوان و کاشی (§۱۰.۱) |
| `ui/App.kt` | شاخهٔ `ReeViewRoute` و `SecureWindow` |
| `ui/ReeViewCatalog.kt` | تازه: `loadReeViewFilms` + فهرست فیلم‌ها + صفحهٔ فیلم |
| `ui/ReeViewCard.kt` | تازه: پلیر، زیرنویس و تب‌ها |
| `ui/ReeViewAudio.kt` | تازه: `ReeViewSentenceAudio` (§۱۰.۶) |
| `android/app/build.gradle.kts` | `versionCode = 11` و `versionName = "0.1.10"` |
| تست‌ها | §۱۳ |
| `docs/STATUS.md` | §۱۳ |

**Room:** فایل `data/Database.kt` تغییر نمی‌کند (D1).
**ProGuard/R8:** کلاس‌ها `internal` هستند و با Gson فقط `JsonObject` خوانده می‌شود. قاعدهٔ تازه‌ای لازم نیست.

---

## ۱۵. حالت‌های مرزی و پرسش‌ها

| حالت | رفتار |
|---|---|
| کاتالوگ نسخهٔ پایین‌تر از نصب‌شده دارد | بدون دکمه (`UP_TO_DATE`)؛ اگر نصب هم صدا زده شود، `requireInstallable` رد می‌کند |
| همان نسخه با هش دیگر | `CONFLICT`، بدون دکمه، نسخهٔ نصب‌شده می‌ماند |
| دانلود نیمه‌کاره یا قطع اینترنت | `.stage-*` پاک می‌شود و نسخهٔ قبلی می‌ماند. دکمه دوباره نشان داده می‌شود |
| پوشهٔ فعال دستی پاک شده | «نصب نیست»؛ دانلود دوبارهٔ همان نسخه مجاز است (`repair`) |
| اشتراک وسط دانلود تمام شود | `check(allowed())` در callback دانلود خطا می‌دهد؛ نصب نمی‌شود |
| اشتراک بعد از نصب تمام شود | همهٔ کارت‌ها قفل (D5). لایتنر و نشان‌ها پاک نمی‌شوند و با تمدید برمی‌گردند (سند پریمیوم P12) |
| گوشی HEVC را decode نمی‌کند | `onPlayerError` پیام «این گوشی ویدئوی این صحنه را پخش نمی‌کند» می‌دهد. پخش صوتی جمله‌ها (تراک ویدئو خاموش) باز هم کار می‌کند. نصب رد نمی‌شود، چون `MediaMetadataRetriever` معمولاً ابعاد HEVC را بدون decode می‌خواند |
| `subtitleText` وجود دارد | نمایش نده |
| `speakers[].gender` | فقط اطلاع است و در UI استفاده نمی‌شود |
| `notes[].bodyEn` | اگر زبان رابط انگلیسی است، به‌جای `bodyFa` نشان بده (`LearningLanguage.persian`) |
| `titleEn`، `translationEn` و `summaryEn` | همان قاعدهٔ زبان رابط؛ اگر خالی است، فارسی |
| یک `lexemeId` در دو کارت | در لایتنر یک کارت است (شناسهٔ فیلم)؛ در تب واژگان هر کارت جدا نشان داده می‌شود |
| `lexemeId` مشترک با یک آهنگ | دو `ReviewCard` جدا (songId متفاوت)، مثل دو آهنگ با یک واژه. یکی کردن لایتنر بین محتواها در این نسخه نیست |
| زبان رابط عوض شود وسط پخش | پخش ادامه پیدا می‌کند و زیرنویس دوباره ساخته می‌شود |
| چرخش صفحه | پلیر با `rememberSaveable(position)` از همان‌جا ادامه می‌دهد. حالت تمام‌صفحهٔ افقی در 0.1.10 نیست |
| فیلم در کاتالوگ هست ولی زبانش زبان فعلی نیست | دیده نمی‌شود؛ لایتنر و نشان‌هایش هم فقط در همان زبان دیده می‌شوند (§۹.۳) |

---

## ۱۶. پرامپت آماده برای ایجنت اندروید

```text
در ریپوی reedance-android، پشتیبانی ReeView را اضافه کن و نسخهٔ اپ را 0.1.10 (versionCode 11) کن.
مرجع کامل و قطعی: docs/interop/REEVIEW_ANDROID_FA.md در ریپوی khodehydro/reedance-desktop.
همهٔ عددها، نام‌ها، قاعده‌ها و پیام‌ها همان‌جاست. اگر چیزی مبهم بود، اول §15 را بخوان. حدس نزن.

کارها، به این ترتیب:
1. contracts/reeview.android.schema.json دسکتاپ را عیناً در android/app/src/main/assets/reeview.schema.json
   و contracts/reeview/reeview.android.schema.json کپی کن. پوشهٔ contracts/fixtures/android-packs/reeview/ دسکتاپ را
   عیناً در android/app/src/test/resources/reeview/ کپی کن.
2. StrictPackZip: پارامتر reeView (§3.4). PackMedia: clip.mp4 → video/mp4 و magic ftyp (§6.2).
3. install/ReeViewValidation.kt: schema با LessonValidation موجود، RV1 تا RV12 با همان پیام‌های دوزبانه (§5.3)،
   reeViewMediaFiles (§6.1). بیشتر از این بررسی نکن (D4).
4. install/ReeViewInstaller.kt به الگوی ReeTalkInstaller (§7)، با verifyMedia برای هر کلیپ (§6.2).
5. assets/reeview_catalog.json با films خالی و loadReeViewFilms (§8). بدون sha256، حجم و نسخه، دکمه‌ای در کار نیست.
6. domain/ReeViewIds.kt و domain/ReeViewLessons.kt (§9.1 و §9.2). تغییرهای AppModel، ReviewScreen، ReviewWidget،
   کتابخانه و LessonPracticeSession (§9.3). Room دست نمی‌خورد (D1).
7. UI: کاشی و مسیر در «یادگیری»، فهرست فیلم‌ها، صفحهٔ فیلم، صفحهٔ کارت با پلیر SurfaceView امن، زیرنویس روی تصویر
   و پنج تب (§10). پخش جمله فقط صوتی با تراک ویدئوی خاموش (§10.6).
8. data/ReeViewProgressStore.kt (§11). LessonAccess.limit("reeview") = 0 برای پریمیوم بدون اشتراک (D5).
9. تست‌های §13 (ReeViewZipTest، ReeViewValidationTest، ReeViewPackTest، ReeViewCatalogTest، ReeViewIdsTest،
   ReeViewLessonsTest، ReeViewProgressTest، ContentAccessTest و scripts/test_assets.py) و بند docs/STATUS.md.
10. versionCode 11 و versionName "0.1.10".

معیار پذیرش: هر 8 بستهٔ فیکسچر نتیجهٔ ستون installable در index.json را دارند. هر 15 حالت index.json همان
button و expect را می‌دهند. تست‌های قبلی آهنگ، ری‌تاک و ویس بی‌تغییر سبزند. روی دستگاه، با نصب v1 و زدن
جمله‌های کارت ۱، چهار بوق 440، 550، 660 و 770 هرتز جدا شنیده می‌شود، بدون تصویر.
در پایان گزارش بده: فهرست فایل‌ها، نتیجهٔ تست‌ها و هر جا که مجبور شدی از این سند دور شوی، با دلیل.
```
