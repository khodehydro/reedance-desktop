# پرامپت ایجنت اندروید: نصب بستهٔ آهنگ بدون `latest.json` (فقط `.rdpack`)

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند.
> مسیرها و شماره‌خط‌ها از شاخهٔ `arena/52f06eda-reedance-android`، کامیت `5874501` برداشته شده‌اند (نسخهٔ 0.1.6، versionCode 7). اگر جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن.
> قرارداد مرجع در ریپوی استودیو (`khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`): `contracts/lesson-release.fragment.json` و بخش ۵ و ۶ از `docs/ANDROID_PACK_SPEC.md`.
> **فقط آهنگ.** ری‌تاک (`ReeTalkInstaller.kt`) و قرارداد `manifestVersion: 2` آن هیچ تغییری نمی‌کنند.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. از Reedance Studio **1.0.28** به بعد، خروجی هر آهنگ فقط این است:

```
<lang>/<songId>/
    v000007-<sha256 کل فایل>.rdpack
    cover.jpg        ← فقط برای لینک تصویر در پنل؛ داخل بسته هم ممکن است کاور باشد
```

استودیو دیگر برای آهنگ **`latest.json` و `manifests/` نمی‌سازد** و فایل‌های قدیمی را هم پاک کرده است. ادمین در پنل فقط لینک `.rdpack` و لینک تصویر را وارد می‌کند و کاتالوگ (`GET /api/catalog/v1`) برای هر آیتم `packageUrl` و `imageUrl` می‌دهد.

کار تو در این نسخه (**0.1.7**):
1. آهنگ را **مستقیم از `packageUrl`** نصب کن، بدون نیاز به manifest.
2. فیلد اختیاری تازهٔ **`release`** در `lesson.json` را بپذیر و برای anti-rollback از آن استفاده کن.
3. مسیر قدیمی (`manifestUrl` / `manifestAsset` و `installBundled`) **بدون تغییر رفتار** کار کند.

---

## ۱. قرارداد `release`

**از استودیو 1.0.31 هر بستهٔ آهنگ این بلوک را دارد؛ گزینه‌ای برای خاموش کردنش نیست.** نسخهٔ 0.1.6 کلید ناشناخته را رد می‌کند، پس بسته‌های تازه فقط با همین نسخه (0.1.7) نصب می‌شوند. در اسکیما «اختیاری» می‌ماند فقط برای بسته‌های قدیمی و bundled.

```json
"release": { "contentVersionCode": 7, "displayVersion": "1.2.0" }
```

- هر سه فیلد اجباری‌اند و هیچ کلید دیگری مجاز نیست.
- `contentVersionCode` دقیقاً همان عدد `v000007` در نام فایل است.
- بستهٔ بدون `release` هم معتبر است: آن‌وقت عدد نسخه را از نام فایل بگیر.

فرگمنت دقیق (همان فایلی که استودیو با آن اعتبارسنجی می‌کند):

<!-- release-fragment -->

```json
{
  "$comment": "Reedance lesson v1 extension: `release` (Studio 1.0.28, song packs without latest.json). Merge `properties` into the root `properties` of lesson.schema.json and `$defs` into its `$defs`. The block lives inside the encrypted pack, so the version travels with the content and does not depend on the file name or a manifest. Optional for the schema (older packs and bundled packs have no block); since Studio 1.0.31 every song pack carries it (Android builds before pack-only support reject it, so those builds cannot install new song packs). Only keywords the Android evaluator supports are used.",
  "properties": {
    "release": { "$ref": "#/$defs/release" }
  },
  "$defs": {
    "release": {
      "description": "Version of this song pack, chosen by the owner in Studio (1.0.72). The same content and version always give the same .rdpack bytes (deterministic packs), so there is no date and no hash. contentVersionCode is the number of the vNNNNNN.rdpack file name and only ever grows per songId; the server catalog announces it as packageVersion, and the app offers an update when that is higher than the installed one.",
      "type": "object",
      "additionalProperties": false,
      "required": ["contentVersionCode", "displayVersion"],
      "properties": {
        "contentVersionCode": { "type": "integer", "minimum": 1, "maximum": 2147483647 },
        "displayVersion": { "type": "string", "maxLength": 32, "pattern": "^(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})$" }
      }
    }
  }
}
```

**ادغام در اسکیمای اپ:** مثل `highlights`، `properties.release` را به ریشهٔ `properties` و `$defs.release` را به `$defs` در `assets/lesson.schema.json` اضافه کن. اگر نسخهٔ vendored اسکیمای مشترک را نگه می‌داری، کپی فرگمنت را هم کنارش بگذار و در یک تست ثابت کن که ادغام‌شده با فرگمنت استودیو یکی است. `LessonValidation.kt` همهٔ کلیدواژه‌های این فرگمنت را پشتیبانی می‌کند (`type`، `required`، `additionalProperties:false`، `minimum`/`maximum`، `maxLength`، `pattern`، `$ref`).

**قاعدهٔ معنایی:** اگر `release` هست، `release.contentVersionCode` باید با عدد نام فایل برابر باشد؛ وگرنه رد کن.

---

## ۲. نصب مستقیم از `packageUrl`

