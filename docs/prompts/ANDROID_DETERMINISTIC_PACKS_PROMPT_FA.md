# پرامپت ایجنت اندروید: بستهٔ قطعی، نام `v000003.rdpack` و دکمهٔ به‌روزرسانی با مقایسهٔ نسخه (Studio 1.0.72)

> **راهنما برای صاحب پروژه:** این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند.
> بازبینی شاخهٔ `arena/52f06eda-reedance-android` در کامیت `09e540f` نشان داد که اپ امروز **بسته‌های Studio 1.0.72 را رد می‌کند.** دلیلش این است که schema اپ در `release` فیلد `releasedAt` را اجباری می‌داند و نام فایل را با هش (`v000001-<sha256>.rdpack`) می‌خواهد.

---

## شروع پرامپت

### ۱. نقش و هدف

تو ایجنت اندروید **Reedance** هستی. از Studio **1.0.72** فایل `.rdpack` **قطعی** است:

- همان محتوا و همان نسخه، روی هر سیستمی (صاحب کار یا کارمند)، **دقیقاً همان بایت‌ها** را می‌دهد.
- در بسته هیچ تاریخ، عدد تصادفی یا اطلاعات سیستم نیست. `releasedAt` حذف شد.
- nonce رمزنگاری از خود محتوا ساخته می‌شود (HMAC). خواندن آن برای تو **هیچ تغییری** نمی‌خواهد، چون nonce مثل قبل در هدر بسته است.
- **هش کل فایل، manifest و امضا دیگر وجود ندارد.** `packageSha256` از کاتالوگ حذف شد.
- **نسخه داخل خود بسته است** (`release.contentVersionCode`). صاحب کار عدد را در Studio انتخاب می‌کند و نام فایل همان عدد است: `v000003.rdpack`.
- فقط اپ ری‌دنس این فرمت را می‌شناسد: هدر `RDPK`، AES-256-GCM با کلید `enc-main` و ZIP داخلی.

هیچ اپ یا بسته‌ای منتشر نشده است. پس شکل قدیمی را **کامل پاک کن.** کد سازگاری، حالت «اگر بسته هش داشت» یا مهاجرت نگه ندار.

### ۲. منابع (اول کامل بخوان)

ریپوی `https://github.com/khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`:

1. `docs/interop/PACK_FILE_NAMES_FA.md`: قاعدهٔ نام، نسخه و دکمه. **مرجع اصلی این کار همین فایل است.**
2. `docs/CRYPTO.md`: فرمت بسته و nonce قطعی.
3. `docs/ANDROID_PACK_SPEC.md`: هدر، کلیدها و ZIP.
4. `docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md`: بازگرداندن رسانه بر اساس نسخه (نه هش).
5. `contracts/lesson.schema.json` و `contracts/lesson-release.fragment.json`.
6. `contracts/fixtures/`: `v000001.rdpack`، `keys.test.json`، `android-packs/` (۱۵ بسته، ۳۱ مورد در `index.json`) و `android-packs/reeview/` (۱۳ مورد).

**قدم اول:** همهٔ `docs/interop/*`، `contracts/*.json` و `contracts/fixtures/**` را از دسکتاپ دوباره کپی کن. فیکسچرهای قدیمی را نگه ندار، چون همه با نام و بایت تازه ساخته شده‌اند.

### ۳. قاعده‌ها

**نسخه:**

| کجا | مقدار |
|---|---|
| آهنگ | `lesson.json` → `release.contentVersionCode` (اجباری) و `release.displayVersion` |
| ری‌تاک | `dialogue.json` → `contentVersionCode` |
| ری‌ویو | `reeview.json` → `contentVersionCode` |
| نام فایل | `^v([0-9]{6,10})\.rdpack$`، مثلاً `v000003.rdpack` (عدد ۱ تا ۲۱۴۷۴۸۳۶۴۷) |
| کاتالوگ سرور | `packageVersion` (اجباری) و `packageSizeBytes` (اختیاری، فقط برای نوار پیشرفت) |

- **عدد نام = نسخهٔ داخل بسته = `packageVersion` کاتالوگ.** اگر یکی نخواند، بسته رد می‌شود.
- شکل `v000001-<sha256>.rdpack` دیگر نام بسته نیست و **رد** می‌شود.
- `release` در درس آهنگ **اجباری** است. درسی که `release` ندارد رد می‌شود و هیچ fallback ندارد.

**دکمهٔ هر بسته در فهرست** (نسخهٔ سرور در برابر نسخهٔ نصب‌شده روی گوشی):

| حالت | دکمه |
|---|---|
| نصب نشده | «دانلود» |
| `packageVersion` > نسخهٔ نصب‌شده | **«به‌روزرسانی»** (با نشان کوچک «نسخهٔ تازه») |
| برابر | «به‌روز است»؛ اگر رسانه حذف شده باشد «بازگرداندن صدا» |
| `packageVersion` < نسخهٔ نصب‌شده | هیچ کاری نکن (rollback نداریم) |

**بعد از دانلود:**

