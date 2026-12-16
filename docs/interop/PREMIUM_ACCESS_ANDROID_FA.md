# محتوای پریمیوم و اشتراک آفلاین در اندروید: راهنمای کامل

> از Studio 1.0.59، بازنویسی برای 1.0.62 (`access` در هر بسته اجباری؛ بدون کلید و بدون بستهٔ قدیمی) · قرارداد `access` در `contracts/lesson-access.fragment.json` · مرجع اجرایی: `src/shared/access.ts` و `src/shared/entitlement.ts`
> همهٔ فایل‌های مرجع در ریپوی دسکتاپ `khodehydro/reedance-desktop` هستند (جدول §۲).
> این سند جای تصمیم D5 در [`REEVIEW_ANDROID_FA.md`](REEVIEW_ANDROID_FA.md) و هر «پیش‌نمایش» محتوای پریمیومِ **نصب‌شده** را می‌گیرد. هر جا با سندهای قبلی فرق داشت، این سند معتبر است.

این سند برای ایجنت اندروید و برنامه‌نویس سرور است. هدف سه چیز است:

1. هر بسته (آهنگ، ری‌تاک، ReeView) **داخل خودش** می‌گوید رایگان است یا پریمیوم. این را استودیو هنگام خروجی نهایی می‌نویسد.
2. وقتی اشتراک کاربر تمام شود، **همهٔ** محتوای بسته‌های پریمیوم نصب‌شده قفل می‌شود: درس، متن، صدا، داستان، کلاس، ویس‌ها، واژه‌ها، کارت‌های لایتنر، نشان‌ها و سؤال‌ها. با تمدید، همه با همان پیشرفت برمی‌گردند.
3. تعداد و مدت اشتراک روی سرور ثبت می‌شود و **همان لحظه** یک نسخهٔ امضاشده‌اش روی گوشی ذخیره می‌شود. اگر کاربر آنلاین نشود، اپ زمان باقی‌مانده را از همین نسخهٔ محلی حساب می‌کند و سر موعد قفل می‌کند. عقب کشیدن ساعت گوشی اشتراک را تمدید نمی‌کند.

همهٔ عددها، نام‌ها و ترتیب بررسی‌ها نهایی‌اند و با فایل‌های تست مشترک (§۱۳) سنجیده می‌شوند. اگر چیزی در کد اندروید با این سند نخواند، اول §۱۲ (حالت‌های مرزی) را ببین. حدس نزن.

## فهرست