در `install/PackInstaller.kt` یک مسیر تازه بساز، مثلاً `installDirect(song, packageUrl, language, progress)`. آن را وقتی صدا بزن که آیتم کاتالوگ `packageUrl` دارد و `manifestUrl`/`manifestAsset` ندارد. گام‌ها، به همین ترتیب:

1. **نام فایل:** آخرین بخش مسیر URL باید با `^v([0-9]{6,10})-([a-f0-9]{64})\.rdpack$` جور باشد. عدد نسخه در بازهٔ `1..Int.MAX_VALUE` باشد و دقیقاً با صفرهای پیشوندی ۶ رقمی نوشته شده باشد (همان قاعدهٔ `importBundledPack`).
2. **anti-rollback پیش از دانلود:** نسخه باید از `dao.installed(song)?.activeVersionCode` و از `dao.seen(song)?.highestVersionCode` **بزرگ‌تر** باشد. برابر یعنی «همین نسخه نصب است»؛ کمتر یعنی رد.
3. **دانلود:** فقط HTTPS و فقط از `allowedHosts`. سقف حجم ۲۵۶ MiB (`268435456`). فضای خالی را مثل مسیر فعلی چک کن. از همان `download(...)` با قید redirect استفاده کن.
4. **هش:** `sha256(فایل)` باید با هش داخل نام برابر باشد.
5. **رمزگشایی:** با `enc-main` (همان `decrypt(...)`). GCM یکپارچگی بایت‌ها را تأیید می‌کند. برای این کار یک payload داخلی مثل `importBundledPack` بساز: `manifestVersion 1`، `songId`، `targetLanguage`، `contentVersionCode`، و `package.sha256` + `encryptionKeyId: "enc-main"`.
6. **اعتبارسنجی:** `validateAndActivate` با اسکیمای ادغام‌شده. `songId` و `targetLanguage` درس باید با آیتم کاتالوگ برابر باشند. قاعدهٔ `release` از بخش ۱ را هم اعمال کن.
7. **ثبت:** فقط بعد از موفقیت کامل، نسخه و هش را در `SeenManifest` ذخیره کن تا بستهٔ قدیمی‌تر بعداً نصب نشود.

**نکته‌ها:**
- شرط فعلی `require(dao.seen(song) == null)` در `validateAndActivate` مخصوص بستهٔ bundled/تستی است. آن را برای مسیر مستقیم **اعمال نکن**؛ مسیر مستقیم با هش، GCM و نسخهٔ صعودی محافظت می‌شود.
- state نصب را یک مقدار تازه بگذار (مثلاً `"DIRECT"`) و آن را به فهرست stateهایی که در بررسی هویت lexemeها خوانده می‌شوند اضافه کن.
- پیام خطاها دو‌زبانه باشند، مثل بقیهٔ installer.

---

## ۳. سازگاری

- مسیر `manifestUrl`/`manifestAsset` و `PackVerifier.manifest(...)` **دست نخورد**. آهنگی که هنوز `latest.json` دارد مثل قبل نصب می‌شود.
- `installBundled` همان رفتار قبل را دارد. فقط اسکیمای ادغام‌شده حالا `release` را هم می‌پذیرد.
- ری‌تاک هیچ تغییری نمی‌کند.
- اگر یک آیتم هم `manifestUrl` و هم `packageUrl` داشت، مسیر امضاشده را ترجیح بده.

---

## ۴. تست‌ها (لازم)

- درس با `release` معتبر پذیرفته می‌شود؛ با کلید اضافه داخل `release`، `contentVersionCode` صفر، `displayVersion` غیر semver یا هر کلید دیگری (از جمله `releasedAt` قدیمی؛ از 1.0.72 بسته تاریخ ندارد) رد می‌شود.
- درس 0.1.6 بدون `release` همچنان معتبر است.
- `release.contentVersionCode` ≠ عدد نام فایل → رد.
- نصب مستقیم: نام نامعتبر، هش نادرست، بایت دستکاری‌شده (خطای GCM)، `songId` یا زبان متفاوت با کاتالوگ، و نسخهٔ برابر یا کمتر → همه رد؛ نسخهٔ بزرگ‌تر → نصب و ثبت در `SeenManifest`.
- بعد از نصب v8، تلاش برای v7 رد می‌شود (anti-rollback پایدار پس از restart).
- نصب با `latest.json` و نصب bundled مثل قبل سبز می‌مانند.

---

## ۵. تحویل

- `versionName` را 0.1.7 و `versionCode` را 8 کن.
- در README اندروید بنویس که آهنگ‌ها از استودیو 1.0.28 بدون `latest.json` منتشر می‌شوند و این نسخه `release` را می‌شناسد.
- این نسخه همراه Bold لیریک و Bold داستان منتشر می‌شود؛ راهنمای کامل این دور: `ANDROID_SONG_UPDATE_0.1.7_PROMPT_FA.md`.
- به اپراتور بگو این نسخه باید **حداقل نسخهٔ لازم** شود، چون بسته‌های آهنگ استودیو 1.0.31 روی نسخه‌های قبلی نصب نمی‌شوند.
- خلاصهٔ تغییرات و commit را گزارش بده.