1. هدر و تگ GCM را بررسی کن.
2. ZIP را با `StrictPackZip` باز کن.
3. JSON را اعتبارسنجی کن، و sha256 هر فایل داخل بسته را با sha256های داخل JSON محتوا مقایسه کن. **این‌ها می‌مانند.**
4. شناسه، زبان و دسته باید با کاتالوگ بخوانند.
5. نسخهٔ داخل بسته را با `packageVersion` مقایسه کن:
   - برابر: نصب کن.
   - کمتر: یعنی هاست هنوز نسخهٔ قبلی را می‌دهد. نسخهٔ نصب‌شده دست‌نخورده می‌ماند و پیام «نسخهٔ تازه هنوز روی سرور آماده نیست» نشان بده.
   - بیشتر: رد کن.
6. هر خطا: نسخهٔ قبلی دست‌نخورده می‌ماند. نصب اتمیک است.

### ۴. فایل‌هایی که باید عوض شوند (کامیت `09e540f`)

مسیرها نسبت به `android/app/src/main/` هستند.

| فایل | امروز | کار |
|---|---|---|
| `assets/lesson.schema.json` | `release` فیلد `releasedAt` را می‌خواهد (`additionalProperties: false`)، پس **بستهٔ تازه رد می‌شود** | از `contracts/lesson.schema.json` دسکتاپ کپی شود؛ `release.required = [contentVersionCode, displayVersion]` |
| `java/…/install/DirectSongPack.kt` خط ۲۴ و `version()` خط ۵۴–۷۵ | regex با sha؛ بدون `release` به عدد دیگری برمی‌گردد | regex `^v([0-9]{6,10})\.rdpack$`؛ `release` اجباری، بدون fallback |
| `java/…/install/PackInstaller.kt` خط ۳۲۵ و ۴۰۵ | regex با sha؛ `seen.packageSha256` | مثل بالا؛ مقایسه فقط با نسخه |
| `java/…/install/PackVersions.kt` | `Installed(version, sha256)`، CONFLICT روی sha، کلید `DIRECT:<sha>`، regex `GENERATION` | فقط `Installed(version)`؛ CONFLICT و کلید sha حذف |
| `java/…/install/LessonValidation.kt` خط ۱۰۲ | `release` اختیاری | اجباری |
| `java/…/data/Database.kt`، `LocalContentRepository.kt` خط ۵۳–۵۷، `ReeViewCatalog.kt` خط ۳۷ و ۵۷، `ui/PackUpdate.kt` خط ۲۸ | `packageSha256` | حذف ستون و فیلد؛ migration پایگاه‌داده لازم نیست، چون چیزی منتشر نشده و نسخهٔ پایگاه را از اول بساز |
| `java/…/install/ReeViewInstaller.kt` خط ۳۷۵ | regex پوشه با sha | sha حذف؛ پوشه `v000003` |
| `java/…/contract/PackVerifier.kt` خط ۶۷ و ۸۰ | `releasedAt` در manifest | حذف کامل مسیر manifest |
| `ui/PackUpdate.kt` | تصمیم دکمه با sha | جدول دکمهٔ بخش ۳، فقط با نسخه |
| بازگرداندن رسانه (`MEDIA_OFFLOAD_ANDROID_FA.md`) | پیدا کردن بسته با sha | با `songId` + نسخهٔ نصب‌شده؛ اگر سرور نسخهٔ بالاتری دارد، به‌جای بازگرداندن «به‌روزرسانی» پیشنهاد شود |

### ۵. آزمون‌ها (همه باید سبز باشند)

1. **بردار:** `contracts/fixtures/v000001.rdpack` با کلید `keys.test.json` باز شود و nonce هدر برابر `nonceBase64url` باشد.
2. **قطعی‌بودن (خواننده):** دو بار رمزگشایی و استخراج یک بسته، فایل‌های یکسان بدهد.
3. **`android-packs/index.json`:** هر ۳۱ مورد نتیجهٔ ثبت‌شده (`ok` یا کد خطا) را بدهند.
4. **`android-packs/reeview/`:** هر ۱۳ مورد.
5. **نام:** `v000003.rdpack` پذیرفته شود؛ `v3.rdpack`، `v0000003.rdpack`، `v000003-<64hex>.rdpack` و `v000000.rdpack` رد شوند.
6. **دکمه:** نصب‌نشده → دانلود؛ ۲ در برابر ۳ → به‌روزرسانی؛ ۳ در برابر ۳ → به‌روز؛ ۴ در برابر ۳ → هیچ.
7. **هاست کهنه:** کاتالوگ ۴، بستهٔ دانلودشده ۳ → نسخهٔ نصب‌شده دست‌نخورده و پیام مناسب.
8. **بدون `release`:** درس بدون `release` رد شود.

### ۶. پذیرش (قبل از گزارش اجرا کن)

```
grep -rn "packageSha256\|releasedAt\|DIRECT:\|GENERATION" android/app/src   # باید خالی باشد
grep -rnE "\[0-9a-f\]\{64\}" android/app/src/main/java/com/hydro/reedance/install  # باید خالی باشد
./gradlew :app:testDebugUnitTest
```

### ۷. گزارش

فهرست فایل‌های عوض‌شده، خروجی سه دستور بالا و یک اسکرین‌شات از فهرست بسته‌ها با دکمهٔ «به‌روزرسانی».

## پایان پرامپت