- [۰. خلاصه در دوازده خط](#۰-خلاصه-در-دوازده-خط)
- [۱. تصمیم‌های قطعی](#۱-تصمیمهای-قطعی)
- [۲. فایل‌های مرجع](#۲-فایلهای-مرجع)
- [۳. بلوک `access` داخل بسته](#۳-بلوک-access-داخل-بسته)
- [۴. نصب: خواندن و نگه‌داشتن نوع دسترسی](#۴-نصب-خواندن-و-نگهداشتن-نوع-دسترسی)
- [۵. اشتراک: پاکت امضاشدهٔ سرور](#۵-اشتراک-پاکت-امضاشدهٔ-سرور)
- [۶. ذخیرهٔ محلی](#۶-ذخیرهٔ-محلی)
- [۷. تصمیم آفلاین و ساعت قابل‌اعتماد](#۷-تصمیم-آفلاین-و-ساعت-قابلاعتماد)
- [۸. همگام‌سازی با سرور](#۸-همگامسازی-با-سرور)
- [۹. قفل کردن: همهٔ جاهای اپ](#۹-قفل-کردن-همهٔ-جاهای-اپ)
- [۱۰. صفحهٔ اشتراک و پیام‌ها](#۱۰-صفحهٔ-اشتراک-و-پیامها)
- [۱۱. سرور: جدول‌ها، محاسبه، امضا، endpointها](#۱۱-سرور-جدولها-محاسبه-امضا-endpointها)
- [۱۲. حالت‌های مرزی](#۱۲-حالتهای-مرزی)
- [۱۳. تست‌ها و فیکسچرها](#۱۳-تستها-و-فیکسچرها)
- [۱۴. ترتیب انتشار](#۱۴-ترتیب-انتشار)
- [۱۵. چک‌لیست نهایی](#۱۵-چکلیست-نهایی)
- [۱۶. پرامپت آماده برای ایجنت اندروید](#۱۶-پرامپت-آماده-برای-ایجنت-اندروید)

---

## ۰. خلاصه در دوازده خط

1. استودیو در `lesson.json`، `dialogue.json` و `reeview.json` **همیشه** یک بلوک ریشه می‌نویسد: `"access": { "tier": "premium" }` یا `"free"`. فقط همین یک کلید. این بلوک داخل بستهٔ رمزشده است و برچسب AES-GCM از آن محافظت می‌کند، پس کسی نمی‌تواند پریمیوم را رایگان کند.
2. `access` **اجباری** است (در schema هم `required`). هنوز هیچ اپ یا بسته‌ای منتشر نشده، پس «بستهٔ قدیمی بی‌`access`» وجود ندارد: بستهٔ بی‌`access` نصب نمی‌شود و هیچ پیش‌فرضی (نه از کاتالوگ، نه «رایگان») برایش نیست.
3. رکورد کاتالوگ هم باید `access` داشته باشد و با بسته یکی باشد (`premium` = `paid`، `free` = `free`). نبودن یا ناهمسانی = نصب رد می‌شود. پنل این مقدار را از خود بسته برمی‌دارد.
4. نصب‌کننده‌ها (آهنگ، `ReeTalkInstaller`، `ReeViewInstaller`) نوع دسترسی را در یک فایل کوچک کنار بسته‌ها ثبت می‌کنند: `ContentAccessStore` (§۴.۳). همه‌جای اپ از همین می‌خواند.
5. سرور منبع حقیقت اشتراک است. بعد از هر خرید، تمدید، بازپرداخت یا ورود، یک **پاکت امضاشده** (Ed25519) برای همان کاربر و همان نصب برمی‌گرداند (§۵).
6. اپ پاکت را **دقیقاً با همان بایت‌ها** ذخیره می‌کند: رمزشده با کلید Android Keystore، در `noBackupFilesDir` (از بکاپ بیرون است). کنارش یک «لنگر ساعت» و «بالاترین زمان دیده‌شده» می‌گذارد (§۶).
7. تصمیم آفلاین: اشتراک فعال است اگر و فقط اگر امضا درست، دستگاه همین دستگاه، وضعیت `active` و **زمان قابل‌اعتماد** < `expiresAtMs` باشد (§۷).
8. زمان قابل‌اعتماد هرگز عقب نمی‌رود: بیشینهٔ ساعت گوشی، بالاترین زمان دیده‌شده، زمان سرورِ پاکت، و (در همان روشن‌شدن) زمان سرور + `elapsedRealtime` گذشته از همگام‌سازی.
9. `PremiumEntitlement.active` از همین ارزیابی می‌آید و هر ۳۰ ثانیه، هنگام برگشت به اپ و دقیقاً سر لحظهٔ انقضا دوباره حساب می‌شود.
10. قفل: `LessonAccess(premium, subscribed)` برای بستهٔ پریمیوم بدون اشتراک یعنی **همه‌چیز بسته** (`limit = 0`). پیش‌نمایش «فصل اول» و «کارت اول» برای بستهٔ پریمیومِ نصب‌شده دیگر نیست.
11. واژه‌ها و کارت‌ها: هر `ReviewCard`، `Bookmark` و `QuizResult` یک `songId` دارد. اگر آن محتوا پریمیوم و اشتراک غیرفعال باشد، آن ردیف دیده می‌شود ولی باز نمی‌شود و در مرور، ویجت، باشگاه و اعلان‌ها شمرده نمی‌شود. هیچ پیشرفتی پاک یا عوض نمی‌شود.
12. محتوای رایگان هیچ‌وقت قفل نمی‌شود. محتوای پایهٔ داخل اپ (`isEssentialSongId`) همیشه رایگان است.

---

## ۱. تصمیم‌های قطعی

| # | تصمیم | دلیل |
|---|---|---|
| P1 | نوع دسترسی **داخل خود بسته** است (`access.tier`)، نه فقط در کاتالوگ. | بستهٔ نصب‌شده آفلاین است. کاتالوگ ممکن است در دسترس نباشد یا عوض شود. بایت‌های بسته با AES-GCM احراز می‌شوند. |
| P2 | فقط دو مقدار: `free` و `premium`. هیچ کلید دیگری (تاریخ، قیمت، طرح) در بسته نیست. | تاریخ و طرح مال کاربر است، نه محتوا. اگر در بسته باشد، با هر تغییر طرح باید بسته عوض شود. |
| P3 | `premium` در بسته = `paid` در کاتالوگ؛ `free` = `free`. مقدار ناشناختهٔ کاتالوگ برای **نصب** ناهمسان است (رد، P4)؛ فقط برای کاشی محتوای نصب‌نشده (پیش از دانلود) مثل `paid` نمایش داده می‌شود (امن‌تر). | نام‌های فعلی کاتالوگ ری‌تاک و ReeView. |
| P4 | بسته همیشه `access` دارد و رکورد کاتالوگ هم باید داشته باشد و برابر باشد. بستهٔ بی‌`access` (`ACCESS_MISSING`)، رکورد بی‌`access` (`the catalog record has no access; …`) یا ناهمسانی (`access in the pack is … but the catalog says …`) = **نصب رد می‌شود**. | یا پنل اشتباه است یا فایل اشتباه آپلود شده. نصب بی‌صدا یکی از این دو خطا را پنهان می‌کند. هیچ بسته‌ای منتشر نشده، پس استثنای «بستهٔ قدیمی» لازم نیست. |
| P5 | بعد از نصب، **فقط** مقدار ثبت‌شده در `ContentAccessStore` ملاک قفل است. تغییر کاتالوگ بعدی روی بستهٔ نصب‌شده اثر ندارد. تغییر نوع دسترسی فقط با نسخهٔ تازهٔ بسته می‌رسد. | قفل نباید با یک فایل کاتالوگ خراب یا کش‌شده جابه‌جا شود. استودیو هم برای تغییر نوع، نسخهٔ بعدی می‌سازد. |
| P6 | منبع حقیقت اشتراک سرور است. اپ فقط **پاکت امضاشده** را باور می‌کند، نه عددی که خودش ذخیره کرده. | کاربر نمی‌تواند با ویرایش فایل یا SharedPreferences اشتراک بسازد. |
| P7 | تصمیم آفلاین هیچ سقف «باید آنلاین شوی» ندارد، مگر سرور در پاکت `maxOfflineMs` بگذارد (پیش‌فرض `null`). | خواستهٔ محصول: اپ تا پایان مدت خریده‌شده آفلاین کار کند. سرور اگر بخواهد می‌تواند سقف بگذارد. |
| P8 | زمان قابل‌اعتماد هرگز عقب نمی‌رود (§۷.۱). جلو بردن ساعت فقط به ضرر خود کاربر است و با اولین همگام‌سازی درست می‌شود. | جلوگیری از تمدید با عقب کشیدن ساعت. |
| P9 | پاکت به یک **نصب** گره خورده است (`deviceId`). پاکت کپی‌شده روی گوشی دیگر کار نمی‌کند. | جلوگیری از کپی فایل. |
| P10 | بستهٔ پریمیوم نصب‌شده بدون اشتراک: **همه‌چیز قفل** (`LessonAccess.limit(kind) = 0`). جای D5 («فقط کارت ۱») و پیش‌نمایش فصل اول کلاس / باکس اول ویس را برای بستهٔ نصب‌شده می‌گیرد. | خواستهٔ محصول: «تمام محتوای آن آهنگ قفل شود تا دوباره مشترک شود». |
| P11 | قفل یعنی **نشان ندادن**، نه تار کردن. محتوای قفل رندر نمی‌شود و صدایش پخش نمی‌شود. | اسکرین‌شات یا ابزار دسترس‌پذیری نباید محتوای قفل را بخواند. |
| P12 | قفل هیچ داده‌ای را پاک نمی‌کند: بسته روی دیسک می‌ماند، پیشرفت، جعبهٔ لایتنر، موعد مرور، نشان‌ها و نتیجه‌ها دست نمی‌خورند. | با تمدید همه‌چیز همان‌جا برمی‌گردد. |
| P13 | Room دست نمی‌خورد (مهاجرت تازه لازم نیست). نوع دسترسی در یک فایل JSON جدا ذخیره می‌شود. | همان سیاست D1 در ReeView. |

---

## ۲. فایل‌های مرجع

| فایل در ریپوی دسکتاپ | چیست | در اندروید |
|---|---|---|
| `contracts/lesson-access.fragment.json` | قطعهٔ schema برای `access` | در `assets/lesson.schema.json` ادغام شود (§۳.۲) |
| `contracts/reeview.android.schema.json` | schema خودبسندهٔ ReeView، حالا با `access` | جایگزین `assets/reeview.schema.json` |
| `src/shared/access.ts` | `readPackAccess`، `ACCESS_MISSING`، `catalogAccessOf` | مرجع §۳ و §۴ |
| `src/shared/entitlement.ts` | ارزیابی آفلاین، پذیرش پاکت، قاعدهٔ قفل | خط به خط به Kotlin برگردان (§۷) |
| `src/main/entitlementVectors.ts` | سازندهٔ تست‌وکتورها + `signEnvelope` (نمونهٔ امضای سرور) | مرجع امضای سرور (§۱۱.۴) |
| `contracts/fixtures/entitlement/vectors.json` | ۱۹ حالت ارزیابی، ۶ حالت پذیرش، ۶ حالت قفل | `src/test/resources/entitlement_vectors.json` (§۱۳) |
| `contracts/fixtures/access-packs/` | ۶ بستهٔ واقعی: آهنگ پریمیوم، آهنگ رایگان، ری‌تاک پریمیوم، و سه بستهٔ ردشدنی (بدون `access`، `tier: "gold"`، کلید اضافه) + `index.json` با ۱۱ حالت کاتالوگ | `src/test/resources/access-packs/` |
| `src/main/packCheck.ts` | `inspectPack(...).access` و `checkAgainstCatalog` | مرجع قاعدهٔ P4 |
| `docs/ANDROID_PACK_SPEC.md` §4 | فهرست بلوک‌های `lesson.json` | — |

---

## ۳. بلوک `access` داخل بسته

### ۳.۱ شکل

```json
"access": { "tier": "premium" }
```

| محتوا | فایل | جای بلوک |
|---|---|---|
| آهنگ | `lesson.json` | ریشه، آخرین کلید (بعد از `release`، `class`، `voices`) |
| ری‌تاک | `dialogue.json` | ریشه، آخرین کلید |
| ReeView | `reeview.json` | ریشه، بعد از `contentVersionCode` و پیش از `cards` |

قاعده‌ها:

- `access` **اجباری** است: یک شیء با **دقیقاً یک** کلید `tier`، و `tier` یکی از `"free"` یا `"premium"`.
- هر چیز دیگری خطاست و بسته نصب نمی‌شود: نبودن `access`، `"access": null`، `"access": "premium"`، `{ "tier": "gold" }`، `{ "tier": "premium", "expiresAt": "…" }`، `{}`.
- ترتیب کلیدها در JSON معنایی ندارد؛ جای بالا فقط عادت استودیو است.

### ۳.۲ schema

`lesson.json`: قطعهٔ `contracts/lesson-access.fragment.json` را مثل `lesson-release.fragment.json` ادغام کن:

- `properties.access` را به `properties` ریشهٔ `assets/lesson.schema.json` اضافه کن: `{ "$ref": "#/$defs/contentAccess" }`.
- `$defs.contentAccess` را به `$defs` اضافه کن. فقط از کلیدواژه‌هایی استفاده می‌کند که `LessonValidation` می‌شناسد: `type`، `additionalProperties`، `required`، `properties`، `enum`، `description`.
- `"access"` را به آرایهٔ `required` ریشه اضافه کن (قطعه آن را در `required` خودش دارد). خطای schema برای بستهٔ بی‌`access`: `$ must have required property 'access'`.

`reeview.json`: فایل `contracts/reeview.android.schema.json` را عیناً جای `assets/reeview.schema.json` بگذار (`$defs.contentAccess`، و `access` در `properties` و `required` شاخهٔ `reeview`).

`dialogue.json`: ری‌تاک schema ندارد و با کد بررسی می‌شود. در `validateReeTalk` همان قاعدهٔ `PackAccessReader.read` را بگذار (§۳.۳)؛ نبودن `access` هم خطاست.

> **مهم:** schema فعلی اندروید `lesson.json` دارای `access` را رد می‌کند (ریشه `additionalProperties: false` است) و استودیو از 1.0.62 همیشه آن را می‌نویسد. پس بسته‌های استودیو فقط روی اپی نصب می‌شوند که این قطعه را ادغام کرده است. چون اپ هنوز منتشر نشده، این ترتیب مشکلی نمی‌سازد (§۱۴).

### ۳.۳ خواندن (Kotlin)

همان `readPackAccess` در `src/shared/access.ts`:

```kotlin
enum class AccessTier { FREE, PREMIUM;
    val catalogValue get() = if (this == PREMIUM) "paid" else "free"
    companion object {
        fun parse(value: String?): AccessTier? = when (value) { "free" -> FREE; "premium" -> PREMIUM; else -> null }
    }
}

/** src/shared/access.ts ACCESS_MISSING (same text, for the log). */
const val ACCESS_MISSING = "access is missing: every pack carries access.tier (free or premium)"

object PackAccessReader {
    /** Throws IllegalArgumentException with the exact reason; the installer turns it into a refusal. */
    fun read(content: JsonObject): AccessTier {
        val raw = requireNotNull(content.get("access")) { ACCESS_MISSING }
        require(raw.isJsonObject) { "access must be an object" }
        val obj = raw.asJsonObject
        require(obj.size() == 1 && obj.has("tier")) { "access must have exactly one key, \"tier\"" }
        val tierJson = obj.get("tier")
        val tier = if (tierJson.isJsonPrimitive && tierJson.asJsonPrimitive.isString) AccessTier.parse(tierJson.asString) else null
        requireNotNull(tier) { "access.tier must be \"free\" or \"premium\"" }
        return tier
    }
}
```

`JsonNull` (یعنی `"access": null`) شیء نیست و رد می‌شود.

---

## ۴. نصب: خواندن و نگه‌داشتن نوع دسترسی

### ۴.۱ کجا در نصب‌کننده

در هر سه نصب‌کننده، **بعد از** اعتبارسنجی schema و معنایی و بررسی رسانه، و **پیش از** جابه‌جایی اتمیک پوشهٔ فعال:

1. `val tier = PackAccessReader.read(contentJson)` (اگر خطا داد، از جمله نبودن `access`، نصب رد می‌شود و پوشهٔ stage پاک می‌شود). schema همین را زودتر هم می‌گیرد؛ این خط محافظ دوم و منبع مقدار است.
2. قاعدهٔ کاتالوگ (§۴.۲) را روی `tier` و رکورد کاتالوگی که دانلود از آن شروع شد اجرا کن. اگر رد شد، نصب رد می‌شود.
3. نوع ثبت‌شده **همان `tier` بسته** است.
4. همهٔ کارهای فعلی نصب (جابه‌جایی، `.state`) و بلافاصله بعد، زیر همان قفل نصب: `ContentAccessStore.put(contentKey, record)`.

اگر برنامه بین جابه‌جایی پوشه و ثبت در `ContentAccessStore` بسته شد: در شروع بعدی برای هر بستهٔ نصب‌شده‌ای که رکورد ندارد، `content` را دوباره بخوان و رکورد را از `access` خود بسته بساز (`ContentAccessStore.repair`، §۴.۳). به کاتالوگ نیازی نیست.

### ۴.۲ قاعدهٔ کاتالوگ و نوع نهایی

`catalogAccess` = مقدار `access` در رکورد کاتالوگ (`"free"`، `"paid"`، هر رشتهٔ دیگر، یا نبودنِ کلید = `null`).

```kotlin
/** P4 (src/main/packCheck.ts checkAgainstCatalog): the catalog record must carry access and equal the pack. */
fun catalogAccessProblem(tier: AccessTier, catalogAccess: String?): String? = when (catalogAccess) {
    null -> "the catalog record has no access; the pack says ${tier.catalogValue}"
    tier.catalogValue -> null
    else -> "access in the pack is ${tier.name.lowercase()} (${tier.catalogValue}) but the catalog says $catalogAccess"
}
```

تابعی مثل «اگر بسته نگفت، از کاتالوگ بخوان» (`effectiveAccess`) وجود ندارد: نوع همیشه از بسته است.

جدول کامل (همان `contracts/fixtures/access-packs/index.json`):

| بسته | کاتالوگ | نتیجه | نوع ثبت‌شده |
|---|---|---|---|
| بسته | کاتالوگ | نتیجه | نوع ثبت‌شده | حالت در `index.json` |
|---|---|---|---|---|
| `premium` | `paid` | نصب | پریمیوم | `premium-pack-paid-catalog` |
| `premium` | `free` | **رد** | — | `premium-pack-free-catalog` |
| `premium` | بدون `access` | **رد** | — | `premium-pack-no-catalog-access` |
| `premium` | `vip` (ناشناخته) | **رد** | — | `premium-pack-unknown-catalog-value` |
| `free` | `free` | نصب | رایگان | `free-pack-free-catalog` |
| `free` | `paid` | **رد** | — | `free-pack-paid-catalog` |
| `free` | بدون `access` | **رد** | — | `free-pack-no-catalog-access` |
| ری‌تاک `premium` | `paid` | نصب | پریمیوم | `reetalk-premium-paid-catalog` |
| بدون `access` | هر چه | **رد** (schema + `ACCESS_MISSING`) | — | `missing-access` |
| `{ "tier": "gold" }` | هر چه | **رد** (schema) | — | `unknown-tier` |
| `{ "tier": "premium", "expiresAt": … }` | هر چه | **رد** (schema) | — | `extra-key` |

پیام رد برای کاربر: «این بسته با فهرست برنامه نمی‌خواند. بعداً دوباره امتحان کن. / This pack does not match the catalog. Try again later.» و متن فنی در لاگ.

### ۴.۳ `ContentAccessStore`

یک فایل JSON در `filesDir/content_access.json` (نه SharedPreferences، تا نوشتنش اتمیک باشد: فایل موقت + `renameTo`).

```json
{
  "v": 1,
  "items": {
    "quiet-step":               { "tier": "premium", "version": 4, "sha256": "…" },
    "reeview:en-the-lighthouse-keeper": { "tier": "free", "version": 1, "sha256": "…" }
  }
}
```

**کلید (`contentKey`) همان مقداری است که اپ همین الان در `ReviewCard.songId`، `Bookmark.songId` و `QuizResult` برای آن محتوا می‌نویسد:**

| محتوا | کلید |
|---|---|
| آهنگ | `songId` (مثل `quiet-step`) |
| ReeView | `reeViewFilmId(movieId)` = `reeview:<movieId>` |
| ری‌تاک | همان شناسه‌ای که کد فعلی ری‌تاک در `songId` ردیف‌های لایتنر و نشان می‌نویسد (پیش از کدنویسی در `ReeTalk*.kt` نگاه کن و همان را به کار ببر؛ شکل تازه نساز) |

API:

```kotlin
class ContentAccessStore(private val file: File) {
    @Synchronized fun tierOf(contentKey: String): AccessTier
    @Synchronized fun put(contentKey: String, tier: AccessTier, version: Long, sha256: String)
    @Synchronized fun remove(contentKey: String)          // only when the pack is deleted
    @Synchronized fun repair(installed: List<InstalledPack>) // §4.1, once at start-up
    val changes: StateFlow<Long>                           // bumps on every put/remove, for combine()
}
```

`tierOf` برای کلیدی که رکورد ندارد:

- `isEssentialSongId(key)` → `FREE`.
- هر کلید دیگر بدون رکورد → **`PREMIUM`** اگر محتوا نصب است ولی رکورد ندارد و `repair` هنوز اجرا نشده (امن‌تر)، و `FREE` اگر محتوا اصلاً نصب نیست (چیزی برای نشان دادن نیست؛ ردیف‌های لایتنر آن هم طبق قاعدهٔ فعلی «بسته را دوباره نصب کن» نشان داده می‌شوند).

حذف بسته: رکورد را پاک کن (`remove`)، ولی طبق P12 ردیف‌های لایتنر و نشان می‌مانند.

### ۴.۴ `.state` نصب‌کننده

به رکورد `.state` موجود (همان که `highestSeen` و نسخه را نگه می‌دارد) فیلد `"access": "premium" | "free"` (همان `tier` بسته) را اضافه کن. برای نمایش سریع و بررسی `repair` است؛ منبع حقیقت همچنان خود بسته است.

### ۴.۵ دانلود و به‌روزرسانی

- دانلود یا به‌روزرسانی بستهٔ پریمیوم (کاتالوگ `paid`، یا هر محتوایی که `tierOf` آن پریمیوم است؛ مقدار ناشناختهٔ کاتالوگ هم برای این تصمیم پریمیوم حساب می‌شود و نصبش بعد رد می‌شود) فقط با `PremiumEntitlement.active.value == true`. همان `check(allowed())` فعلی در شروع و در هر callback دانلود.
- به‌روزرسانی بستهٔ پریمیوم وقتی اشتراک تمام شده: دکمه «تمدید اشتراک» است و `openPremium()` را صدا می‌زند.
- اگر نسخهٔ تازه نوع را عوض کرد (پریمیوم → رایگان یا برعکس)، رکورد با نوع تازه بازنویسی می‌شود.

---

## ۵. اشتراک: پاکت امضاشدهٔ سرور

### ۵.۱ چرا پاکت

اگر اپ فقط «تاریخ پایان» را در SharedPreferences بنویسد، هر کسی با گوشی روت یا یک بکاپ دست‌کاری‌شده آن را عوض می‌کند. سرور به‌جایش یک JSON را با کلید خصوصی Ed25519 امضا می‌کند. اپ فقط کلید عمومی را دارد، پس می‌تواند بخواند و بسنجد ولی نمی‌تواند بسازد.

### ۵.۲ شکل پاکت (پاسخ endpoint و چیزی که ذخیره می‌شود)

```json
{
  "keyId": "ent-1",
  "payload": "<base64url بدون padding از بایت‌های UTF-8 JSON payload>",
  "signature": "<base64url بدون padding از امضای ۶۴ بایتی Ed25519>"
}
```

امضا روی این بایت‌هاست: `UTF-8("reedance-entitlement-v1\n")` و بلافاصله پشتش **بایت‌های decode شدهٔ `payload`**. اپ هیچ‌وقت JSON را دوباره serialize نمی‌کند؛ همان بایت‌ها را می‌سنجد و همان رشته‌ها را ذخیره می‌کند.

### ۵.۳ `payload` فیلد به فیلد

```json
{
  "v": 1,
  "userId": "u-1001",
  "deviceId": "d-7f3a9c2e1b",
  "seq": 6,
  "status": "active",
  "plan": "monthly",
  "subscriptionCount": 3,
  "totalDays": 150,
  "activeFromMs": 1792144800000,
  "expiresAtMs": 1805104800000,
  "serverTimeMs": 1795773600000,
  "maxOfflineMs": null,
  "periods": [
    { "id": "pay-1", "startsAtMs": 1792144800000, "endsAtMs": 1794736800000, "days": 30 },
    { "id": "pay-2", "startsAtMs": 1794736800000, "endsAtMs": 1797328800000, "days": 30 },
    { "id": "pay-3", "startsAtMs": 1797328800000, "endsAtMs": 1805104800000, "days": 90 }
  ]
}
```

| فیلد | نوع و دامنه | معنا |
|---|---|---|
| `v` | دقیقاً `1` | نسخهٔ قالب. هر مقدار دیگر = خراب (`malformed`). |
| `userId` | رشتهٔ ۱..۱۲۸ | شناسهٔ کاربر روی سرور. فقط برای نمایش و لاگ. |
| `deviceId` | رشتهٔ ۱..۱۲۸ | شناسهٔ همین نصب (§۶.۳). باید با شناسهٔ اپ برابر باشد. |
| `seq` | عدد صحیح ≥ ۱ | شمارندهٔ هر کاربر روی سرور؛ هر پاکت تازه یکی بیشتر. اپ پاکت با `seq` کمتر از بیشترینِ پذیرفته‌شده را قبول نمی‌کند. |
| `status` | `active` · `expired` · `none` · `revoked` | فقط `active` اشتراک فعال می‌دهد. |
| `plan` | رشتهٔ ۱..۶۴ | نام طرح برای نمایش (`monthly`، `quarterly`، …). |
| `subscriptionCount` | عدد صحیح ≥ ۰ | **تعداد** دوره‌های خریده‌شده (بدون بازپرداخت‌شده‌ها). |
| `totalDays` | عدد صحیح ≥ ۰ | **مجموع روزهای** خریده‌شده. |
| `activeFromMs` | میلی‌ثانیهٔ UTC، ۰..8.64e15 | آغاز اشتراک پیوستهٔ فعلی (۰ = ندارد). |
| `expiresAtMs` | میلی‌ثانیهٔ UTC | پایان اشتراک پیوستهٔ فعلی. **در همین لحظه** قفل می‌شود. برای `active` باید از `activeFromMs` بزرگ‌تر باشد. |
| `serverTimeMs` | میلی‌ثانیهٔ UTC | ساعت سرور هنگام امضا. پایهٔ ساعت قابل‌اعتماد. |
| `maxOfflineMs` | `null` یا عدد صحیح > ۰ | اختیاری: بیشترین زمان مجاز بدون همگام‌سازی. `null` = سقف ندارد (P7). |
| `periods` | آرایه، حداکثر ۵۰ | آخرین دوره‌ها، قدیمی به جدید. هر کدام `id` (۱..۱۲۸)، `startsAtMs` < `endsAtMs`، `days` ≥ ۱. فقط برای صفحهٔ اشتراک. |

- همهٔ عددها **صحیح** هستند (`1.0` پذیرفته است، `1.5` نه). هر فیلد نامعتبر = کل پاکت `malformed`.
- کلید ناشناختهٔ اضافی نادیده گرفته می‌شود (تا سرور بتواند بعداً فیلد اضافه کند).
- حداکثر طول `payload` پس از decode: ۱۶۳۸۴ بایت.

### ۵.۴ کلیدها

- اپ یک جدول ثابت دارد: `keyId → کلید عمومی خام ۳۲ بایتی Ed25519 (base64url)`. نسخهٔ release فقط کلیدهای تولیدی (`ent-1`، …) را دارد.
- کلید آزمایشی `ent-test-1` (در `vectors.json`) **فقط** در تست‌های واحد و build دیباگ. در release هرگز.
- `keyId` ناشناخته = `unknown-key` (اشتراک غیرفعال).
- چرخش کلید: سرور با کلید تازه امضا می‌کند؛ کلید قدیمی در اپ می‌ماند تا هر پاکتی که با آن امضا شده و هنوز می‌تواند فعال باشد، تمام شود (یعنی دست‌کم به اندازهٔ بلندترین طرح، مثلاً ۳۶۶ روز پس از چرخش). ساده‌ترین قاعده: کلید عمومی قدیمی را هرگز حذف نکن مگر نشت کرده باشد.

برای Ed25519 در اندروید: اگر اپ هنوز verifier دورهٔ `latest.json` را دارد همان را به کار ببر؛ وگرنه `org.bouncycastle:bcprov-jdk18on` (فقط کلاس‌های `Ed25519Signer` و `Ed25519PublicKeyParameters`؛ R8 بقیه را حذف می‌کند). `java.security` اندروید تا API 33 Ed25519 ندارد.

```kotlin
class Ed25519Verify(private val keys: Map<String, ByteArray>) {
    /** true / false, or null when the key id is unknown. */
    fun verify(keyId: String, message: ByteArray, signature: ByteArray): Boolean? {
        val raw = keys[keyId] ?: return null
        val signer = org.bouncycastle.crypto.signers.Ed25519Signer()
        signer.init(false, org.bouncycastle.crypto.params.Ed25519PublicKeyParameters(raw, 0))
        signer.update(message, 0, message.size)
        return signer.verifySignature(signature)
    }
}
```

---

## ۶. ذخیرهٔ محلی

### ۶.۱ چه چیزی ذخیره می‌شود (`StoredEntitlement`)

```json
{
  "envelope": { "keyId": "ent-1", "payload": "…", "signature": "…" },
  "anchor": { "serverTimeMs": 1795773600000, "elapsedMs": 81234567, "bootCount": 13 },
  "highWaterMs": 1795773600000,
  "highestSeq": 6
}
```

| فیلد | معنا |
|---|---|
| `envelope` | پاکت سرور، بایت به بایت همان که آمد |
| `anchor` | لحظهٔ همگام‌سازی: `serverTimeMs` پاکت، `SystemClock.elapsedRealtime()` و `BOOT_COUNT` در همان لحظه |
| `highWaterMs` | بالاترین زمان قابل‌اعتمادی که اپ تا حالا دیده؛ فقط بزرگ می‌شود؛ هر همگام‌سازی آن را برابر `serverTimeMs` می‌کند |
| `highestSeq` | بیشترین `seq` پذیرفته‌شده روی همین نصب |

«ثبت محلی هم‌زمان با سرور» یعنی: پاسخ خرید/تمدید **همان پاکت** را برمی‌گرداند و اپ آن را پیش از نشان دادن «خرید موفق» ذخیره می‌کند (§۸.۳). تعداد و مدت (`subscriptionCount`، `totalDays`، `periods`، `expiresAtMs`) داخل همین پاکت‌اند.

### ۶.۲ رمز و جای فایل

- فایل: `context.noBackupFilesDir/entitlement.bin`. این پوشه خودبه‌خود در Auto Backup و انتقال دستگاه نیست.
- محتوا: `iv (12 بایت) ‖ AES-256-GCM(JSON بالا)`، با کلیدی در `AndroidKeyStore` به نام `reedance_entitlement_v1` (`PURPOSE_ENCRYPT | PURPOSE_DECRYPT`، `BLOCK_MODE_GCM`، `ENCRYPTION_PADDING_NONE`، `setRandomizedEncryptionRequired(true)`). کلید Keystore از دستگاه بیرون نمی‌آید، پس بکاپ دستی فایل روی گوشی دیگر یا پس از پاک کردن داده باز نمی‌شود.
- نوشتن اتمیک: `entitlement.bin.tmp` → `fsync` → `renameTo`.
- خواندن ناموفق (کلید Keystore گم شده، فایل خراب، GCM نادرست) = «پاکتی نیست» (`no-entitlement`). فایل را پاک کن و اگر شبکه هست همگام‌سازی کن.
- برای امنیت بیشتر **لازم نیست** پاکت را رمز کنیم (امضا جعل را می‌گیرد). رمز برای این است که بکاپ قدیمی (با پاکت قدیمی و `highWaterMs` قدیمی) روی همان گوشی برنگردد (§۱۲، ردیف «بازگرداندن بکاپ»).

```kotlin
class KeystoreBox(private val alias: String = "reedance_entitlement_v1") {
    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getEntry(alias, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        gen.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build())
        return gen.generateKey()
    }
    fun seal(plain: ByteArray): ByteArray {
        val c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key())
        return c.iv + c.doFinal(plain)
    }
    fun open(sealed: ByteArray): ByteArray? = runCatching {
        require(sealed.size > 12 + 16)
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, 12))
        c.doFinal(sealed, 12, sealed.size - 12)
    }.getOrNull()
}
```

### ۶.۳ شناسهٔ نصب (`deviceId`)

- بار اول اپ: `"d-" + UUID.randomUUID()` (بدون خط تیره هم قبول است؛ ۸..۱۲۸ نویسه)، در `noBackupFilesDir/install_id`.
- هرگز از `ANDROID_ID`، IMEI یا شناسهٔ تبلیغاتی استفاده نکن.
- پاک کردن داده یا نصب دوباره = شناسهٔ تازه = باید دوباره وارد شود و همگام‌سازی کند (سرور با `entitlement_devices` تعداد نصب‌ها را محدود می‌کند، §۱۱).

### ۶.۴ خروج از حساب

`logout()`: فایل `entitlement.bin` را پاک کن، `PremiumEntitlement` را غیرفعال کن. بسته‌ها و پیشرفت می‌مانند (P12) ولی پریمیوم‌ها قفل می‌شوند.

---

## ۷. تصمیم آفلاین و ساعت قابل‌اعتماد

### ۷.۱ ساعت قابل‌اعتماد

ورودی‌ها هر بار ارزیابی:

| ورودی | از کجا |
|---|---|
| `wallMs` | `System.currentTimeMillis()` (کاربر می‌تواند عوضش کند) |
| `elapsedMs` | `SystemClock.elapsedRealtime()` (یکنواخت از روشن شدن، شامل خواب) |
| `bootCount` | `Settings.Global.getInt(contentResolver, Settings.Global.BOOT_COUNT, -1)` (API 24+؛ `-1` = نامعلوم) |

```
floor = max(stored.highWaterMs, payload.serverTimeMs)
sameBoot = bootCount ≥ 0 && bootCount == anchor.bootCount && elapsedMs ≥ anchor.elapsedMs
if sameBoot: floor = max(floor, anchor.serverTimeMs + (elapsedMs − anchor.elapsedMs))
trustedNow = max(wallMs, floor)
clockMovedBack = wallMs + 300000 < floor          // ۵ دقیقه تحمل
```

نتیجه:

- ساعت را عقب بکشی، در همان روشن‌شدن `elapsedRealtime` زمان واقعی را نگه می‌دارد.
- ساعت را عقب بکشی و گوشی را خاموش‌وروشن کنی، `highWaterMs` (که در هر ارزیابی ذخیره شده) نمی‌گذارد زمان از آخرین لحظهٔ دیده‌شده عقب‌تر برود.
- ساعت را جلو ببری، فقط زودتر قفل می‌شوی. اولین همگام‌سازی `highWaterMs` را به ساعت سرور برمی‌گرداند (§۷.۴).

### ۷.۲ ترتیب ارزیابی (`evaluateEntitlement`)

ترتیب مهم است؛ تست‌وکتورها دلیل (`reason`) را هم می‌سنجند.

1. پاکتی ذخیره نشده → `no-entitlement`.
2. باز کردن پاکت:
   1. `keyId` رشتهٔ ۱..۶۴ نیست → `malformed`.
   2. `payload` یا `signature` base64url درست نیست (فقط `A-Z a-z 0-9 - _`، طول mod 4 ≠ 1)، یا امضا ۶۴ بایت نیست، یا payload خالی یا بیش از ۱۶۳۸۴ بایت است → `malformed`.
   3. `keyId` در جدول نیست → `unknown-key`.
   4. امضا درست نیست → `bad-signature`.
   5. UTF-8 یا JSON خراب، یا فیلدی خارج از §۵.۳ → `malformed`.
3. `deviceId` ≠ شناسهٔ این نصب → `other-device`.
4. `seq` < `stored.highestSeq` → `older`.
5. `status` ≠ `active` → `not-active`.
6. `trustedNow` < `activeFromMs` → `not-started`.
7. `trustedNow` ≥ `expiresAtMs` → `expired`.
8. `maxOfflineMs` ≠ null و `trustedNow − anchor.serverTimeMs` > `maxOfflineMs` → `offline-too-long`.
9. وگرنه → `active`، `remainingMs = expiresAtMs − trustedNow`.

در همهٔ حالت‌ها (جز ۱) `nextHighWaterMs = max(stored.highWaterMs, trustedNow)` است و باید ذخیره شود.

### ۷.۳ پیاده‌سازی Kotlin

`domain/Entitlement.kt` (کنار `ContentAccess.kt`). معادل خط به خط `src/shared/entitlement.ts`:

```kotlin
data class EntPeriod(val id: String, val startsAtMs: Long, val endsAtMs: Long, val days: Long)
data class EntPayload(
    val userId: String, val deviceId: String, val seq: Long, val status: String, val plan: String,
    val subscriptionCount: Long, val totalDays: Long, val activeFromMs: Long, val expiresAtMs: Long,
    val serverTimeMs: Long, val maxOfflineMs: Long?, val periods: List<EntPeriod>,
)
data class EntEnvelope(val keyId: String, val payload: String, val signature: String)
data class DeviceClock(val wallMs: Long, val elapsedMs: Long, val bootCount: Int)
data class ClockAnchor(val serverTimeMs: Long, val elapsedMs: Long, val bootCount: Int)
data class StoredEntitlement(val envelope: EntEnvelope, val anchor: ClockAnchor, val highWaterMs: Long, val highestSeq: Long)
data class EntEvaluation(
    val active: Boolean, val reason: String, val trustedNowMs: Long, val remainingMs: Long,
    val expiresAtMs: Long, val clockMovedBack: Boolean, val nextHighWaterMs: Long, val payload: EntPayload?,
)
sealed interface AcceptResult {
    data class Ok(val stored: StoredEntitlement) : AcceptResult
    data class Refused(val reason: String) : AcceptResult
}

object Entitlement {
    const val DOMAIN = "reedance-entitlement-v1\n"
    const val CLOCK_TOLERANCE_MS = 5 * 60 * 1000L
    private const val MAX_TIME_MS = 8_640_000_000_000_000L
    private val B64URL = Regex("^[A-Za-z0-9_-]*$")

    fun b64(text: String): ByteArray? {
        if (!B64URL.matches(text) || text.length % 4 == 1) return null
        return runCatching { android.util.Base64.decode(text, android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP) }.getOrNull()
    }

    fun signedMessage(payload: ByteArray): ByteArray = DOMAIN.toByteArray(Charsets.UTF_8) + payload

    private fun JsonObject.int(name: String, min: Long, max: Long = MAX_TIME_MS): Long? {
        val e = get(name) ?: return null
        if (!e.isJsonPrimitive || !e.asJsonPrimitive.isNumber) return null
        val d = runCatching { e.asBigDecimal.stripTrailingZeros() }.getOrNull() ?: return null
        if (d.scale() > 0) return null
        val v = runCatching { d.longValueExact() }.getOrNull() ?: return null
        return if (v in min..max) v else null
    }
    private fun JsonObject.text(name: String, max: Int): String? {
        val e = get(name) ?: return null
        if (!e.isJsonPrimitive || !e.asJsonPrimitive.isString) return null
        return e.asString.takeIf { it.length in 1..max }
    }

    fun parsePayload(o: JsonObject): EntPayload? {
        if (o.int("v", 1, 1) == null) return null
        val userId = o.text("userId", 128) ?: return null
        val deviceId = o.text("deviceId", 128) ?: return null
        val plan = o.text("plan", 64) ?: return null
        val seq = o.int("seq", 1, Long.MAX_VALUE) ?: return null
        val statusEl = o.get("status")
        val status = if (statusEl != null && statusEl.isJsonPrimitive && statusEl.asJsonPrimitive.isString) statusEl.asString else return null
        if (status !in setOf("active", "expired", "none", "revoked")) return null
        val count = o.int("subscriptionCount", 0, Long.MAX_VALUE) ?: return null
        val totalDays = o.int("totalDays", 0, Long.MAX_VALUE) ?: return null
        val from = o.int("activeFromMs", 0) ?: return null
        val expires = o.int("expiresAtMs", 0) ?: return null
        val server = o.int("serverTimeMs", 0) ?: return null
        val maxOfflineEl = o.get("maxOfflineMs") ?: return null          // the key must exist: null or a number
        val maxOffline = if (maxOfflineEl.isJsonNull) null else (o.int("maxOfflineMs", 1, Long.MAX_VALUE) ?: return null)
        val periodsEl = o.get("periods")
        if (periodsEl == null || !periodsEl.isJsonArray || periodsEl.asJsonArray.size() > 50) return null
        val periods = periodsEl.asJsonArray.map { p ->
            if (!p.isJsonObject) return null
            val po = p.asJsonObject
            val id = po.text("id", 128) ?: return null
            val s = po.int("startsAtMs", 0) ?: return null
            val e = po.int("endsAtMs", 0) ?: return null
            val days = po.int("days", 1, Long.MAX_VALUE) ?: return null
            if (e <= s) return null
            EntPeriod(id, s, e, days)
        }
        if (status == "active" && expires <= from) return null
        return EntPayload(userId, deviceId, seq, status, plan, count, totalDays, from, expires, server, maxOffline, periods)
    }

    /** Returns the payload, or one of "malformed" / "unknown-key" / "bad-signature". */
    fun open(env: EntEnvelope, verify: (String, ByteArray, ByteArray) -> Boolean?): Pair<EntPayload?, String?> {
        if (env.keyId.length !in 1..64) return null to "malformed"
        val payload = b64(env.payload); val sig = b64(env.signature)
        if (payload == null || sig == null || sig.size != 64 || payload.isEmpty() || payload.size > 16384) return null to "malformed"
        when (verify(env.keyId, signedMessage(payload), sig)) {
            null -> return null to "unknown-key"
            false -> return null to "bad-signature"
            true -> Unit
        }
        val text = runCatching {
            Charsets.UTF_8.newDecoder()
                .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
                .decode(java.nio.ByteBuffer.wrap(payload)).toString()
        }.getOrNull() ?: return null to "malformed"
        val obj = runCatching { JsonParser.parseString(text) }.getOrNull()?.takeIf { it.isJsonObject }?.asJsonObject ?: return null to "malformed"
        return (parsePayload(obj) ?: return null to "malformed") to null
    }

    fun trustedNow(stored: StoredEntitlement, serverTimeMs: Long, clock: DeviceClock): Pair<Long, Boolean> {
        var floor = maxOf(stored.highWaterMs, serverTimeMs)
        val sameBoot = clock.bootCount >= 0 && clock.bootCount == stored.anchor.bootCount && clock.elapsedMs >= stored.anchor.elapsedMs
        if (sameBoot) floor = maxOf(floor, stored.anchor.serverTimeMs + (clock.elapsedMs - stored.anchor.elapsedMs))
        return maxOf(clock.wallMs, floor) to (clock.wallMs + CLOCK_TOLERANCE_MS < floor)
    }

    fun evaluate(stored: StoredEntitlement?, deviceId: String, clock: DeviceClock, verify: (String, ByteArray, ByteArray) -> Boolean?): EntEvaluation {
        fun off(reason: String, p: EntPayload?, now: Long, back: Boolean, hw: Long) =
            EntEvaluation(false, reason, now, 0, p?.expiresAtMs ?: 0, back, hw, p)
        if (stored == null) return off("no-entitlement", null, clock.wallMs, false, clock.wallMs)
        val (payload, failure) = open(stored.envelope, verify)
        if (payload == null) {
            val (now, back) = trustedNow(stored, 0, clock)
            return off(failure!!, null, now, back, maxOf(stored.highWaterMs, now))
        }
        val (now, back) = trustedNow(stored, payload.serverTimeMs, clock)
        val hw = maxOf(stored.highWaterMs, now)
        if (payload.deviceId != deviceId) return off("other-device", payload, now, back, hw)
        if (payload.seq < stored.highestSeq) return off("older", payload, now, back, hw)
        if (payload.status != "active") return off("not-active", payload, now, back, hw)
        if (now < payload.activeFromMs) return off("not-started", payload, now, back, hw)
        if (now >= payload.expiresAtMs) return off("expired", payload, now, back, hw)
        if (payload.maxOfflineMs != null && now - stored.anchor.serverTimeMs > payload.maxOfflineMs) return off("offline-too-long", payload, now, back, hw)
        return EntEvaluation(true, "active", now, payload.expiresAtMs - now, payload.expiresAtMs, back, hw, payload)
    }

    fun accept(env: EntEnvelope, previous: StoredEntitlement?, deviceId: String, clock: DeviceClock, verify: (String, ByteArray, ByteArray) -> Boolean?): AcceptResult {
        val (payload, failure) = open(env, verify)
        if (payload == null) return AcceptResult.Refused(failure!!)
        if (payload.deviceId != deviceId) return AcceptResult.Refused("other-device")
        if (previous != null && payload.seq < previous.highestSeq) return AcceptResult.Refused("older")
        return AcceptResult.Ok(StoredEntitlement(env, ClockAnchor(payload.serverTimeMs, clock.elapsedMs, clock.bootCount), payload.serverTimeMs, payload.seq))
    }
}

/** Content gate (src/shared/entitlement.ts isContentOpen). */
fun isContentOpen(tier: AccessTier, active: Boolean) = tier == AccessTier.FREE || active
```

نکته‌ها:

- `android.util.Base64` در تست JVM نیست. در تست‌های واحد `java.util.Base64.getUrlDecoder()` را با یک wrapper تزریق کن، یا تست را Robolectric کن. رفتار رد کردن باید یکی بماند (پیش‌بررسی regex بالا همین را تضمین می‌کند).
- `maxOfflineMs` باید **وجود داشته باشد** (`null` یا عدد). اگر کلید نبود → `malformed`، مثل مرجع TypeScript که `undefined` را نمی‌پذیرد.

### ۷.۴ `PremiumEntitlement` تازه

`PremiumEntitlement.active` همان نام فعلی می‌ماند (همهٔ صفحه‌ها همین را می‌خوانند)، ولی منبعش این است:

```kotlin
class PremiumEntitlement(
    private val context: Context,
    private val store: EntitlementFileStore,          // §6.2 (KeystoreBox + entitlement.bin)
    private val deviceId: String,                     // §6.3
    private val verify: (String, ByteArray, ByteArray) -> Boolean?,
    private val scope: CoroutineScope,
) {
    private val _state = MutableStateFlow<EntEvaluation?>(null)
    val state: StateFlow<EntEvaluation?> = _state
    val active: StateFlow<Boolean> = _state.map { it?.active == true }.stateIn(scope, SharingStarted.Eagerly, false)
    private var lastSavedHighWater = 0L

    fun clock() = DeviceClock(
        System.currentTimeMillis(), SystemClock.elapsedRealtime(),
        Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1),
    )

    @Synchronized fun refreshLocal() {
        val stored = store.read()
        val result = Entitlement.evaluate(stored, deviceId, clock(), verify)
        if (stored != null && result.nextHighWaterMs > stored.highWaterMs &&
            (result.nextHighWaterMs - lastSavedHighWater >= 60_000 || !result.active)) {
            store.write(stored.copy(highWaterMs = result.nextHighWaterMs))
            lastSavedHighWater = result.nextHighWaterMs
        }
        _state.value = result
    }

    /** A fresh envelope from purchase / refresh / login. Returns false when it was refused. */
    @Synchronized fun accept(env: EntEnvelope): Boolean {
        return when (val r = Entitlement.accept(env, store.read(), deviceId, clock(), verify)) {
            is AcceptResult.Ok -> { store.write(r.stored); lastSavedHighWater = r.stored.highWaterMs; refreshLocal(); true }
            is AcceptResult.Refused -> { Log.w("Entitlement", "refused: ${r.reason}"); false }
        }
    }

    /** Re-evaluate every 30 s and exactly at expiry while the process lives. */
    fun start() = scope.launch {
        while (isActive) {
            refreshLocal()
            val left = _state.value?.takeIf { it.active }?.remainingMs ?: Long.MAX_VALUE
            delay(minOf(30_000L, left + 50))
        }
    }
}
```

دیگر جاهایی که `refreshLocal()` صدا زده می‌شود:

- `ProcessLifecycleOwner` → `ON_START` (برگشت به اپ) و `ON_STOP` (پیش از رفتن به پس‌زمینه، تا `highWaterMs` ذخیره شود).
- یک `BroadcastReceiver` پویا برای `Intent.ACTION_TIME_CHANGED` و `Intent.ACTION_DATE_CHANGED` (منطقهٔ زمانی مهم نیست؛ همه‌چیز UTC است).
- بعد از هر `accept`.

اولین مقدار `_state` تا `refreshLocal()` نخورده `null` است و `active = false`: صفحه‌ها تا آن موقع برای محتوای پریمیوم «در حال بررسی…» نشان می‌دهند، نه محتوا. `refreshLocal()` را در `Application.onCreate` همگام (sync) صدا بزن؛ چند میلی‌ثانیه است.

---

## ۸. همگام‌سازی با سرور

### ۸.۱ کی

| رویداد | کار |
|---|---|
| شروع اپ با شبکه | `refresh()` |
| برگشت به اپ (`ON_START`) اگر آخرین همگام‌سازی موفق بیش از ۶ ساعت پیش بوده | `refresh()` |
| شبکه دوباره وصل شد (`ConnectivityManager.NetworkCallback.onAvailable`) و آخرین همگام‌سازی بیش از ۶ ساعت پیش بوده | `refresh()` |
| کمتر از ۲۴ ساعت به `expiresAtMs` مانده | هر بار برگشت به اپ با شبکه `refresh()` (شاید روی دستگاه دیگری تمدید کرده باشد) |
| `clockMovedBack == true` | با شبکه، فوراً `refresh()` |
| ورود به حساب | `refresh()` |
| خرید / تمدید | پاسخ خود خرید پاکت دارد (§۸.۳) |

`refresh()` هیچ‌وقت محتوا را قفل نمی‌کند مگر پاسخ معتبری بگیرد که بگوید غیرفعال است. خطای شبکه، 5xx، timeout یا پاسخ خراب = هیچ تغییری؛ پاکت فعلی می‌ماند.

### ۸.۲ endpoint اشتراک

```
POST https://<همان میزبان کاتالوگ>/api/entitlement/v1
Authorization: Bearer <توکن نشست کاربر>
Content-Type: application/json

{ "deviceId": "d-7f3a9c2e1b", "knownSeq": 5, "appVersion": "0.1.12" }
```

| پاسخ | اپ |
|---|---|
| `200 { "envelope": { "keyId", "payload", "signature" } }` | `PremiumEntitlement.accept(envelope)`؛ اگر رد شد (`older`، `bad-signature`، …) پاکت فعلی می‌ماند و خطا لاگ می‌شود |
| `401` | نشست نامعتبر: «دوباره وارد شو». **پاکت فعلی پاک نمی‌شود** (کاربر ممکن است آفلاین اشتراک معتبر داشته باشد) |
| `403 { "error": "device-limit" }` | «اشتراک تو روی تعداد مجاز دستگاه فعال است. یکی را از صفحهٔ حساب حذف کن.» پاکت فعلی می‌ماند |
| `429`، `5xx`، خطای شبکه | هیچ؛ بعداً دوباره (backoff نمایی تا ۱ ساعت) |

- اتصال فقط HTTPS به همان میزبان‌های مجاز اپ. Certificate pinning اختیاری است.
- پاسخ فقط کوچک است (زیر ۲۰ کیلوبایت)؛ بیشتر از ۶۴ کیلوبایت را نخوان.

### ۸.۳ خرید و تمدید

1. اپ خرید را با درگاه/فروشگاه انجام می‌دهد و `purchaseToken` می‌گیرد.
2. `POST /api/subscription/v1/purchase` با `{ "deviceId", "provider", "productId", "purchaseToken", "orderId" }`.
3. سرور خرید را نزد فروشگاه تأیید می‌کند، دوره را **پشت سر دورهٔ فعلی** اضافه می‌کند (§۱۱.۲) و در **همان پاسخ** پاکت تازه را برمی‌گرداند: `200 { "envelope": … }`.
4. اپ `accept(envelope)` را صدا می‌زند و **فقط اگر true بود** پیام «اشتراک فعال شد» و تأیید خرید (acknowledge/consume) را انجام می‌دهد.
5. اگر پاسخ نرسید (قطع شبکه بعد از پرداخت): `purchaseToken` را محلی نگه دار و در هر `refresh()` بعدی پیش از آن، همین درخواست را دوباره بفرست. سرور با `purchase_token` یکتا آن را تکراری حساب نمی‌کند (idempotent).

---

## ۹. قفل کردن: همهٔ جاهای اپ

### ۹.۱ قاعدهٔ واحد

```kotlin
data class LessonAccess(val premium: Boolean, val subscribed: Boolean) {
    val locked: Boolean get() = premium && !subscribed
    /** 1.0.59 (P10): an installed premium pack without a subscription opens nothing. */
    fun limit(kind: String): Int = if (locked) 0 else Int.MAX_VALUE
}

fun accessFor(contentKey: String): LessonAccess =
    LessonAccess(premium = contentAccessStore.tierOf(contentKey) == AccessTier.PREMIUM,
                 subscribed = premiumEntitlement.active.value)
```

- منبع `premium` برای محتوای **نصب‌شده** فقط `ContentAccessStore` است، نه کاتالوگ (P5). برای کاشیِ محتوای **نصب‌نشده** در فهرست، همان `access` کاتالوگ (قاعدهٔ فعلی).
- در `AppModel`، هر flow که فهرست قابل‌نمایش می‌سازد باید `premiumEntitlement.active` و `contentAccessStore.changes` را در `combine` داشته باشد تا با تمام شدن اشتراک خودبه‌خود به‌روز شود.
- تست موجود `ContentAccessTest` (`LessonAccess(true, false).limit("reeview") == 1`) به `== 0` عوض می‌شود.

### ۹.۲ جدول جاها

| جا | وقتی قفل است |
|---|---|
| کاشی آهنگ / دیالوگ / فیلم در خانه، کتابخانه، یادگیری | نشان قفل؛ زدن → `openPremium()`. عنوان و کاور دیده می‌شوند |
| صفحهٔ درس آهنگ (همهٔ تب‌ها: متن، واژه، گرامر، اصطلاح، سؤال، داستان، کلاس، ویس‌ها) | صفحه باز نمی‌شود؛ برگهٔ قفل (§۱۰.۲) به‌جای محتوا. هیچ تبی رندر نمی‌شود |
| پخش صدا: `SongCardAudio`، داستان، کلاس (`class-teacher`/`class-model`)، ویس‌ها، جملهٔ ReeView، ری‌تاک، و پخش‌کنندهٔ پس‌زمینه / MediaSession | شروع نمی‌شود. اگر در حال پخش است، **همان لحظه** متوقف می‌شود و اعلان پخش برداشته می‌شود |
| ری‌تاک | صفحهٔ دیالوگ باز نمی‌شود (همان برگهٔ قفل) |
| ReeView | هیچ کارتی باز نیست (`limit("reeview") = 0`)؛ جای D5 |
| مرور لایتنر (`ReviewScreen`) | کارت‌هایی که `accessFor(card.songId).locked` است از `candidates` بیرون می‌روند. بالای صفحه یک خط: «۱۲ کارت از محتوای پریمیوم قفل است — تمدید اشتراک». جعبه و موعد کارت‌ها **عوض نمی‌شود** |
| `ReviewWidget` | کارت قفل نشان داده نمی‌شود و در شمارش «امروز» نیست |
| اعلان یادآوری مرور | شمارش بدون کارت‌های قفل؛ اگر فقط قفل‌ها مانده‌اند، اعلانی نفرست |
| نشان‌ها (`bookmarks`، `LibraryContentLoader`، `LibraryBookmarkCard`) | ردیف می‌ماند ولی فقط «واژه/نکته از ⟨عنوان⟩ — پریمیوم 🔒» نشان داده می‌شود؛ متن واژه، معنی و صدا نه. زدن → `openPremium()`. حذف نشان مجاز است |
| `toggleBookmark` / `record` / `recordReeView` | روی محتوای قفل صدا زده نمی‌شوند (دکمه‌ای دیده نمی‌شود) |
| باشگاه (`gymRound`) | فقط از بسته‌هایی که `locked` نیستند سؤال می‌سازد |
| جست‌وجو | نتیجه از محتوای قفل نشان داده نمی‌شود، یا فقط با عنوان و قفل |
| کارت اشتراک‌گذاری متن (lyric share) | غیرفعال |
| دانلود / به‌روزرسانی بستهٔ پریمیوم | فقط با اشتراک فعال (§۴.۵) |
| حذف بسته | همیشه مجاز |
| آمار و پیشرفت | عددها می‌مانند؛ هیچ چیز پاک نمی‌شود |

### ۹.۳ تمام شدن اشتراک وسط کار

`active` از `true` به `false` می‌رود (تیک ۳۰ ثانیه‌ای یا لحظهٔ دقیق انقضا):

1. پخش‌کننده‌ها متوقف می‌شوند.
2. پیشرفتِ همان لحظه (جای اسکرول، کارت دیده‌شده، جواب سؤال) طبق روال فعلی ذخیره می‌شود.
3. صفحهٔ باز به برگهٔ قفل عوض می‌شود. با «بازگشت» به فهرست برمی‌گردد.
4. یک بار snackbar: «اشتراکت تمام شد. محتوای پریمیوم تا تمدید قفل است. پیشرفتت محفوظ است.»

با تمدید (`active` به `true`): همه‌چیز بدون نصب دوباره باز می‌شود. کارت‌های لایتنر که موعدشان در دورهٔ قفل گذشته، همان «موعد رسیده» هستند.

---

## ۱۰. صفحهٔ اشتراک و پیام‌ها

### ۱۰.۱ صفحهٔ اشتراک (از `PremiumEntitlement.state`)

| ردیف | از کجا |
|---|---|
| وضعیت | `active` → «فعال»؛ وگرنه بر اساس `reason`: `expired` «تمام شده»، `not-active` با `status = revoked` «لغو شده»، `none`/`no-entitlement` «اشتراک نداری»، `not-started` «از ⟨تاریخ activeFromMs⟩ فعال می‌شود»، `offline-too-long` «برای ادامه یک بار به اینترنت وصل شو»، `other-device`/`bad-signature`/`unknown-key`/`malformed`/`older` «اشتراک روی این گوشی تأیید نشد؛ به اینترنت وصل شو» |
| زمان باقی‌مانده | `remainingMs`: «۱۹ روز و ۳ ساعت»؛ زیر ۲۴ ساعت: «۵ ساعت و ۱۲ دقیقه» |
| پایان | `expiresAtMs` به تقویم شمسی و ساعت محلی |
| تعداد اشتراک | `subscriptionCount` («۳ بار خرید») |
| مجموع مدت | `totalDays` («۱۵۰ روز») |
| دوره‌ها | `periods` (جدیدترین بالا): «۹۰ روز · ۱۴۰۵/۰۹/۰۴ تا ۱۴۰۵/۱۲/۰۴» |
| آخرین تأیید با سرور | `anchor.serverTimeMs`: «۲ روز پیش»؛ اگر آفلاین‌ایم نشان «آفلاین» |
| هشدار ساعت | اگر `clockMovedBack`: «ساعت گوشی عقب‌تر از زمان واقعی است. زمان اشتراک از آخرین زمان معتبر حساب می‌شود. برای اصلاح، به اینترنت وصل شو.» |
| دکمه | «تمدید» / «خرید اشتراک» → `openPremium()` |

### ۱۰.۲ برگهٔ قفل

- عنوان: «این محتوا پریمیوم است» / “This is premium content”.
- متن وقتی قبلاً اشتراک داشته (`subscriptionCount > 0`): «اشتراکت در ⟨تاریخ⟩ تمام شد. با تمدید، همهٔ درس‌ها، واژه‌ها و کارت‌های مرور این محتوا با همان پیشرفت برمی‌گردند.»
- متن وقتی هرگز نداشته: «برای باز کردن این محتوا اشتراک بگیر.»
- دکمه‌ها: «تمدید اشتراک» (`openPremium()`) و «بازگشت».

### ۱۰.۳ یادآوری پیش از انقضا

- ۳ روز و ۱ روز پیش از `expiresAtMs`: یک بنر داخل اپ در خانه («اشتراکت ۳ روز دیگر تمام می‌شود»). اعلان سیستمی اختیاری است (WorkManager با زمان دیواری؛ برای یادآوری کافی است).
- این‌ها فقط یادآوری‌اند؛ قفل فقط از `evaluate` می‌آید.

---

## ۱۱. سرور: جدول‌ها، محاسبه، امضا، endpointها

نمونه برای Postgres (مثلاً Supabase). نام جدول‌ها پیشنهادی است؛ قرارداد اپ فقط پاکت §۵ است.

### ۱۱.۱ جدول‌ها

```sql
create table subscription_periods (
  id              text primary key,                    -- order id
  user_id         uuid not null references auth.users(id) on delete cascade,
  provider        text not null,                       -- bazaar | myket | zarinpal | manual ...
  product_id      text not null,
  purchase_token  text not null unique,                -- the same token twice = the same period (idempotent)
  days            integer not null check (days between 1 and 3660),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null check (ends_at > starts_at),
  status          text not null default 'active' check (status in ('active', 'refunded', 'revoked')),
  created_at      timestamptz not null default now()
);
create index subscription_periods_user on subscription_periods (user_id, ends_at);

create table entitlement_state (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  seq        bigint not null default 0,                -- +1 for every envelope
  plan       text not null default 'none',
  updated_at timestamptz not null default now()
);

create table entitlement_devices (
  user_id    uuid not null references auth.users(id) on delete cascade,
  device_id  text not null check (char_length(device_id) between 8 and 128),
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  revoked    boolean not null default false,
  primary key (user_id, device_id)
);
```

با RLS: کاربر هیچ دسترسی مستقیم نوشتن به این جدول‌ها ندارد؛ فقط تابع‌های سرور (service role) می‌نویسند.

### ۱۱.۲ افزودن دوره (خرید / تمدید)

در یک تراکنش، با `select … for update` روی `entitlement_state` همان کاربر:

```sql
-- start = later of now() and the end of the user's active periods
select greatest(now(), coalesce(max(ends_at), now())) into v_start
  from subscription_periods where user_id = $1 and status = 'active';
insert into subscription_periods (id, user_id, provider, product_id, purchase_token, days, starts_at, ends_at)
  values ($order, $1, $provider, $product, $token, $days, v_start, v_start + make_interval(days => $days))
  on conflict (purchase_token) do nothing;
```

بازپرداخت: `status = 'refunded'` و **همهٔ دوره‌های بعدی همان کاربر** به اندازهٔ روزهای آن دوره عقب کشیده می‌شوند (تا شکاف نماند). بعد یک پاکت تازه با `seq + 1` (اپ در همگام‌سازی بعدی می‌گیرد).

### ۱۱.۳ ساختن payload

```
periods  = active periods of the user ordered by starts_at
chain    = the first maximal run of back-to-back periods (next.starts_at <= prev.ends_at) whose end > now()
status   = chain ? 'active' : (any refunded/revoked is the latest ? 'revoked' : (count > 0 ? 'expired' : 'none'))
activeFromMs = chain ? first(chain).starts_at : 0
expiresAtMs  = chain ? last(chain).ends_at   : 0
subscriptionCount = count(periods)          totalDays = sum(periods.days)
seq      = update entitlement_state set seq = seq + 1 … returning seq
serverTimeMs = now() in ms (taken right before signing)
maxOfflineMs = null                          (or a policy value, P7)
periods  = last 50 of periods, { id, startsAtMs, endsAtMs, days }
```

`deviceId`: همانی که اپ فرستاد، پس از `insert … on conflict do update set last_seen = now()` در `entitlement_devices`. اگر تعداد دستگاه‌های `revoked = false` از سقف (مثلاً ۳) بیشتر شد → `403 device-limit` و پاکتی ساخته نمی‌شود.

### ۱۱.۴ امضا

کلید را یک بار بساز (کلید خصوصی فقط در secret سرور):

```bash
openssl genpkey -algorithm ed25519 -out ent-1.pem
# seed (secret, 32 bytes) for the server:
openssl pkey -in ent-1.pem -outform DER | tail -c 32 | base64
# raw public key (base64url) for the app's key table:
openssl pkey -in ent-1.pem -pubout -outform DER | tail -c 32 | base64 | tr '+/' '-_' | tr -d '='
```

امضا (Node / Deno با `node:crypto`؛ همان `signEnvelope` در `src/main/entitlementVectors.ts`):

```ts
import crypto from "node:crypto";
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const key = crypto.createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from(process.env.ENT_SEED_B64!, "base64")]), format: "der", type: "pkcs8" });

export function signEnvelope(payload: object, keyId = "ent-1") {
  const bytes = Buffer.from(JSON.stringify(payload), "utf8");
  const message = Buffer.concat([Buffer.from("reedance-entitlement-v1\n", "utf8"), bytes]);
  const signature = crypto.sign(null, message, key);
  return { keyId, payload: bytes.toString("base64url"), signature: signature.toString("base64url") };
}
```

پیش از استقرار: پاکتی بساز و با `src/shared/entitlement.ts` (یا تست اندروید) بسنج.

### ۱۱.۵ endpointها

| endpoint | ورودی | خروجی |
|---|---|---|
| `POST /api/entitlement/v1` | Bearer + `{ deviceId, knownSeq, appVersion }` | `200 { envelope }` · `401` · `403 { error: "device-limit" }` |
| `POST /api/subscription/v1/purchase` | Bearer + `{ deviceId, provider, productId, purchaseToken, orderId }` | `200 { envelope }` (همان پاکت تازه) · `402 { error: "purchase-invalid" }` · `409 { error: "purchase-other-user" }` |
| `GET /api/entitlement/v1/devices` / `DELETE …/devices/{deviceId}` | Bearer | فهرست و حذف نصب‌ها (صفحهٔ حساب) |

- هیچ endpointی تاریخ پایان را از اپ نمی‌پذیرد.
- `serverTimeMs` از ساعت NTP-شدهٔ سرور.

---

## ۱۲. حالت‌های مرزی

| حالت | رفتار |
|---|---|
| آفلاین، پیش از `expiresAtMs` | فعال؛ زمان باقی‌مانده از `trustedNow` |
| آفلاین، بعد از `expiresAtMs` | قفل، بدون شبکه (وکتور `expired-offline`) |
| دقیقاً `trustedNow == expiresAtMs` | قفل (`expiry-instant-is-expired`)؛ ۱ میلی‌ثانیه پیش‌تر فعال (`one-ms-before-expiry`) |
| ساعت عقب کشیده شد، همان روشن‌شدن | قفل سر موعد واقعی (`clock-back-same-boot`)؛ هشدار ساعت |
| ساعت عقب، بعد خاموش‌وروشن | `highWaterMs` نگه می‌دارد (`clock-back-after-reboot`) |
| ساعت عقب ولی هنوز در مدت | فعال، باقی‌مانده از زمان قابل‌اعتماد (`clock-back-still-active`) |
| ساعت چند دقیقه عقب (تنظیم خودکار نیست) | زیر ۵ دقیقه هشدار نمی‌دهد (`clock-back-within-tolerance`) |
| ساعت جلو رفت (اشتباه کاربر) | زودتر قفل می‌شود؛ اولین همگام‌سازی درستش می‌کند (`sync-repairs-forward-clock`) |
| `BOOT_COUNT` نامعلوم (`-1`) | فقط `highWaterMs` و ساعت دیواری؛ هنوز عقب نمی‌رود |
| گوشی روشن نماند و `highWaterMs` آخرین بار یک دقیقه پیش ذخیره شد | حداکثر یک دقیقه از دست می‌رود (ذخیره هر دقیقه و در `ON_STOP`) |
| پاکت کپی‌شده از گوشی دیگر | `other-device` |
| فایل پاکت دست‌کاری شد (تاریخ عوض شد) | `bad-signature` |
| کلید ناشناخته (پاکت سرور آزمایشی روی release) | `unknown-key` |
| بازگرداندن بکاپ قدیمی | `entitlement.bin` در `noBackupFilesDir` است و با کلید Keystore رمز شده؛ بکاپ یا برنمی‌گردد یا باز نمی‌شود → `no-entitlement` → با شبکه همگام‌سازی |
| کپی دستی فایل قدیمی روی همان نصب (روت) | `highestSeq` (داخل همان فایل) هم قدیمی است؛ ولی `highWaterMs` آن هم قدیمی است. روت را کامل نمی‌شود بست؛ هدف «کاربر عادی و دست‌کاری ساده» است. برای سخت‌تر کردن: `highestSeq` و `highWaterMs` را جدا در یک فایل دوم با کلید Keystore دیگر هم نگه دار و بیشینهٔ هر دو را به کار ببر |
| بازپرداخت / لغو روی سرور | پاکت تازه `status: revoked` یا `expiresAtMs` کوتاه‌تر با `seq` بزرگ‌تر؛ اپ در همگام‌سازی بعدی می‌گیرد. تا آن موقع (آفلاین) طبق پاکت قبلی (P7)؛ اگر این مهم شد، `maxOfflineMs` بگذار |
| تمدید روی دستگاه دیگر | این گوشی آفلاین سر موعد قبلی قفل می‌شود؛ با اولین اتصال باز می‌شود |
| پاسخ کند و قدیمی‌تر بعد از پاسخ تازه | `older`، رد |
| خرید موفق ولی پاسخ نرسید | §۸.۳ گام ۵ |
| خروج از حساب | پاکت پاک؛ پریمیوم‌ها قفل؛ بسته‌ها و پیشرفت می‌مانند |
| حساب دیگر روی همان گوشی | `refresh()` پاکت کاربر جدید را می‌گیرد؛ `highestSeq` برای کاربر دیگر معنی ندارد: هنگام ورود حساب تازه فایل را پاک کن، بعد `accept` |
| بستهٔ پریمیوم نصب، کاربر هرگز اشتراک نداشته (مثلاً نصب از فایل) | قفل؛ دانلود بستهٔ پریمیوم بدون اشتراک ممکن نیست، ولی قفل به نصب بستگی ندارد |
| بستهٔ بدون `access` (دست‌ساز یا خراب) | نصب رد می‌شود (`missing-access`، جدول §۴.۲) |
| نسخهٔ تازهٔ بسته نوعش را عوض کرد | رکورد `ContentAccessStore` با نوع تازه |
| کاتالوگ بعد از نصب `free` شد ولی بسته پریمیوم است | بستهٔ نصب‌شده پریمیوم می‌ماند (P5) تا نسخهٔ تازه |
| یک واژه هم در آهنگ رایگان هم پریمیوم | دو `ReviewCard` جدا (`songId` متفاوت، رفتار فعلی): کارت آهنگ رایگان باز، کارت پریمیوم قفل. اگر روزی لایتنر بین محتواها یکی شد، `isDerivedItemOpen` (باز اگر یکی از منبع‌ها باز باشد) |
| محتوای پایهٔ داخل اپ (`isEssentialSongId`) | همیشه رایگان |
| اشتراک وسط پخش تمام شد | §۹.۳ |
| اشتراک وسط دانلود تمام شد | `check(allowed())` در callback خطا می‌دهد؛ نصب نمی‌شود |
| زمان سرور و گوشی اختلاف زیاد دارند | مهم نیست؛ پایه `serverTimeMs` و `elapsedRealtime` است |
| `periods` خالی ولی `active` | مجاز (سرور ممکن است فقط زنجیرهٔ فعلی را بدهد)؛ صفحه فقط ردیف‌های دیگر را نشان می‌دهد |

---

## ۱۳. تست‌ها و فیکسچرها

### ۱۳.۱ تست‌وکتورها (الزامی)

`contracts/fixtures/entitlement/vectors.json` را در `src/test/resources/entitlement_vectors.json` کپی کن و `EntitlementVectorsTest`:

- `keys`: جدول `keyId → base64url` (فقط `ent-test-1`).
- برای هر `evaluate[i]`: `Entitlement.evaluate(stored, deviceId, clock, verify)` و برابری `active`، `reason`، `trustedNowMs`، `remainingMs`، `clockMovedBack`، `nextHighWaterMs` با `expect`.
- برای هر `accept[i]`: `Entitlement.accept(...)`؛ برای `ok: true` برابری کامل `stored`، برای `ok: false` برابری `reason`.
- برای هر `locks[i]`: قاعدهٔ قفل.

نام حالت‌ها: `active-same-boot`، `active-offline-after-reboot`، `expired-offline`، `expiry-instant-is-expired`، `one-ms-before-expiry`، `clock-back-same-boot`، `clock-back-after-reboot`، `clock-back-still-active`، `clock-back-within-tolerance`، `other-device`، `bad-signature`، `unknown-key`، `malformed-base64`، `older-seq`، `revoked`، `never-subscribed`، `not-started`، `max-offline`، `no-entitlement`؛ و `renewal-online`، `sync-repairs-forward-clock`، `first-sync`، `reject-older`، `reject-other-device`، `reject-bad-signature`.

### ۱۳.۲ بسته‌های واقعی (الزامی)

`contracts/fixtures/access-packs/` را در `src/test/resources/access-packs/` کپی کن و `PackAccessInstallTest`:

- `packs.songPremium`، `songFree`، `talkPremium`: نصب موفق و `ContentAccessStore` با `access` ثبت‌شده در `index.json`.
- `packs.missing`، `unknownTier`، `extraKey`: نصب رد (`problems` در `index.json` متن دقیق دلیل را دارد؛ برای `missing` هم خطای schema و هم `ACCESS_MISSING`).
- `cases[]`: رکورد کاتالوگ با `catalogAccess` + همان بسته → `expect` (`install`/`refuse`) و `enforcedTier`.

### ۱۳.۳ تست‌های واحد دیگر

| تست | چه |
|---|---|
| `ContentAccessTest` | `limit` برای `(true, false)` = 0، برای `(true, true)` و `(false, *)` = `Int.MAX_VALUE` |
| `PackAccessReaderTest` | دو مقدار درست؛ و رد برای نبود `access` (پیام `ACCESS_MISSING`)، `null`، رشته، کلید اضافه، `tier` عددی |
| `ContentAccessStoreTest` | نوشتن اتمیک، `repair` پس از قطع وسط نصب، کلید essential |
| `KeystoreBoxTest` (instrumented) | seal/open، فایل دست‌کاری‌شده → null |
| `PremiumEntitlementTest` | با ساعت ساختگی: `highWaterMs` هر دقیقه ذخیره می‌شود؛ گذر از انقضا `active` را false می‌کند؛ `accept` رد شده چیزی را عوض نمی‌کند |
| `ReviewLockTest` | کارت‌های `songId` پریمیوم بدون اشتراک در `candidates` نیستند و جعبه/موعدشان عوض نمی‌شود |

### ۱۳.۴ آزمون دستی روی گوشی

1. با اشتراک فعال آهنگ پریمیوم را دانلود کن؛ واژه‌ای نشان بزن و به لایتنر بفرست.
2. حالت هواپیما. ساعت را ۴۰ روز جلو ببر → همه‌چیزِ آن آهنگ قفل، کارتش در مرور نیست، ویجت نمی‌شمارد.
3. ساعت را برگردان (همچنان آفلاین) → **قفل می‌ماند** (`highWaterMs`). هشدار ساعت دیده می‌شود.
4. اینترنت را وصل کن → همگام‌سازی → باز می‌شود (چون واقعاً هنوز در مدت است).
5. روی سرور دوره را کوتاه کن تا تمام شود → همگام‌سازی → قفل؛ پیشرفت دست‌نخورده.
6. تمدید → باز؛ کارت لایتنر با همان جعبه.
7. در حال پخش آهنگ پریمیوم، با سرور آزمایشی `expiresAtMs` یک دقیقهٔ بعد بگذار → پخش سر دقیقه قطع، برگهٔ قفل.
8. آهنگ رایگان در همهٔ این مراحل باز است.

---

## ۱۴. ترتیب انتشار

هیچ اپ، بسته یا اشتراکی هنوز منتشر نشده است؛ پس «گذار» و «بستهٔ قدیمی» وجود ندارد:

1. **اپ اندروید** همهٔ این سند را پیاده می‌کند (قطعهٔ schema با `required`، `ContentAccessStore`، `PremiumEntitlement` تازه، قفل‌ها) و با فیکسچرهای §۱۳ سبز است.
2. **سرور**: جدول‌ها، کلید `ent-1`، دو endpoint. کلید عمومی `ent-1` در جدول اپ.
3. **پنل:** فیلد `access` هر رکورد کاتالوگ (آهنگ، ری‌تاک، ReeView) هنگام آپلود از خود بسته پر می‌شود (`premium` → `paid`) و قابل تغییر دستی نیست؛ بستهٔ بی‌`access` پذیرفته نمی‌شود.
4. **استودیو** (از 1.0.62، بدون هیچ کلید تنظیمات):
   - پیش از هر خروجی، انتخاب «رایگان» یا «پریمیوم» لازم است (دکمهٔ خروجی تا انتخاب نشود غیرفعال است).
   - `lesson.json` / `dialogue.json` / `reeview.json` همیشه بلوک `access` دارند و استودیو پیش از ثبت نسخه، بسته را باز می‌کند و برابری آن را می‌سنجد.
   - در تاریخچهٔ نسخه‌ها، ستون «دسترسی» نوع هر نسخه را نشان می‌دهد.
5. اپ، سرور، پنل و اولین بسته‌ها با هم منتشر می‌شوند.

---

## ۱۵. چک‌لیست نهایی

**بسته و نصب**

- [ ] `contentAccess`، `properties.access` و `"access"` در `required` ریشهٔ `assets/lesson.schema.json`؛ `assets/reeview.schema.json` از روی `contracts/reeview.android.schema.json`؛ `access` اجباری در `validateReeTalk`.
- [ ] `PackAccessReader.read` در سه نصب‌کننده، پیش از جابه‌جایی پوشه؛ خطا (از جمله نبودن `access`) = رد نصب.
- [ ] `catalogAccessProblem` (P4: رکورد بی‌`access` یا ناهمسان = رد)؛ نوع ثبت‌شده = `tier` بسته؛ ۱۱ حالت `access-packs/index.json` سبز.
- [ ] `ContentAccessStore` با کلیدهای §۴.۳، نوشتن اتمیک، `repair`، `remove` هنگام حذف بسته.
- [ ] `.state` با `access`.
- [ ] دانلود/به‌روزرسانی پریمیوم فقط با اشتراک فعال.

**اشتراک**

- [ ] جدول کلیدهای Ed25519 (release بدون `ent-test-1`).
- [ ] `Entitlement.kt` خط به خط با `src/shared/entitlement.ts`؛ ۱۹ + ۶ + ۶ وکتور سبز.
- [ ] `entitlement.bin` در `noBackupFilesDir`، رمز با Keystore، نوشتن اتمیک.
- [ ] `deviceId` در `noBackupFilesDir/install_id`.
- [ ] `PremiumEntitlement`: `refreshLocal` در `onCreate`، `ON_START`، `ON_STOP`، تغییر ساعت، تیک ۳۰ ثانیه و لحظهٔ انقضا؛ ذخیرهٔ `highWaterMs` هر دقیقه.
- [ ] `refresh()` با قاعده‌های §۸.۱؛ خطای شبکه چیزی را قفل نمی‌کند؛ ۴۰۱ پاکت را پاک نمی‌کند.
- [ ] خرید: پاکت پاسخ خرید پیش از «موفق» ذخیره می‌شود؛ تلاش دوباره با `purchaseToken`.
- [ ] خروج و ورود حساب دیگر فایل را پاک می‌کند.

**قفل**

- [ ] `LessonAccess.limit = 0` برای قفل؛ `ContentAccessTest` به‌روز.
- [ ] همهٔ ردیف‌های جدول §۹.۲ (صفحه‌ها، صدا و MediaSession، لایتنر، ویجت، اعلان، نشان‌ها، باشگاه، جست‌وجو، اشتراک‌گذاری).
- [ ] تمام شدن وسط کار (§۹.۳).
- [ ] هیچ داده‌ای پاک نمی‌شود؛ با تمدید همه برمی‌گردد.

**صفحه‌ها و سرور**

- [ ] صفحهٔ اشتراک با تعداد، مجموع روزها، دوره‌ها، باقی‌مانده، آخرین تأیید، هشدار ساعت.
- [ ] برگهٔ قفل و بنر ۳ و ۱ روز.
- [ ] جدول‌ها، افزودن دوره پشت سر دورهٔ فعلی، بازپرداخت با جابه‌جایی دوره‌های بعدی، `seq` افزایشی، سقف دستگاه، امضای Ed25519، دو endpoint.

---

## ۱۶. پرامپت آماده برای ایجنت اندروید

```
تو روی اپ اندروید Reedance کار می‌کنی. سند مرجع: docs/interop/PREMIUM_ACCESS_ANDROID_FA.md در ریپوی
khodehydro/reedance-desktop (Studio 1.0.62). همه‌اش را دقیق بخوان و بدون حدس پیاده کن.
هیچ اپ یا بسته‌ای هنوز منتشر نشده: access در هر بسته و هر رکورد کاتالوگ اجباری است و هیچ کد سازگاری
با «بستهٔ قدیمی» (پیش‌فرض رایگان، خواندن نوع از کاتالوگ) ننویس.

۱. بلوک access بسته‌ها: قطعهٔ contracts/lesson-access.fragment.json را در assets/lesson.schema.json ادغام کن،
   assets/reeview.schema.json را با contracts/reeview.android.schema.json عوض کن، PackAccessReader و
   قاعدهٔ کاتالوگ (§۳، §۴) را در نصب آهنگ، ReeTalkInstaller و ReeViewInstaller بگذار و نوع دسترسی را در
   ContentAccessStore (فایل JSON، بدون مهاجرت Room) ثبت کن.
۲. اشتراک آفلاین: Entitlement.kt را خط به خط از src/shared/entitlement.ts بساز (§۷.۳)، پاکت سرور را
   رمزشده با Keystore در noBackupFilesDir نگه دار (§۶)، PremiumEntitlement.active را از ارزیابی آفلاین
   بگیر (§۷.۴) و همگام‌سازی و خرید را طبق §۸ پیاده کن.
۳. قفل: LessonAccess برای بستهٔ پریمیوم بدون اشتراک همه‌چیز را ببندد (limit = 0، جای D5 و پیش‌نمایش‌ها).
   همهٔ ردیف‌های §۹.۲ را پیاده کن: صفحه‌ها، پخش صدا و MediaSession، لایتنر، ویجت، اعلان، نشان‌ها،
   باشگاه، جست‌وجو. هیچ داده‌ای پاک نشود؛ با تمدید همه‌چیز با همان پیشرفت برگردد.
۴. صفحهٔ اشتراک و برگهٔ قفل (§۱۰).
۵. تست‌ها: contracts/fixtures/entitlement/vectors.json و contracts/fixtures/access-packs/ را در
   src/test/resources کپی کن و EntitlementVectorsTest و PackAccessInstallTest را بنویس (§۱۳). همهٔ
   حالت‌ها باید سبز باشند. ContentAccessTest را به limit = 0 به‌روز کن.
۶. در پایان چک‌لیست §۱۵ را تیک بزن و فهرست فایل‌های تغییرکرده و نتیجهٔ تست‌ها را گزارش کن.
کلید ent-test-1 فقط برای تست است و نباید در build release باشد.
```
