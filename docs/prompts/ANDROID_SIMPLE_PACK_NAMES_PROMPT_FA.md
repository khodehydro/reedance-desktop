# پرامپت ایجنت اندروید — نام ساده برای فایل بسته (`01.rdpack`) + نسخه از داخل بسته

> برای: ایجنت مخزن `khodehydro/reedance-android` (پایه: 0.1.7، کامیت `1150aba`)
> مرجع: استودیو 1.0.35 — `docs/interop/PACK_FILE_NAMES_FA.md`، `src/shared/packNames.ts`، `src/main/packCheck.ts`
> بسته‌های واقعی آزمون: `contracts/fixtures/android-packs/` (۱۵ بسته، ۳۵ حالت در `index.json`)

---

سلام. اپراتور می‌خواهد فایل‌های بسته را روی هاست دانلود با نام ساده نگه دارد، مثلاً `01.rdpack`، و برای هر نسخهٔ تازه همان فایل را جایگزین کند. استودیو و پنل این را پشتیبانی می‌کنند. اپ اندروید باید هماهنگ شود.

## وضعیت فعلی اپ (0.1.7) و مشکل

- `install/DirectSongPack.kt` → `parse(packageUrl)` فقط نام `^v([0-9]{6,10})-([a-f0-9]{64})\.rdpack$` را می‌پذیرد و نسخه و هش را **از نام فایل** می‌گیرد. با `01.rdpack` خطای «نام فایل بسته معتبر نیست» می‌دهد.
- `isDirect(source)` هم به همین دلیل برای نام ساده false است.
- `PackInstaller.installDirect` بعد از دانلود فقط `hash(pack) == name.sha256` را چک می‌کند.
- ری‌تاک (`ReeTalkInstaller`) به نام فایل نگاه نمی‌کند؛ نسخه، هش، حجم، شناسه و دسته را از کاتالوگ می‌گیرد. این درست است و فقط قاعدهٔ نام لینک باید اضافه شود.

## قرارداد (عیناً پیاده کنید)

### نام فایل (آخرین بخش مسیر `packageUrl`)
1. **نسخه‌دار**: `^v([0-9]{6,10})-([a-f0-9]{64})\.rdpack$`
   - عدد canonical است: `digits == version.toString().padStart(6,'0')`.
   - بازهٔ عدد: ۱ تا `Int.MAX_VALUE`.
2. **ساده**: `^[a-z0-9][a-z0-9_-]{0,63}\.rdpack$` و **نه** `^v[0-9]`.
3. هر چیز دیگر → رد، قبل از دانلود.

### لینک
فقط `https` پذیرفته می‌شود، با host. user/password، query و fragment مجاز نیست. اگر چیزی غیر از این بود، قبل از دانلود رد کنید.

### منبع حقیقت
- **نسخه** = داخل بسته: آهنگ `lesson.json.release.contentVersionCode`، ری‌تاک `dialogue.json.contentVersionCode`.
- **هش و حجم** = کاتالوگ: `packageSha256`، و `packageSizeBytes` اگر هست.
- کاتالوگ (`GET /api/catalog/v1`) برای آهنگ این فیلدها را دارد: `songId`، `language`، `packageVersion`، `packageSha256`، `packageUrl` (برای premium برابر null).
  - `packageSizeBytes` آهنگ را پنل به‌زودی اضافه می‌کند، پس اختیاری بخوانید.
  - ری‌تاک علاوه بر این‌ها `dialogueId`، `categoryId` و `packageSizeBytes` دارد.

## کارها

### ۱) قاعدهٔ مشترک نام و لینک
یک تابع خالص بنویسید (مثلاً `PackFileName.classify(url)`) که یکی از این سه را برگرداند:
- `Versioned(version, sha256)`
- `Simple`
- خطای دوزبانه

قاعده باید دقیقاً همان `classifyPackName` و `packageUrlName` در `src/shared/packNames.ts` باشد. همین تابع را هم برای آهنگ و هم برای ری‌تاک صدا بزنید.

### ۲) تصمیم قبل از دانلود
این تصمیم همان `decideUpdate` در `src/main/packCheck.ts` است:
- `packageVersion` نامعتبر یا null → رد («نسخهٔ تأییدشده در کاتالوگ نیست»).
- `packageUrl == null` → رد (premium).
- نام نسخه‌دار:
  - عدد نام باید برابر `packageVersion` باشد.
  - اگر `packageSha256` هست، هش نام باید با آن برابر باشد.
  - در غیر این صورت رد.
- نام ساده بدون `packageSha256` → رد.
- مقایسه با نسخهٔ نصب‌شده:
  - نصب‌نشده → «دانلود».
  - نسخهٔ بالاتر → «به‌روزرسانی».
  - برابر با همان هش → به‌روز است و دکمه‌ای نمایش داده نمی‌شود.
  - برابر با هش دیگر → خطای ناسازگاری.
  - کمتر → رد (بدون rollback).
- منطق `SeenManifest` (بالاترین نسخهٔ دیده‌شده و هش آن) را نگه دارید. فقط ورودی‌اش را از کاتالوگ بگیرید، نه از نام فایل.

### ۳) آهنگ: نصب مستقیم با نام ساده
- `DirectSongPack.parse` را با تابع کار ۱ جایگزین کنید.
- برای `Versioned` رفتار فعلی بماند و علاوه بر آن، تطابق با کاتالوگ چک شود.
- برای `Simple` نسخهٔ مورد انتظار = `packageVersion` کاتالوگ و هش مورد انتظار = `packageSha256` کاتالوگ.
- `isDirect(source)` باید برای نام ساده هم true باشد، به شرط داشتن `packageSha256` و `packageVersion`.
- مراحل `installDirect`:
  1. دانلود با سقف ۲۵۶ مگابایت و هدر `Cache-Control: no-cache`.
  2. SHA-256 = هش مورد انتظار. اگر `packageSizeBytes` هست، حجم هم باید برابر باشد.
  3. رمزگشایی و اعتبارسنجی مثل قبل.
  4. **حتماً** `release` وجود داشته باشد (برای نام ساده تنها منبع نسخه است) و `release.contentVersionCode == packageVersion`. برای نام نسخه‌دار، این عدد با عدد نام هم برابر باشد.
  5. `songId` و `targetLanguage` = کاتالوگ.
  6. فعال‌سازی staged، طوری که اگر هر مرحله شکست خورد، نسخهٔ قبلی فعال بماند.
- `DirectSongPack.payload(...)` را از نسخه و هش مورد انتظار بسازید، نه از نام فایل.

### ۴) ری‌تاک
- قاعدهٔ نام لینک (کار ۱) را به `ReeTalkPackSpec` / `ReeTalkInstaller` اضافه کنید. بقیهٔ چک‌های فعلی درست است.
- دانلود با `Cache-Control: no-cache`.

### ۵) پیام «هاست هنوز نسخهٔ قبلی است»
اگر فایل دانلودشده با نام ساده، هش متفاوت با کاتالوگ داشت ولی نسخهٔ داخلش کمتر از `packageVersion` بود، پیام مشخص بدهید:

«فایل روی هاست هنوز نسخهٔ قبلی است؛ کمی بعد دوباره تلاش کنید / The host still serves the previous version; try again later»

نسخهٔ نصب‌شده دست نخورد. همین وضعیت در `checkAgainstCatalog` استودیو با متن `the host still serves v… under this name` گزارش می‌شود.

### ۶) تست با بسته‌های واقعی استودیو
- پوشهٔ `contracts/fixtures/android-packs/` را از مخزن استودیو، بایت‌به‌بایت، به `app/src/test/resources/` (یا androidTest) کپی کنید.
- برای **هر** حالت `cases` در `index.json`:
  - با `catalog` و `installed`، دکمه باید برابر `button` باشد (`download` / `update` / `none`).
  - اگر `file` دارد، بعد از «دانلود» آن فایل (از روی دیسک، به‌جای شبکه) نتیجه باید `expect` باشد:
    - `install` = فعال شود
    - `reject` = نسخهٔ قبلی بماند
    - `refuse` = اصلاً دانلود نشود
    - `no-action` = به‌روز است
- حالت‌های تازهٔ 1.0.35:
  - `song-simple-install-v1`، `song-simple-update-v2`
  - `song-simple-host-still-old`، `song-simple-up-to-date`
  - `song-simple-without-catalog-sha`، `song-simple-no-release`
  - `song-invalid-link-name`، `song-link-with-query`، `song-premium-no-public-link`
  - `reetalk-simple-install-v1-without-cover`، `reetalk-simple-update-v2-with-cover`، `reetalk-simple-host-still-old`
- همهٔ بسته‌ها با کلید داخلی `enc-main` رمز شده‌اند (همان کلید `StudioEmbeddedKeys`).
- تست واحد قاعدهٔ نام با این فهرست:
  - درست: `01.rdpack`، `1.rdpack`، `en-t01-s01.rdpack`، `quiet_step.rdpack`، `v.rdpack`، `video.rdpack`، ۶۴ حرف + `.rdpack`، `v000001-<sha>.rdpack`
  - غلط: `v01.rdpack`، `v1.rdpack`، `v0000001-<sha>.rdpack`، `v000000-<sha>.rdpack`، `v2147483648-<sha>.rdpack`، `01.RDPACK`، `Song.rdpack`، `-01.rdpack`، `_01.rdpack`، `01 .rdpack`، `01.repack`، `01`، `.rdpack`، ۶۵ حرف، حروف فارسی

## معیار پذیرش
- آهنگ و ری‌تاک با لینک `https://…/01.rdpack` نصب و به‌روزرسانی می‌شوند و نسخه از داخل بسته خوانده می‌شود.
- جایگزینی فایل روی هاست با نسخهٔ تازه، فقط وقتی کاتالوگ هم به‌روز شده باشد، نصب می‌شود. در غیر این صورت پیام کار ۵ نمایش داده می‌شود و نسخهٔ قبلی فعال می‌ماند.
- لینک‌های نسخه‌دار قدیمی بدون تغییر کار می‌کنند.
- همهٔ ۳۵ حالت `index.json` در تست‌ها سبزند و CI (یا دست‌کم `./gradlew test`) پاس است.
- `versionCode` و `versionName` اپ را بالا ببرید و در گزارش، فهرست فایل‌های تغییرکرده و نتیجهٔ تست‌ها را بنویسید.
