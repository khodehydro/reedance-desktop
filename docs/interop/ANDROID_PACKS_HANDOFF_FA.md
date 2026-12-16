# راهنمای تحویل اندروید: پریمیومِ کل بسته، همهٔ سؤال‌ها از JSON، حذف صوت برای آزاد کردن حافظه

> از Studio 1.0.61 · ریپوی مرجع: `khodehydro/reedance-desktop` · اپ: `khodehydro/reedance-android`
> این سند **سند اصلی** برای ایجنت اندروید و برنامه‌نویس سرور/پنل است. سه بخش دارد و هر بخش به‌تنهایی قابل اجراست:
>
> - **بخش A:** پریمیومِ کل بسته (نوع دسترسی داخل بسته، پنل، قفل آفلاین با اشتراک امضاشده).
> - **بخش B:** همهٔ سؤال‌ها و تمرین‌ها، از جمله سؤال‌های شنیداری، فقط از `lesson.json`. اپ دیگر هیچ سؤالی نمی‌سازد. **این بخش تازه است.**
> - **بخش C:** حذف صوت بسته برای آزاد کردن حافظه، بدون حذف محتوای آموزشی، و برگرداندنش با دانلود دوباره.
>
> بخش‌های A و C سند کامل جداگانه دارند و این سند خلاصهٔ تصمیم‌ها، تغییرات دقیق کد فعلی اندروید و ترتیب کار را می‌دهد:
> [`PREMIUM_ACCESS_ANDROID_FA.md`](PREMIUM_ACCESS_ANDROID_FA.md) و [`MEDIA_OFFLOAD_ANDROID_FA.md`](MEDIA_OFFLOAD_ANDROID_FA.md). هر جا جزئیاتی اینجا نیامده (مثلاً امضای سرور یا شکل فایل وضعیت)، همان سند معتبر است.
> **بخش B کامل و خودبسنده است** و سند دیگری لازم ندارد.

همهٔ مسیرهای اندروید در این سند نسبت به `android/app/src/main/java/com/hydro/reedance/` هستند و با کد شاخهٔ فعلی اپ (`17ef48c`) سنجیده شده‌اند. شمارهٔ سطرها تقریبی است؛ نام تابع ملاک است.

نام‌های تازه‌ای که این سند برای کد اندروید می‌آورد (مثل `listeningClipOf`، `hasPracticeV2`، `lineEnd`، `orderPieces`، `gradeOrderWithExtras`، `expectedClip`، `GymQuestion.meaningAfter`، `QuizSessionData.listeningWithoutAudio`، `model.offlineFeatures`) **پیشنهاد** هستند و هنوز در اپ وجود ندارند. می‌توانی نامشان را عوض کنی؛ رفتار و آزمون‌های §B10 ملاک است.

## فهرست

- [۰. خلاصه در پانزده خط](#۰-خلاصه-در-پانزده-خط)
- [۱. فایل‌های مرجع](#۱-فایلهای-مرجع)
- [بخش A: پریمیومِ کل بسته](#بخش-a-پریمیوم-کل-بسته)
- [بخش B: همهٔ سؤال‌ها و تمرین‌ها از JSON](#بخش-b-همهٔ-سؤالها-و-تمرینها-از-json)
- [بخش C: حذف صوت برای آزاد کردن حافظه](#بخش-c-حذف-صوت-برای-آزاد-کردن-حافظه)
- [۲. اثر سه بخش بر هم](#۲-اثر-سه-بخش-بر-هم)
- [۳. ترتیب انتشار](#۳-ترتیب-انتشار)
- [۴. چک‌لیست نهایی](#۴-چکلیست-نهایی)
- [۵. پرامپت آماده برای ایجنت اندروید](#۵-پرامپت-آماده-برای-ایجنت-اندروید)

---

## ۰. خلاصه در پانزده خط

1. **پریمیوم داخل بسته است:** `lesson.json`، `dialogue.json` و `reeview.json` بلوک ریشهٔ `"access": { "tier": "free" | "premium" }` دارند. استودیو هنگام خروجی نهایی آن را می‌نویسد و AES-GCM بسته از آن محافظت می‌کند.
2. اپ نوع دسترسی هر بستهٔ نصب‌شده را **فقط از خود بسته** (و برای بستهٔ قدیمیِ بی‌`access`، از کاتالوگ لحظهٔ نصب) در `ContentAccessStore` ثبت می‌کند. بعد از نصب، کاتالوگ دیگر ملاک قفل نیست.
3. پنل (CMS) برای نمایش عمومی در اپ، برای هر محتوا `access: "free" | "paid"` دارد و باید با بسته یکی باشد. اگر یکی نبود، نصب رد می‌شود.
4. اشتراک روی سرور ثبت می‌شود و یک **پاکت امضاشده (Ed25519)** روی گوشی ذخیره می‌شود. آفلاین، اپ با همین پاکت و ساعت قابل‌اعتماد تصمیم می‌گیرد و سر موعد **همهٔ** محتوای بسته‌های پریمیوم را قفل می‌کند. با تمدید همه‌چیز با همان پیشرفت برمی‌گردد.
5. **سؤال‌ها:** هر سؤال، سؤال شنیداری، بازی «گوش بده و کامل کن» و «گوش بده و بخون» که اپ نشان می‌دهد **عیناً از `lesson.json`** می‌آید. تولید خودکار اپ (`prepareListeningQuestions`، `autoGaps`، پر کردن گزینه‌ها از واژه‌های آهنگ، انتخاب خودکار سطرهای echo) حذف می‌شود.
6. سؤال شنیداری یک سؤال `choice`، `order` یا `typing` است با فیلد `listen: { lineIds, startMs, endMs }`. `lineIds` دقیقاً همان ۱ تا ۴ سطر پشت‌سرهمِ آهنگ است که پخش می‌شود و `startMs`/`endMs` را استودیو از سینک لیریک حساب کرده است.
7. سؤال ساخت جمله می‌تواند تکهٔ غلط (`extraChunks`) و تکه‌های فارسی (`chunksLanguage: "fa"`) داشته باشد. معنی فارسی جمله در `translationFa` خود سؤال است.
8. `gapFill` برای هر سطح، واژه‌های پنهان هر سطر و **همهٔ** گزینه‌های غلط را دارد. `echo.lineIds` سطرهای «گوش بده و بخون» را دارد. نبودنِ هر کدام یعنی آن بازی برای این آهنگ نشان داده نمی‌شود.
9. نصب‌کننده همهٔ این‌ها را با schema و قواعد معنایی (§B4) می‌سنجد. بستهٔ ناسازگار نصب نمی‌شود؛ اپ چیزی را «درست نمی‌کند».
10. **حذف صوت:** گروه‌های رسانه (`song`، `story`، `class`، `voices`، `dialogue`، `clips`) از پوشهٔ نصب پاک می‌شوند و در `filesDir/media_offload.json` ثبت می‌شوند. فایل محتوا، کاور، پیشرفت و Room دست نمی‌خورند.
11. برگرداندن = دانلود **همان** بسته (همان نسخه و هش) و بیرون آوردن فقط فایل‌های پاک‌شده با هش اعلام‌شده در فایل محتوای نصب‌شده. اگر نسخهٔ بالاتری هست، به‌روزرسانی عادی.
12. بدون صوت آهنگ: سؤال‌های شنیداری، «گوش بده و کامل کن» و «گوش بده و بخون» **اجرا نمی‌شوند** و شمرده نمی‌شوند (غلط ثبت نمی‌شوند). بقیهٔ سؤال‌ها مثل همیشه.
13. قفل پریمیوم بر همه مقدم است: محتوای قفل، با صوت یا بی‌صوت، باز نمی‌شود. پاک کردن صوت همیشه مجاز است؛ برگرداندن برای بستهٔ پریمیوم اشتراک فعال می‌خواهد.
14. استودیو هر سه قابلیت را پشت یک کلید تنظیمات نگه می‌دارد («نوشتن نوع دسترسی»، «انتشار تمرین‌های نسخهٔ ۲»؛ حذف صوت کلید ندارد چون قالب بسته عوض نمی‌شود). تا اپ تازه منتشر نشده، بسته‌ها مثل قبل‌اند.
15. همهٔ قاعده‌ها با فیکسچرهای مشترک سنجیده می‌شوند (§A9، §B10، §C6). اگر کد اندروید با فیکسچر نخواند، اشکال از کد است.

---

## ۱. فایل‌های مرجع

| فایل در ریپوی دسکتاپ | چیست | بخش |
|---|---|---|
| `contracts/lesson-access.fragment.json` | قطعهٔ schema بلوک `access` | A |
| `contracts/reeview.android.schema.json` | schema خودبسندهٔ ReeView با `access` | A |
| `src/shared/access.ts`، `src/shared/entitlement.ts` | خواندن `access`، قاعدهٔ کاتالوگ، ارزیابی آفلاین پاکت | A |
| `contracts/fixtures/entitlement/vectors.json`، `contracts/fixtures/access-packs/` | تست‌وکتورها و بسته‌های واقعی پریمیوم | A |
| `contracts/lesson-practice.fragment.json` | **قطعهٔ schema تمرین‌ها، نسخهٔ ۲** (جایگزین نسخهٔ ۱ اندروید) | B |
| `src/shared/practice.ts` | **مرجع اجرایی بخش B**: قواعد معنایی، زمان کلیپ، `lineEnd`، `echoWords` | B |
| `contracts/fixtures/practice-v2.lesson.json` | **نمونهٔ طلایی**: درس کاملِ دارای همهٔ انواع (§B10) | B |
| `tests/practice.test.ts` | تست‌های دسکتاپ بخش B (نمونهٔ هر خطا با مسیر فیلدش) | B |
| `src/shared/packMedia.ts`، `src/main/packCheck.ts` | گروه‌های رسانه، حجم «می‌ماند / پاک‌شدنی»، تصمیم برگرداندن | C |
| `contracts/fixtures/media-offload/` | بسته‌ها و ۱۲+ حالت آزمون حذف و برگرداندن | C |
| `docs/ANDROID_PACK_SPEC.md` §4 | فهرست همهٔ بلوک‌های اختیاری `lesson.json` | همه |

---

# بخش A: پریمیومِ کل بسته

> سند کامل: [`PREMIUM_ACCESS_ANDROID_FA.md`](PREMIUM_ACCESS_ANDROID_FA.md) (§۳ تا §۱۶). این بخش تصمیم‌ها، داده و **تغییرات دقیق کد فعلی اندروید** را می‌دهد.

## A1. تصمیم‌های قطعی

| # | تصمیم |
|---|---|
| A-1 | واحد دسترسی **کل بسته** است: یک آهنگ (یا یک دیالوگ ری‌تاک یا یک فیلم ReeView) یا تمامش رایگان است یا تمامش پریمیوم. هیچ «بخش رایگان» یا «پیش‌نمایش» برای بستهٔ پریمیومِ **نصب‌شده** نیست. |
| A-2 | نوع دسترسی را صاحب محتوا **هنگام خروجی نهایی** در استودیو انتخاب می‌کند و داخل بسته نوشته می‌شود: `"access": { "tier": "premium" }` یا `"free"`. فقط همین یک کلید. |
| A-3 | پنل (CMS) همان مقدار را برای نمایش عمومی دارد: `access: "paid"` (= `premium`) یا `"free"`. اپ از آن برای کاشی‌های محتوای **نصب‌نشده**، فیلتر کاتالوگ و تصمیم دانلود استفاده می‌کند. |
| A-4 | اگر بسته و کاتالوگ هر دو مقدار دارند و فرق دارند، **نصب رد می‌شود**. |
| A-5 | بعد از نصب، **فقط** `ContentAccessStore` ملاک قفل است، نه کاتالوگ. تغییر نوع دسترسی فقط با نسخهٔ تازهٔ بسته می‌رسد. |
| A-6 | اشتراک: منبع حقیقت سرور است. اپ فقط **پاکت امضاشده** را باور می‌کند و آن را رمزشده در `noBackupFilesDir` نگه می‌دارد. آفلاین تا `expiresAtMs` با **ساعت قابل‌اعتماد** (هرگز عقب نمی‌رود) فعال است. |
| A-7 | بستهٔ پریمیوم بدون اشتراک: **همه‌چیز قفل** (`LessonAccess.limit(...) = 0`): درس، متن، صدا، داستان، کلاس، ویس‌ها، سؤال‌ها، واژه‌ها و کارت‌های لایتنرش، نشان‌ها. قفل یعنی **رندر نکردن**، نه تار کردن. |
| A-8 | قفل هیچ داده‌ای را پاک نمی‌کند. با تمدید همه‌چیز همان‌جا برمی‌گردد. Room مهاجرت ندارد. |
| A-9 | محتوای پایهٔ داخل اپ (`isEssentialSongId`) و همهٔ محتوای رایگان هرگز قفل نمی‌شوند. |

## A2. داده‌ها

**داخل بسته** (`lesson.json` / `dialogue.json` / `reeview.json`، ریشه):

```json
"access": { "tier": "premium" }
```

- اختیاری است. اگر باشد: شیء با **دقیقاً یک** کلید `tier` و مقدار `"free"` یا `"premium"`. هر شکل دیگر (`"access": "premium"`، `{ "tier": "gold" }`، `{}`، کلید اضافه) = نصب رد می‌شود.
- schema: قطعهٔ `contracts/lesson-access.fragment.json` را در `assets/lesson.schema.json` ادغام کن (سند پریمیوم §۳.۲). ReeView: `contracts/reeview.android.schema.json` را عیناً جایگزین کن. ری‌تاک schema ندارد؛ همان قاعده در `validateReeTalk`.

**در کاتالوگ پنل** (هر رکورد آهنگ، ری‌تاک و ReeView):

```json
{ "id": "quiet-step", "access": "paid", ... }
```

| بسته | کاتالوگ | نتیجه | نوع ثبت‌شده |
|---|---|---|---|
| `premium` | `paid` یا بدون `access` | نصب | پریمیوم |
| `premium` | `free` | **رد** | — |
| `free` | `free` یا بدون `access` | نصب | رایگان |
| `free` | `paid` | **رد** | — |
| بدون `access` | `paid` یا هر مقدار ناشناخته | نصب | پریمیوم |
| بدون `access` | `free` یا بدون `access` | نصب | رایگان |

## A3. پنل (CMS) و سرور

1. **فیلد دسترسی:** هر رکورد کاتالوگ آهنگ `access: "free" | "paid"` دارد (ری‌تاک و ReeView از قبل دارند). اپ همین را در کاشی‌ها (نشان «پریمیوم»)، فیلتر «رایگان / پریمیوم» کاتالوگ (`ui/Catalog.kt`) و پیش از دانلود نشان می‌دهد.
2. **همسان‌سازی با بسته:** پنل همین الان `release.contentVersionCode` را از داخل بسته می‌خواند (راهنمای کاربر استودیو). همان‌جا `access.tier` را هم بخواند و:
   - اگر `tier` هست، فیلد `access` رکورد را خودش پر کند (`premium` → `paid`) و اجازهٔ ذخیرهٔ مقدار مخالف ندهد (پیام: «نوع دسترسی داخل بسته پریمیوم است»).
   - اگر بسته `access` ندارد (بستهٔ قدیمی یا کلید استودیو خاموش)، مقدار دستی پنل ملاک است.
   - این همان قاعدهٔ A-4 است، یک قدم زودتر: خطای پنل قبل از رسیدن به گوشی کاربر گرفته می‌شود.
3. **اشتراک:** جدول‌ها، کلید `ent-1`، ساخت و امضای پاکت و دو endpoint: سند پریمیوم §۱۱. نمونهٔ امضا: `src/main/entitlementVectors.ts` (`signEnvelope`). کلید آزمون: `ent-test-1`، کلید عمومی `vZcwKZAedr9yZObU1w3cmbS7Wb95QBpcmsnWGedz0Xw`.

## A4. وضعیت فعلی اندروید و تغییرات دقیق

کد فعلی پریمیوم را **فقط** از رشتهٔ کاتالوگ `access == "paid"` تشخیص می‌دهد و اشتراک در حافظه است. این‌ها باید عوض شوند:

| جا | الان | باید |
|---|---|---|
| `data/AppModel.kt` `isPaidSong` (~L275) | `catalog … s("access") == "paid" \|\| lessonData?.s("access") == "paid"` | برای محتوای نصب‌شده: `contentAccessStore.tierOf(songId) == PREMIUM`. برای نصب‌نشده: کاتالوگ. **هشدار:** `lessonData.s("access")` روی بستهٔ تازه که `access` آن **شیء** است، با `UnsupportedOperationException` (Gson `asString` روی `JsonObject`) کرش می‌کند. هیچ‌جا `s("access")` را روی `lesson.json` صدا نزن؛ فقط `PackAccessReader.read` (سند پریمیوم §۳.۳). |
| `AppModel.kt` `toggleBookmark` (~L801) | کاتالوگ | `accessFor(song)` |
| `AppModel.kt` باشگاه (~L930: `subscribed \|\| song.s("access") != "paid"`) | کاتالوگ | `!accessFor(song.s("id")).locked` |
| `AppModel.kt` مجموعهٔ یادگیری (~L989) | کاتالوگ | همان |
| `AppModel.kt` `spellingWords` (~L1001) | `paid` از کاتالوگ | همان |
| `data/LocalContentRepository.kt` (~L69: `if(!has("access")) addProperty("access", "free")`) | پیش‌فرض رایگان برای کاشی نصب‌شده | مقدار نمایش کاشی نصب‌شده از `ContentAccessStore` (`premium` → `"paid"`) |
| `domain/ContentAccess.kt` `LessonAccess.limit` | پیش‌نمایش: واژه ۵، لیریک ۳، ویس ۱، ReeView ۰، بقیه ۲ | `if (locked) 0 else Int.MAX_VALUE` برای **همهٔ** بخش‌ها (سند پریمیوم §۹.۱). تست `ContentAccessTest` هم به `0` عوض شود. |
| `domain/Subscription.kt` `PremiumEntitlement` | `storeActive` و `rewardEnd` در حافظه | ارزیابی از پاکت ذخیره‌شده + ساعت قابل‌اعتماد، بازارزیابی هر ۳۰ ثانیه و سر لحظهٔ انقضا (سند پریمیوم §۷.۴) |
| سه نصب‌کننده (آهنگ، `ReeTalkInstaller`، `ReeViewInstaller`) | — | خواندن `access`، قاعدهٔ A-4، ثبت در `ContentAccessStore` زیر همان قفل نصب (سند پریمیوم §۴) |

هر flow که فهرست قابل‌نمایش می‌سازد باید `PremiumEntitlement.active` و `contentAccessStore.changes` را در `combine` داشته باشد تا با تمام شدن اشتراک، بدون باز و بسته کردن اپ، قفل شود. پخش در حال اجرا (MediaSession، اعلان) همان لحظه متوقف می‌شود. جدول کامل جاها: سند پریمیوم §۹.۲.

## A5. تست‌های الزامی بخش A

- `contracts/fixtures/entitlement/vectors.json`: ۱۹ حالت ارزیابی، ۶ حالت پذیرش پاکت، ۶ حالت قفل. همه باید عیناً پاس شوند.
- `contracts/fixtures/access-packs/`: بسته‌های واقعی (آهنگ پریمیوم، رایگان، قدیمی بدون `access`، ری‌تاک پریمیوم، دو بستهٔ خراب) و `index.json` با ۱۲ حالت کاتالوگ: نتیجهٔ نصب و نوع ثبت‌شده.
- آزمون دستی: سند پریمیوم §۱۳.۴ (عقب کشیدن ساعت، حالت هواپیما تا لحظهٔ انقضا، تمدید و برگشت پیشرفت).

---

# بخش B: همهٔ سؤال‌ها و تمرین‌ها از JSON

## B0. چرا

اپ الان بخشی از تمرین‌ها را خودش می‌سازد: سؤال‌های شنیداری (`prepareListeningQuestions`)، جای خالی‌های «گوش بده و کامل کن» (`autoGaps`) و گزینه‌های غلطشان (`gapChoices` از واژه‌های آهنگ)، و سطرهای «گوش بده و بخون» (`echoLines`). این تولید خودکار خطا دارد: تکهٔ غلطی که در واقع درست است، گزینهٔ غلطی که همان واژه با شکل دیگر است، سطر آوازی بی‌معنی، کلیپی که وسط کلمه قطع می‌شود، معنی فارسی‌ای که با جمله نمی‌خواند. از این نسخه:

- **همهٔ** سؤال‌ها و تمرین‌ها در استودیو ساخته و بازبینی می‌شوند و عیناً در `lesson.json` می‌آیند.
- **سؤال شنیداری مشخص می‌کند دقیقاً کدام سطرها** (کدام تکهٔ آهنگ) را پخش می‌کند، و زمان دقیق کلیپ را هم استودیو از سینک لیریک حساب کرده است.
- اپ فقط **اجرا** می‌کند: نمایش، پخش، نمره دادن. هیچ متن، گزینه، جای خالی یا سطری از خودش اضافه نمی‌کند.

## B1. تصمیم‌های قطعی

| # | تصمیم | دلیل |
|---|---|---|
| Q1 | اپ هیچ سؤال، سؤال شنیداری، جای خالی، گزینهٔ غلط یا سطر echo **تولید نمی‌کند**. منبع فقط `lesson.json` است. | خواستهٔ محصول؛ کیفیت با بازبینی انسانی در استودیو. |
| Q2 | سؤال شنیداری نوع جدا ندارد: یک سؤال `choice`، `order` یا `typing` است با `listen`. | همهٔ منطق نمایش و نمرهٔ این سه نوع همین الان هست. |
| Q3 | `listen.lineIds` = ۱ تا ۴ سطر **پشت‌سرهم و به ترتیب لیریک**، همه به زبان آهنگ. اپ **دقیقاً** از `startMs` تا `endMs` پخش می‌کند. | سؤال باید بگوید از کدام بخش آهنگ است. |
| Q4 | `startMs`/`endMs` در `lesson.json` **همیشه** هستند و **همیشه** با قاعدهٔ `lineEnd` (§B3.2) روی همان سطرها برابرند. نصب‌کننده این برابری را می‌سنجد. اپ زمان را دوباره حساب نمی‌کند. | یک منبع حقیقت؛ اختلاف = بستهٔ خراب. |
| Q5 | `extraChunks` تکه‌های غلط سؤال ساخت جمله‌اند (هر سؤال `order`، شنیداری یا نه). اپ همهٔ تکه‌ها را با **بذر شناسهٔ سؤال** بُر می‌زند. `presentationOrder` با `extraChunks` نمی‌آید. | ترتیب پایدار برای ادامهٔ تمرین ذخیره‌شده. |
| Q6 | `chunksLanguage: "fa"` = تکه‌ها فارسی‌اند و زبان‌آموز معنی فارسی جملهٔ شنیده‌شده را می‌سازد. نبودن = زبان آهنگ. | جای «listen-meaning» تولیدی فعلی. |
| Q7 | سؤال `order` به زبان آهنگ همیشه `translationFa` دارد. اپ معنی را از جای دیگری **حدس نمی‌زند** (برای بستهٔ نسخهٔ ۲). | `orderSentenceMeaningFa` تطبیق متنی می‌کرد و گاهی معنی سطر دیگری را می‌آورد. |
| Q8 | `gapFill`: هر سطح فهرست سطرها با اندیس توکن‌های پنهان و گزینه‌های غلط. در آسان و متوسط هر سطر **حداقل ۳ گزینهٔ غلط** دارد و اپ **فقط** از همان‌ها انتخاب می‌کند. | گزینه از واژه‌های آهنگ گاهی هم‌معنا یا همان واژه بود. |
| Q9 | `echo.lineIds`: سطرهای «گوش بده و بخون» به ترتیب لیریک. اپ فقط همین‌ها را می‌آورد. | فیلتر خودکار گاهی سطر بی‌معنی یا تکراری نگه می‌داشت. |
| Q10 | نبودن `gapFill` یا `echo` = آن بازی برای این آهنگ **نشان داده نمی‌شود** (ورودی‌اش در صفحهٔ آهنگ پنهان). نبودن سؤال شنیداری = آزمون فقط سؤال‌های دیگر را دارد. | تولید جایگزین ممنوع است (Q1). |
| Q11 | بستهٔ قدیمی (بدون این بخش‌ها): همان رفتار Q10. هیچ fallback تولیدی نمی‌ماند. با خروجی دوبارهٔ آهنگ از استودیو، تمرین‌ها می‌رسند. | Q1 بدون استثنا. |
| Q12 | بدون صوت آهنگ (حذف‌شده، بخش C): سؤال‌های شنیداری از دور حذف می‌شوند و شمرده نمی‌شوند؛ ورودی دو بازی پیام «صوت آهنگ حذف شده · [دانلود صوت]» می‌دهد. | نمی‌شود چیزی را که پخش نمی‌شود پرسید. |
| Q13 | Room و کلید پیشرفت عوض نمی‌شوند. شناسهٔ سؤال‌های شنیداری از بسته می‌آید (`listen-line-3`، …)؛ پیشرفت ذخیره‌شدهٔ دور قبلی که شناسه‌های تولیدی (`listen:line-3`) داشت با `restorePracticeOrder` خودبه‌خود نامعتبر و از اول شروع می‌شود. | همان قاعدهٔ موجود؛ چیزی پاک نمی‌شود. |
| Q14 | بخش‌های املانویس (`SpellingPractice`) و بازی‌های واژه (`BoatGame`، `SliceGame`، `Honeycomb`) سؤال نیستند: فقط حروف یا واژه‌های **نوشته‌شده در بسته** را پنهان یا جابه‌جا می‌کنند و چیزی زبانی نمی‌سازند. **دست نمی‌خورند.** | محدودهٔ این تغییر سؤال‌ها و تمرین‌های شنیداری‌اند. |
| Q15 | `ReviewQuestions.reviewQuestion` (ساخت سؤال از کارت واژه) هیچ فراخوانی ندارد؛ **حذف شود** تا کسی دوباره به کارش نبرد. | کد مرده‌ای که خلاف Q1 است. |

## B2. قرارداد داده

نمونهٔ کامل و واقعی: `contracts/fixtures/practice-v2.lesson.json`. همهٔ مثال‌های این بخش از همان فایل‌اند.

### B2.1 فیلدهای مشترک سؤال (تازه)

| فیلد | نوع | کجا | معنی |
|---|---|---|---|
| `listen` | `{ lineIds: string[1..4], startMs: int, endMs: int }` | `choice`، `order`، `typing` | سؤال شنیداری (§B2.2) |
| `translationFa` | متن | همه (برای `order` زبان آهنگ الزامی) | معنی فارسی جمله؛ بعد از پاسخ نشان داده می‌شود |
| `translationEn` | متن | همه، اختیاری | همان به انگلیسی (برای رابط انگلیسی) |

`translationFa`/`translationEn` و نوع `speak` از قبل در `assets/lesson.schema.json` اندروید هستند؛ فقط `listen`، `extraChunks`، `chunksLanguage` و `echo` تازه‌اند (§B5).

### B2.2 سؤال شنیداری

```json
{
  "id": "listen-line-1",
  "type": "order",
  "skillFa": "شنیداری", "skillEn": "Listening",
  "lineId": "line-1",
  "listen": { "lineIds": ["line-1"], "startMs": 0, "endMs": 2000 },
  "relatedLexemeIds": ["en:quiet", "en:step"],
  "promptFa": "به آهنگ گوش کن و جمله رو با قطعه‌های درست بساز.",
  "promptEn": "Listen to the song and build the sentence with the right pieces.",
  "explanationFa": "یک قدم آرام.", "explanationEn": "One calm step.",
  "translationFa": "یک قدم آرام.",
  "chunks": [ { "id": "part-1", "text": "One" }, { "id": "part-2", "text": "quiet" }, { "id": "part-3", "text": "step." } ],
  "extraChunks": [ { "id": "extra-1", "text": "is" }, { "id": "extra-2", "text": "walk" } ]
}
```

قواعد:

- `lineIds`: ۱ تا ۴ شناسهٔ سطر لیریک، **پشت‌سرهم و به همان ترتیب** (`lyrics[i]`، `lyrics[i+1]`، …)، هیچ‌کدام سطر زبان دیگر (`language` متفاوت با `targetLanguage`).
- `startMs` = `startMs` سطر اول؛ `endMs` = `lineEnd` سطر آخر (§B3.2). طول کلیپ حداکثر ۳۰ ثانیه و `endMs` ≤ `media.audio.durationMs`.
- `lineId` سؤال (اختیاری، قدیمی) معمولاً برابر سطر اول است. برای پخش، **فقط `listen`** ملاک است.
- `order` شنیداری `context` ندارد (جمله را لو می‌دهد). `typing` شنیداری در `context` همان سطر را با یک `____` دارد (دیکته). `choice` شنیداری فقط `promptFa` دارد («چه شنیدی؟»).
- `speak` و `match` هرگز `listen` ندارند.

سه شکل رایج که استودیو پیشنهاد می‌دهد (و صاحب محتوا بازبینی می‌کند):

```json
{ "id": "listen-fa-line-3", "type": "order", "chunksLanguage": "fa",
  "listen": { "lineIds": ["line-3"], "startMs": 4000, "endMs": 6000 },
  "promptFa": "به آهنگ گوش کن و معنی فارسی جمله رو با قطعه‌های درست بساز.",
  "explanationFa": "«We walk under the silver moon» یعنی «ما زیر ماه نقره‌ای راه می‌رویم»",
  "chunks": [ {"id":"part-1","text":"ما"}, {"id":"part-2","text":"زیر"}, {"id":"part-3","text":"ماه"},
              {"id":"part-4","text":"نقره‌ای"}, {"id":"part-5","text":"راه"}, {"id":"part-6","text":"می‌رویم"} ],
  "extraChunks": [ {"id":"extra-1","text":"قدم"}, {"id":"extra-2","text":"است"} ], "...": "..." }

{ "id": "dictation-line-5", "type": "typing",
  "listen": { "lineIds": ["line-5"], "startMs": 8000, "endMs": 9500 },
  "promptFa": "گوش کن و واژهٔ جاافتاده رو بنویس.",
  "context": "The night is long and ____", "translationFa": "شب طولانی و روشن است",
  "accepted": ["bright"], "...": "..." }
```

### B2.3 سؤال ساخت جمله (`order`)

| فیلد | قاعده |
|---|---|
| `chunks` | ۲ تا ۱۲، ترتیب درست (مثل قبل) |
| `extraChunks` | اختیاری، ۱ تا ۶، هر کدام `{id, text}`. `id` با هیچ `chunks[].id` و با هم تکراری نیست. متن (پس از `practiceKey`، §B3.1) با هیچ تکهٔ درستی برابر نیست. |
| `presentationOrder` | اگر `extraChunks` هست، **نیست**. |
| `chunksLanguage` | اختیاری: `"fa"` یا `"target"` (= نبودن). |
| `translationFa` | برای `chunksLanguage` زبان آهنگ **الزامی**. برای `"fa"` لازم نیست. |

### B2.4 سؤال گفتاری (`speak`)

از قبل در اپ هست (`SpeakPractice.kt`، `SpeechScoring.kt`). بدون تغییر: `text`، `accepted` اختیاری (۱ تا ۸)، `minScore` اختیاری (۳۰ تا ۱۰۰، پیش‌فرض ۷۰)، و `lineId` برای پخش نمونه.

### B2.5 `gapFill` («گوش بده و کامل کن»)

```json
"gapFill": {
  "version": 1,
  "levels": {
    "easy":   [ { "lineId": "line-1", "tokens": [1], "distractors": ["alive", "under", "night"] }, "..." ],
    "medium": [ { "lineId": "line-3", "tokens": [2, 4], "distractors": ["quiet", "night", "alive"] }, "..." ],
    "hard":   [ { "lineId": "line-5", "tokens": [1, 3, 5] }, "..." ]
  }
}
```

- هر سطح اختیاری است؛ سطحی که هست حداقل ۱ سطر دارد. سطحی که نیست در انتخاب سطح نشان داده نمی‌شود.
- سطرها **به ترتیب لیریک**، هر سطر حداکثر یک بار در هر سطح، هیچ سطر زبان دیگری.
- `tokens`: اندیس صفرمبنای `lyrics[].tokens` همان سطر، یکتا. توکنی که فقط علامت نگارشی است پنهان نمی‌شود.
- `distractors`: در `easy` و `medium` **حداقل ۳** (حداکثر ۱۲)، یکتا، هیچ‌کدام برابر یک واژهٔ پنهانِ همان سطر. در `hard` لازم نیست (تایپ).
- سطری که در یک سطح نیامده بی‌توقف پخش می‌شود.

### B2.6 `echo` («گوش بده و بخون»)

```json
"echo": { "version": 1, "lineIds": ["line-1", "line-2", "line-3", "line-5"] }
```

- حداقل ۱ سطر، به ترتیب لیریک، بدون تکرار، همه به زبان آهنگ.
- زمان ندارد: هر سطر مثل امروز با `lyricLineEndMs` پخش می‌شود. نمره‌دهی (`echoScore`، `EchoPassScore = 60`) و حذف صداهای آوازی از جملهٔ هدف (`echoRealWords`) **بدون تغییر**.

## B3. محاسبه‌ها (عیناً مثل استودیو)

### B3.1 مقایسهٔ متن (`practiceKey`)

همان `gapAnswerMatches` فعلی اپ: NFC، حروف کوچک با locale درس، `’`/`‘` → `'`، حذف فاصله و هر نویسهٔ غیرحرف/رقم از دو سر. برای `extraChunks` با `chunksLanguage: "fa"`، locale `fa`.

### B3.2 پایان سطر (`lineEnd`) و زمان کلیپ

عیناً `lyricEnd` در `domain/LyricGapGame.kt`:

```kotlin
/** src/shared/practice.ts lineEnd == LyricGapGame.kt lyricEnd. */
fun lineEnd(lyrics: List<JsonObject>, index: Int, durationMs: Long): Long {
    val line = lyrics[index]
    val start = line.n("startMs")
    val own = line.get("endMs")?.takeIf { !it.isJsonNull }?.asLong
    val next = lyrics.getOrNull(index + 1)?.n("startMs")
    val fallback = if (durationMs > start) durationMs else start + 6_000L
    val end = own?.let { if (next != null) minOf(it, next) else it } ?: next ?: fallback
    return end.coerceAtLeast(start + 300)
}

/** The clip a listening question must carry: first line's start → last line's lineEnd; null if not consecutive. */
fun expectedClip(lesson: JsonObject, lineIds: List<String>): Pair<Long, Long>? {
    val lyrics = lesson.a("lyrics")
    val first = lyrics.indexOfFirst { it.s("id") == lineIds.firstOrNull() }
    if (first < 0 || lineIds.isEmpty()) return null
    val indices = lineIds.indices.map { first + it }
    if (indices.any { lyrics.getOrNull(it)?.s("id") != lineIds[it - first] }) return null
    val duration = lesson.obj("media").obj("audio").n("durationMs")
    return lyrics[first].n("startMs") to lineEnd(lyrics, indices.last(), duration)
}
```

`lyricEnd` موجود را به همین `lineEnd` عمومی تبدیل کن تا بازی و سؤال‌ها یک تابع داشته باشند.

## B4. اعتبارسنجی هنگام نصب (`LessonValidation.kt`)

بعد از schema، این قواعد معنایی را اجرا کن. **هر خطا = نصب رد می‌شود** با مسیر فیلد در لاگ (همان مسیرهای `src/shared/practice.ts`، مثلاً `questions[4].listen.lineIds`). پیام کاربر همان پیام عمومی «بسته معتبر نیست» فعلی است.

**سؤال‌ها** (برای هر `questions[i]`):

1. `listen` فقط روی `choice` / `order` / `typing`.
2. `listen.lineIds`: ۱ تا ۴، همه موجود، هیچ‌کدام سطر زبان دیگر، و پشت‌سرهم به ترتیب (`expectedClip != null`).
3. `listen.startMs` و `listen.endMs` هستند و `(startMs, endMs) == expectedClip(...)`.
4. `endMs ≤ media.audio.durationMs` و `endMs − startMs ≤ 30000`.
5. `order` شنیداری: `context` خالی یا نبود.
6. `extraChunks`: شناسه با `chunks` و با هم تکراری نیست؛ متن خالی نیست و با هیچ تکهٔ درستی برابر نیست (§B3.1)؛ با `extraChunks`، `presentationOrder` نیست.
7. `order` با زبان آهنگ (بدون `chunksLanguage` یا `"target"`): `translationFa` غیرخالی. **فقط وقتی** بسته دست‌کم یکی از بخش‌های نسخهٔ ۲ را دارد (`gapFill`، `echo`، یا سؤالی با `listen` / `speak` / `extraChunks` / `chunksLanguage`). بستهٔ قدیمی این قاعده را ندارد و رفتار فعلی (`orderSentenceMeaningFa`) برایش می‌ماند.
8. `speak`: `text` حداقل یک واژه دارد؛ `text` و `accepted` (پس از §B3.1) خالی یا تکراری نیستند؛ `minScore` اگر هست عدد صحیح ۳۰ تا ۱۰۰.

**`gapFill`:**

9. حداقل یک سطح با سطر. سطح خالی (`[]`) خطاست.
10. هر سطر: `lineId` موجود و به زبان آهنگ، در همان سطح تکراری نیست، به ترتیب لیریک.
11. `tokens`: حداقل ۱، یکتا، هر اندیس داخل توکن‌های سطر، و توکن آن واژه است (حداقل یک حرف یا رقم).
12. `easy`/`medium`: `distractors.size ≥ 3`. همه: یکتا (§B3.1)، خالی نیستند، هیچ‌کدام برابر یک واژهٔ پنهانِ همان سطر نیست.

**`echo`:**

13. حداقل ۱ سطر؛ همه موجود، به زبان آهنگ، بدون تکرار، به ترتیب لیریک؛ هر سطر حداقل یک واژهٔ واقعی (`echoRealWords` غیرخالی).

> سطری با کمتر از ۳ واژهٔ واقعیِ متفاوت در `echo` فقط **هشدار** استودیو است، نه خطای نصب. اپ آن را هم اجرا می‌کند.

## B5. schema: قطعهٔ نسخهٔ ۲

قطعهٔ فعلی اندروید (`contracts/v1/fragments/lesson-practice.fragment.json`، نسخهٔ ۱: `speak` و `gapFill`) را با `contracts/lesson-practice.fragment.json` دسکتاپ **جایگزین** کن. نسخهٔ ۲ ابرمجموعهٔ نسخهٔ ۱ است و همان کلیدواژه‌های `LessonValidation` را دارد. کلیدهای تازه:

| کلید قطعه | ادغام در | محتوا |
|---|---|---|
| `properties` | `properties` ریشه | `gapFill` (موجود)، **`echo`** |
| `$defs` | `$defs` | `gapFill*`، `speakQuestion` (موجود)، **`echo`**، **`questionListen`** |
| `questionTypes` | `$defs.questionBase.properties.type.enum` | `speak` (موجود) |
| `questionBranches` | انتهای `$defs.question.oneOf` | `speakQuestion` (موجود) |
| **`questionBaseProperties`** | `$defs.questionBase.properties` | **`listen`** |
| **`orderProperties`** | `properties` شاخهٔ `order` در `$defs.question.oneOf` | **`extraChunks`**، **`chunksLanguage`** |

`scripts/merge_practice_fragment.py` الان اگر `gapFill` از قبل باشد کاری نمی‌کند (`if 'gapFill' in schema['properties']: return text`). آن را این‌طور عوض کن (فقط بخش درس؛ ReeView همان `speak` را دارد و `listen` نمی‌گیرد چون فیلم لیریک ندارد):

```python
def expected(schema, fragment, with_gaps=True):
    schema = json.loads(json.dumps(schema))
    if with_gaps:
        for key, value in fragment['properties'].items():
            schema['properties'].setdefault(key, value)
        for key, value in fragment['$defs'].items():
            schema['$defs'].setdefault(key, value)
        base = schema['$defs']['questionBase']['properties']
        for key, value in fragment.get('questionBaseProperties', {}).items():
            base.setdefault(key, value)
        order = next(b for b in schema['$defs']['question']['oneOf']
                     if 'allOf' in b and b['allOf'][1]['properties'].get('type') == {'const': 'order'})
        for key, value in fragment.get('orderProperties', {}).items():
            order['allOf'][1]['properties'].setdefault(key, value)
    else:
        schema['$defs'].setdefault('speakQuestion', fragment['$defs']['speakQuestion'])
    enum = schema['$defs']['questionBase']['properties']['type']['enum']
    enum += [t for t in fragment['questionTypes'] if t not in enum]
    branches = schema['$defs']['question']['oneOf']
    branches += [b for b in fragment['questionBranches'] if b not in branches]
    return schema


def merge_lesson(text, fragment):
    merged = expected(json.loads(text), fragment)
    # Version 2 adds keys inside existing definitions, so the text-anchor edits of version 1 no longer fit:
    # both copies are re-serialised the same way (the layout changes once, the content is the merge).
    return json.dumps(merged, indent=2, ensure_ascii=False) + '\n'
```

اجرای دوباره باید بی‌اثر باشد (`setdefault` و بررسی تکراری) و `assets/lesson.schema.json` با `contracts/v1/lesson.schema.json` برابر بماند (`scripts/test_assets.py`). اگر تستی چیدمان دست‌ساز فایل را می‌سنجد، همان تست را به مقایسهٔ JSON (نه متن) عوض کن.

> **مهم:** اپ‌های قدیمی `lesson.json` دارای `listen`، `extraChunks`، `chunksLanguage` یا `echo` را رد می‌کنند (`unevaluatedProperties: false` / `additionalProperties: false`). استودیو این‌ها را فقط وقتی می‌نویسد که کلید «انتشار تمرین‌های نسخهٔ ۲» روشن باشد (§۳).

## B6. حذف تولید خودکار: فهرست دقیق

| فایل / تابع | الان | تغییر |
|---|---|---|
| `domain/ListeningPractice.kt` `prepareListeningQuestions`، `distractors`، `sentenceParts`، `MaxListeningQuestions` | ۵ سؤال شنیداری از سطرها، تکه‌ها و ۲ تکهٔ غلط از واژه‌های آهنگ | **حذف.** جایش `listeningClipOf` (§B7.1). |
| `ListeningPractice.kt` `mixPracticeQuestions`، `evenlySpread` | چیدن سؤال‌های شنیداری لای بقیه | **می‌ماند.** ورودی‌اش حالا از خود بسته جدا می‌شود (§B7.3). |
| `ListeningPractice.kt` `gradeListening` | نمرهٔ `order` شنیداری | تبدیل به `gradeOrderWithExtras` و استفاده برای **هر** `order` که `extraChunks` دارد (§B7.4). |
| `domain/GymQuestions.kt` `preparePracticeQuestions` | سؤال‌های نوشته‌شده؛ `order` بدون معنی حذف | ساختن `ListeningClip` از `listen`، پذیرش `chunksLanguage: "fa"` (§B7.2). |
| `GymQuestions.kt` `orderSentenceMeaningFa` | `translationFa` یا حدس از سطرهای هم‌متن | فقط برای بستهٔ قدیمی (بدون نسخهٔ ۲). برای بستهٔ نسخهٔ ۲ فقط `translationFa` خود سؤال (§B4 قاعدهٔ ۷ تضمینش می‌کند). |
| `GymQuestions.kt` `typeForRound` | تشخیص شنیداری از `listening` تولیدی | از `listen` بسته (§B7.2). |
| `data/AppModel.kt:1068` باشگاه | `preparePracticeQuestions(source) + prepareListeningQuestions(source)` | `preparePracticeQuestions(source)` و حذف شنیداری‌ها اگر صوت آهنگ نیست (§B7.3). |
| `ui/Quiz.kt` ~L100 و ~L139 (`QuizScreen`، `SongQuizTab`) | `mixPracticeQuestions(questions, prepareListeningQuestions(data))` | §B7.3 |
| `domain/LyricGapGame.kt` `autoGaps` و fallback در `gapLines` (`?: autoGaps(...)`) | جای خالی خودکار وقتی `gapFill` نیست | **حذف.** بدون `gapFill`، `gapLines` فهرست خالی می‌دهد و بازی نشان داده نمی‌شود (§B8). |
| `LyricGapGame.kt` `gapChoices` | ۳ گزینه: اول `distractors` سطر، بعد واژه‌های دیگر آهنگ | **فقط** `distractors` سطر (§B8). |
| `domain/LyricEcho.kt` `echoLines` | سطرهای دارای ۳+ واژهٔ واقعی، خودکار | فقط `echo.lineIds` (§B9). |
| `domain/ReviewQuestions.kt` `reviewQuestion` | ساخت سؤال از کارت واژه؛ **بدون فراخوانی** | **حذف** (Q15). `usablePracticeQuestion` همان فایل می‌ماند. |
| `ui/Song.kt` ~L291 و ~L293 | ورودی دو بازی برای هر آهنگ دارای توکن / سطر | فقط اگر `gapFill` / `echo` هست (§B8، §B9). |
| `scripts/test_assets.py` `test_song_practice_has_at_most_five_listening_questions_mixed_in` | تست تولید | جایگزین با تست‌های §B10. |

بعد از این تغییر، این جست‌وجو در `android/app/src/main` باید **هیچ** نتیجه‌ای نداشته باشد:

```
grep -rnE "prepareListeningQuestions|autoGaps|fun reviewQuestion|MaxListeningQuestions" android/app/src/main
```

## B7. سؤال‌ها: کد تازه

### B7.1 کلیپ از بسته

`ListeningClip` می‌ماند تا رابط کاربری کمترین تغییر را بخواهد، ولی از بسته ساخته می‌شود:

```kotlin
internal data class ListeningClip(
    val startMs: Long,
    val endMs: Long,
    /** The text heard (the listen lines, joined): shown after the answer, never before. */
    val heardText: String,
    /** Persian pieces: the learner builds the meaning of [heardText]. */
    val persianPieces: Boolean,
)

/** A question's listen block, already validated at install (§B4): times are used as they are. */
internal fun listeningClipOf(question: JsonObject, lesson: JsonObject): ListeningClip? {
    val listen = question.getAsJsonObject("listen") ?: return null
    val ids = listen.strings("lineIds")
    val byId = lesson.a("lyrics").associateBy { it.s("id") }
    return ListeningClip(
        startMs = listen.n("startMs"),
        endMs = listen.n("endMs"),
        heardText = ids.mapNotNull { byId[it]?.s("text")?.trim() }.joinToString(" "),
        persianPieces = question.s("chunksLanguage") == "fa",
    )
}

/** Wrong pieces of an order question (any order question, listening or not): id → text. */
internal fun JsonObject.extraChunks(): Map<String, String> = a("extraChunks").associate { it.s("id") to it.s("text") }
```

جاهایی که الان `clip.distractors` و `clip.originalForMeaning` را می‌خوانند (`ui/Quiz.kt` ~L335، ~L345، ~L376) به `q.extraChunks()` و `clip.persianPieces` / `clip.heardText` عوض می‌شوند.

### B7.2 `preparePracticeQuestions`

```kotlin
internal fun preparePracticeQuestions(source: JsonObject): List<GymQuestion> {
    val foreignLines = source.foreignLyricIds()
    val foreignWords = source.foreignOnlyLexemes()
    val v2 = source.hasPracticeV2()
    return source.a("questions").mapNotNull { question ->
        if (question.s("lineId") in foreignLines || question.strings("relatedLexemeIds").any { it in foreignWords } ||
            question.a("pairs").any { it.s("lexemeId") in foreignWords }) return@mapNotNull null
        if (!usablePracticeQuestion(question)) return@mapNotNull null
        val clip = listeningClipOf(question, source)
        val meaning = when {
            question.s("type") != "order" || question.s("chunksLanguage") == "fa" -> null
            v2 -> question.s("translationFa").trim().ifEmpty { return@mapNotNull null }
            else -> orderSentenceMeaningFa(question, source).ifBlank { return@mapNotNull null } // old packs only
        }
        // A listening order question hides the meaning until the answer (it is shown with the heard text).
        GymQuestion(question, source, orderMeaningFa = meaning.takeIf { clip == null }, listening = clip, meaningAfter = meaning)
    }.distinctBy { it.key }
}

/** src/shared/practice.ts hasPracticeV2. */
internal fun JsonObject.hasPracticeV2(): Boolean = has("gapFill") || has("echo") || a("questions").any { q ->
    q.s("type") == "speak" || q.has("listen") || (q.s("type") == "order" && (q.has("extraChunks") || q.has("chunksLanguage")))
}
```

- `GymQuestion` یک فیلد تازهٔ `meaningAfter: String? = null` می‌گیرد (معنی فارسی برای کارت پاسخ).
- `usablePracticeQuestion` برای `order` با `extraChunks`: `presentationOrder` باید خالی باشد و شناسهٔ تکه‌های غلط با `chunks` تکراری نباشد (همان §B4؛ اینجا فقط محافظ است).
- `typeForRound`:

```kotlin
private fun GymQuestion.typeForRound(): GymQuestionType? = when {
    listening?.persianPieces == true -> GymQuestionType.LISTENING_PERSIAN
    listening != null -> GymQuestionType.LISTENING_ORIGINAL
    else -> when (question.s("type")) {
        "choice" -> GymQuestionType.CHOICE
        "order" -> GymQuestionType.ORDER
        "match" -> GymQuestionType.MATCH
        "typing" -> GymQuestionType.TYPING
        "speak" -> GymQuestionType.SPEAK
        else -> null
    }
}
```

### B7.3 چیدن دور و صوت آهنگ

`ui/Quiz.kt` (هر دو جای `QuizScreen` و `SongQuizTab`):

```kotlin
val all = preparePracticeQuestions(data)
// Q12: no song audio (removed, part C) → listening questions are left out of the round, not counted as invalid.
val hasSongAudio = model.offlineFeatures(data).songAudio
val playable = if (hasSongAudio) all else all.filter { it.listening == null }
val (listening, others) = playable.partition { it.listening != null }
val key = PracticeProgressStore.songKey(data.s("songId"), data.s("targetLanguage"))
val (ordered, progress) = restorePracticeOrder(mixPracticeQuestions(others, listening), store.load(key))
// "skipped" = questions the pack has but the app can't use; the audio-less listening ones are not "invalid".
QuizSessionData(ordered, source.size - all.size, data, progress, key, listeningWithoutAudio = all.size - playable.size)
```

اگر `listeningWithoutAudio > 0`، بالای آزمون یک خط: «{listeningWithoutAudio} سؤال شنیداری به صوت آهنگ نیاز دارد. [دانلود صوت]» (عدد با رقم فارسی؛ همان دکمهٔ بخش C).

باشگاه (`AppModel.kt:1068`): `preparePracticeQuestions(source)`، و برای آهنگی که صوتش حذف شده `.filter { it.listening == null }`.

### B7.4 نمایش و نمره

- **پیش از پاسخ:** سؤال شنیداری دکمهٔ «پخش تکهٔ آهنگ» دارد (`ListeningAudio`، همان `CardClip(clip.startMs, clip.endMs)`). متن سطرها و معنی **نمایش داده نمی‌شوند**. برای `typing` شنیداری فقط `context` (سطر با `____`) دیده می‌شود.
- **تکه‌ها:** برای **هر** `order` که `extraChunks` دارد:

```kotlin
/** Q5: all pieces shuffled with the question id as the seed; never the solved order. */
internal fun orderPieces(q: JsonObject): List<String> {
    val right = q.a("chunks").map { it.s("id") }
    val extra = q.a("extraChunks").map { it.s("id") }
    if (extra.isEmpty()) return practiceOptionOrder(q) // presentationOrder or the current rule
    val shuffled = (right + extra).shuffled(java.util.Random(q.s("id").hashCode().toLong()))
    return if (shuffled.filter { it in right } == right && shuffled.size > 1) shuffled.drop(1) + shuffled.first() else shuffled
}

/** Identical visible pieces are interchangeable; a wrong piece is never part of the answer. */
internal fun gradeOrderWithExtras(q: JsonObject, answer: List<String>): Grade {
    val chunks = q.a("chunks")
    val byId = (chunks + q.a("extraChunks")).associate { it.s("id") to it.s("text") }
    val correct = answer.size == chunks.size && answer.distinct().size == answer.size &&
        answer.map { byId[it] } == chunks.map { it.s("text") }
    return Grade(correct, emptySet())
}
```

در `Quiz.kt`: `optionOrder = if (q.s("type") == "order") orderPieces(q) else practiceOptionOrder(q)` و نمره: `if (q.s("type") == "order" && q.has("extraChunks")) gradeOrderWithExtras(q, submitted) else grade(q, submitted, …)`. سؤال `choice` / `typing` شنیداری با همان `grade` فعلی نمره می‌گیرد.

- **جهت متن تکه‌ها:** `chunksLanguage == "fa"` → راست‌به‌چپ و فونت فارسی (همان `PersianText`)؛ وگرنه `Foreign`.
- **کارت پاسخ** (بعد از پاسخ و در خلاصهٔ پایان دور): برای سؤال شنیداری اول `Foreign(clip.heardText)` با برچسب «آنچه شنیدی»، بعد پاسخ درست، بعد `meaningAfter` (یا `translationFa`) با برچسب «معنی»، بعد `explanationFa`. دکمهٔ «پخش دوباره» همان کلیپ را پخش می‌کند.
- **قفل:** `ListeningAudio` برای `access.locked` چیزی پخش نمی‌کند (بخش A، `limit = 0`). شرط فعلی «اولین سطرهای رایگان» (`access.preview` و `take(access.limit("lyrics"))`) حذف می‌شود چون بستهٔ پریمیوم قفل اصلاً باز نمی‌شود.

## B8. «گوش بده و کامل کن»

```kotlin
/** Q8/Q10: only the pack's gapFill; no gapFill or no rows for [level] → no lines (the level / game is hidden). */
fun gapLines(lesson: JsonObject, level: GapLevel, lineLimit: Int = Int.MAX_VALUE): List<GapLine> {
    val rows = lesson.obj("gapFill").obj("levels").getAsJsonArray(level.key)?.map { it.asJsonObject }.orEmpty()
    if (rows.isEmpty()) return emptyList()
    val foreign = lesson.foreignLyricIds()
    val lyrics = lesson.a("lyrics").take(lineLimit)
    val duration = lesson.obj("media").obj("audio").n("durationMs")
    val byLine = rows.associate { it.s("lineId") to (it.getAsJsonArray("tokens").map { t -> t.asInt }.toSet() to it.strings("distractors")) }
    return lyrics.withIndex().filter { (_, line) -> line.s("id") !in foreign }.map { (index, line) ->
        val (hidden, distractors) = byLine[line.s("id")] ?: (emptySet<Int>() to emptyList())
        GapLine(line.s("id"), line.n("startMs"), lineEnd(lyrics, index, duration),
            line.a("tokens").mapIndexed { i, token -> GapToken(i, token.s("surface"), i in hidden) },
            line.s("translationFa"), line.s("translationEn"), distractors)
    }
}

/** Four choices: the answer and the line's first three authored wrong words, in an order fixed for the gap. */
fun gapChoices(line: GapLine, gap: GapToken, locale: String = ""): List<String> {
    val clean = gap.surface.trim { !it.isLetterOrDigit() && it != '\'' }
    val wrong = line.distractors.filterNot { gapAnswerMatches(gap.surface, it, locale) }.take(3)
    return (wrong + clean).sortedBy { (it + line.lineId + gap.index).hashCode() }
}
```

- `lineEnd` همان §B3.2 (جای `lyricEnd` خصوصی).
- `gapChoices` دیگر پارامتر `lines` ندارد؛ فراخوانی در `ui/LyricGapGameSheet.kt` را به‌روز کن.
- **انتخاب سطح** (`GapLevelPicker`): سطحی که `gapLines(...).sumOf { it.gaps.size } == 0` است نشان داده نمی‌شود.
- **ورودی بازی** (`ui/Song.kt` ~L291): فقط `if (lesson.has("gapFill"))`. بدون صوت آهنگ (بخش C): ورودی با پیام «این بازی به صوت آهنگ نیاز دارد · [دانلود صوت]».
- متن `GapLevel.noteFa/noteEn` که از «اپ خودش انتخاب می‌کند» حرف می‌زند (توضیح بالای فایل و KDoc) به‌روز شود.

## B9. «گوش بده و بخون»

```kotlin
/** Q9/Q10: only echo.lineIds, in the pack's order (validated: lyric order, song language, no repeats). */
fun echoLines(lesson: JsonObject, lineLimit: Int = Int.MAX_VALUE): List<EchoLine> {
    val wanted = lesson.obj("echo").strings("lineIds").toSet()
    if (wanted.isEmpty()) return emptyList()
    val locale = lesson.s("locale")
    val lyrics = lesson.a("lyrics")
    val duration = lesson.obj("media").obj("audio").n("durationMs")
    return lyrics.take(lineLimit).mapIndexedNotNull { index, line ->
        if (line.s("id") !in wanted) return@mapIndexedNotNull null
        val text = line.s("text").ifBlank { line.a("tokens").joinToString(" ") { it.s("surface") } }
        val words = echoRealWords(text, locale)
        if (words.isEmpty()) return@mapIndexedNotNull null // guarded by §B4 rule 13
        val start = line.n("startMs")
        val fallback = (duration - start).takeIf { it in 300L..6_000L } ?: 6_000L
        EchoLine(line.s("id"), text, start, lyricLineEndMs(lyrics, index, fallback), words.joinToString(" "),
            line.s("translationFa"), line.s("translationEn"))
    }
}
```

- ورودی بازی (`ui/Song.kt` ~L293): فقط `if (lesson.obj("echo").strings("lineIds").isNotEmpty())`؛ بدون صوت آهنگ همان پیام §B8.
- `isEchoLine`، `echoDistinctWords` و `EchoMinDistinctWords` دیگر در انتخاب سطر به کار نمی‌روند. اگر جای دیگری استفاده نمی‌شوند حذف شوند؛ `echoRealWords` و `isVocable` برای جملهٔ هدف و نمره می‌مانند.

## B10. تست‌ها

**فیکسچر طلایی:** `contracts/fixtures/practice-v2.lesson.json` را در `src/test/resources/` کپی کن (و در `scripts/test_assets.py` اگر فیکسچرها را آنجا می‌سنجی). این فایل همان چیزی است که استودیو می‌نویسد و با هر دو اعتبارسنج دسکتاپ پاس می‌شود.

| تست | انتظار |
|---|---|
| schema | فیکسچر طلایی با `assets/lesson.schema.json` ادغام‌شده پاس می‌شود. |
| §B4 | فیکسچر طلایی **بدون خطا**. هر یک از این تغییرها دست‌کم یک خطا با همین مسیر می‌دهد (تغییر سطرها خطای زمان کلیپ `questions[4].listen` را هم دارد): `startMs` سؤال `listen-line-1` + ۱۰۰ → `questions[4].listen`؛ `lineIds` → `["line-1","line-3"]` → `questions[4].listen.lineIds`؛ `lineIds` → `["line-4"]` (سطر اسپانیایی) → `questions[4].listen.lineIds[0]`؛ `listen` روی `word-match` → `questions[1].listen`؛ حذف `translationFa` از `line-order` → `questions[2].translationFa`؛ `extraChunks[0].text = "One"` در `listen-line-1` → `questions[4].extraChunks[0].text`؛ حذف یک `distractors` از `gapFill.levels.easy[0]` → `gapFill.levels.easy[0].distractors`؛ `"One"` به‌عنوان گزینهٔ غلط سطر `line-1` در `easy` وقتی `tokens = [0]` → `gapFill.levels.easy[0].distractors[0]`؛ `echo.lineIds = ["line-3","line-2"]` → `echo.lineIds[1]`. |
| بستهٔ قدیمی | `contracts/fixtures/android-0.1.7-sample.lesson.json` بدون خطا نصب می‌شود؛ سؤال شنیداری ندارد؛ `gapLines(..., Easy)` و `echoLines(...)` خالی‌اند؛ ورودی دو بازی پنهان است. |
| `preparePracticeQuestions` | روی فیکسچر طلایی ۸ سؤال؛ ۳ تا `listening != null` با کلیپ‌های `0–2000`، `4000–6000`، `8000–9500`؛ `listen-fa-line-3` با `persianPieces = true` و `orderMeaningFa = null`. |
| `orderPieces` | برای `listen-line-1` همیشه همان ترتیب (بذر شناسه)، شامل `extra-1` و `extra-2`، و هرگز ترتیب حل‌شده. |
| `gradeOrderWithExtras` | `["part-1","part-2","part-3"]` درست؛ هر پاسخی شامل `extra-*` غلط. |
| `gapLines` | `Easy` روی فیکسچر: ۵ سطر؛ ۴ تا دارای جای خالی (`line-1`، `line-2`، `line-3`، `line-5`)، `line-6` (آوازی) بدون جای خالی، و `line-4` (اسپانیایی) اصلاً در فهرست نیست. |
| `gapChoices` | فقط از `distractors` سطر؛ هرگز واژهٔ دیگری از آهنگ. |
| `echoLines` | دقیقاً `line-1`، `line-2`، `line-3`، `line-5`. |
| بدون صوت | با گروه `song` حذف‌شده: دور آزمون ۵ سؤال (بدون شنیداری‌ها) و `listeningWithoutAudio = 3`. |
| grep | جست‌وجوی §B6 بی‌نتیجه. |

**آزمون دستی:** یک آهنگ واقعی خروجی‌گرفته با استودیو 1.0.61 (کلید «انتشار تمرین‌های نسخهٔ ۲» روشن): هر سؤال شنیداری دقیقاً همان سطرها را پخش می‌کند و وسط واژه قطع نمی‌شود؛ متن تا پاسخ پنهان است؛ تکه‌های غلط می‌آیند و بعد از بستن و باز کردن اپ همان ترتیب‌اند؛ «گوش بده و کامل کن» در هر سطح فقط گزینه‌های نوشته‌شده را دارد؛ «گوش بده و بخون» فقط سطرهای انتخاب‌شده را دارد.

## B11. سمت استودیو (برای اطلاع)

- **تب «سؤال‌ها»:** هر سؤال `choice` / `order` / `typing` تیک «سؤال شنیداری» و انتخاب سطرها دارد (با پخش همان تکه)؛ سؤال `speak`؛ تکه‌های غلط و زبان تکه‌ها و معنی فارسی سؤال ساخت جمله؛ دکمهٔ «پیشنهاد ۵ سؤال شنیداری» (پخش در اول، وسط و آخر آهنگ؛ ساخت جمله، ساخت معنی، دیکته).
- همان تب دو بخش «گوش بده و کامل کن» (برای هر سطح زدن روی واژه‌ها برای پنهان کردن، و گزینه‌های غلط هر سطر؛ دکمهٔ پیشنهاد) و «گوش بده و بخون» (تیک سطرها؛ دکمهٔ پیشنهاد) دارد. سطرهای آوازی بی‌معنی هیچ‌وقت پیشنهاد نمی‌شوند.
- **شبیه‌ساز** سؤال‌ها و هر دو بازی را عیناً با همین داده نشان می‌دهد.
- **خروجی:** زمان کلیپ‌ها از سینک لیریک نوشته می‌شود؛ `translationFa` سؤال ساخت جمله اگر خالی باشد و جمله دقیقاً همان سطر پیوندشده باشد، از ترجمهٔ همان سطر کپی می‌شود (هرگز حدس). قبل از ثبت نسخه، همهٔ قواعد §B4 اجرا می‌شوند.
- **کلید تنظیمات** «انتشار تمرین‌های نسخهٔ ۲ در بسته» (پیش‌فرض خاموش). خاموش: این‌ها فقط در پیش‌نویس می‌مانند و `lesson.json` مثل قبل است (سؤال‌های شنیداری، گفتاری و ساخت معنی بیرون می‌مانند؛ `extraChunks`، `gapFill` و `echo` نوشته نمی‌شوند).
- **پرامپت Gemini** (`docs/prompts/SONG_DRAFT_AGENT_PROMPT_FA.md` §۱۳-ج) و `validate:draft` (قاعدهٔ W12) پیش‌نویس‌های تازه را با همهٔ این بخش‌ها می‌خواهند.

---

# بخش C: حذف صوت برای آزاد کردن حافظه

> سند کامل: [`MEDIA_OFFLOAD_ANDROID_FA.md`](MEDIA_OFFLOAD_ANDROID_FA.md) (§۳ تا §۱۵).

## C1. تصمیم‌های قطعی

| # | تصمیم |
|---|---|
| C-1 | **قالب بسته و schemaها عوض نمی‌شوند.** هر رسانه یک ورودی جدای ZIP است و `sha256`اش در فایل محتوا نوشته شده؛ همین برای حذف و برگرداندن کافی است. بسته‌های قبلی هم پشتیبانی می‌شوند. |
| C-2 | پاک‌شدنی‌ها در شش گروه‌اند: `song` (`audio.*`)، `story` (`story.*`)، `class` (`class-teacher.*` + `class-model.*`)، `voices` (`voice-v-N.*`)، `dialogue` (ری‌تاک `audio.*`)، `clips` (ReeView `clip-c-N.mp4`). |
| C-3 | فایل محتوا (`lesson.json`، `dialogue.json`، `reeview.json`) و کاور **هرگز** پاک نمی‌شوند. همهٔ متن، ترجمه، واژه، گرامر، داستان (متن)، سؤال‌ها و پیشرفت می‌مانند. |
| C-4 | وضعیت حذف در `filesDir/media_offload.json` (نه Room، نه `.state` نصب‌کننده). ترتیب حذف: **اول ثبت، بعد پاک کردن فایل**. ترتیب برگرداندن: **اول فایل، بعد پاک کردن ثبت**. در هر شروع اپ یک بار `reconcile`. |
| C-5 | برگرداندن = دانلود **همان** بسته (همان نسخه و `sha256` کل فایل)، باز کردن در پوشهٔ موقت و برگرداندن **فقط** فایل‌های پاک‌شده، هر کدام با هش اعلام‌شده در فایل محتوای **نصب‌شده**. فایل محتوا جایگزین نمی‌شود. |
| C-6 | اگر کاتالوگ نسخهٔ بالاتری دارد، «دانلود صوت» یک **به‌روزرسانی عادی** است. صوت نسخهٔ N هرگز کنار متن نسخهٔ N−1 نمی‌نشیند. |
| C-7 | پاک کردن همیشه مجاز است، حتی برای بستهٔ پریمیومِ قفل. برگرداندن یک دانلود است: بستهٔ پریمیوم فقط با اشتراک فعال. |
| C-8 | اپ هیچ‌وقت خودکار صوت را پاک نمی‌کند؛ فقط هنگام کمبود حافظه پیشنهاد می‌دهد. |

## C2. حجم هر بسته

استودیو در نتیجهٔ خروجی، حجم «می‌ماند» (فایل محتوا + کاور) و «قابل پاک کردن» (هر گروه) را نشان می‌دهد (`src/shared/packMedia.ts` `packStorage`). اپ همین را از بستهٔ نصب‌شده حساب می‌کند (سند حذف صوت §۳.۲، `removableMedia`) و در برگهٔ حذف و صفحهٔ «مدیریت حافظه» نشان می‌دهد.

## C3. رفتار بدون صوت

`offlineFeatures(kind, content, removed)` مرجع همهٔ صفحه‌هاست (سند حذف صوت §۹). خلاصه:

| ویژگی | شرط |
|---|---|
| متن، ترجمه، واژه‌ها، گرامر، جمله‌ها، سؤال‌های **غیرشنیداری**، متن داستان، مرور، نشان، جست‌وجو | همیشه |
| پخش آهنگ، هایلایت سطر، ▶ سطر، دکمهٔ «شنیدن» | گروه `song` |
| **سؤال‌های شنیداری، «گوش بده و کامل کن»، «گوش بده و بخون»** (بخش B) | گروه `song` |
| روایت داستان | گروه `story` |
| کلاس | گروه `class` **و** `song` |
| صوت ویس‌ها / سؤال‌های `listen` ویس | `voices` / `voices` و `song` |
| ری‌تاک صوتی / ویدئوی ReeView | `dialogue` / `clips` |

> این سند ردیف سوم جدول را به جدول §۹ سند حذف صوت **اضافه** می‌کند: آنجا نوشته «سؤال‌ها همیشه»، که برای سؤال‌های شنیداری بخش B درست نیست.

## C4. رابط کاربری

- صفحهٔ آهنگ / دیالوگ / فیلم: «حذف صوت (۶۴ مگابایت)» با برگهٔ تأیید و تیک گروه‌ها؛ بعد از حذف، نوار «دانلود صوت» به‌جای نوار پخش.
- صفحهٔ «مدیریت حافظه»: همهٔ بسته‌ها با حجم «می‌ماند / قابل پاک کردن»، مرتب از بیشترین، و حذف گروهی.
- جزئیات پیام‌ها و حالت‌های مرزی: سند حذف صوت §۷.۴، §۸ و §۱۱.

## C5. تغییر فایل‌ها

فهرست کامل: سند حذف صوت §۱۳ (`MediaOffloadStore`، سه بارگذار نصب، `PackVersions.state`، `offlineFeatures`، برگه‌ها). **به‌علاوه** با بخش B: `ui/Quiz.kt` (§B7.3)، `ui/Song.kt` ورودی دو بازی (§B8، §B9) و باشگاه `AppModel.kt:1068`.

## C6. تست‌ها

- `contracts/fixtures/media-offload/index.json`: حالت‌های حذف، برگرداندن، نسخهٔ بالاتر، هش ناهمخوان، قطع شدن وسط کار.
- با بخش B: بستهٔ `practice-v2` با گروه `song` حذف‌شده → §B10 ردیف «بدون صوت».

---

## ۲. اثر سه بخش بر هم

| وضعیت | سؤال‌های عادی | سؤال‌های شنیداری و دو بازی | دکمه |
|---|---|---|---|
| رایگان، صوت هست | ✓ | ✓ | — |
| رایگان، صوت حذف‌شده | ✓ | ✗ (شمرده نمی‌شوند) | «دانلود صوت» |
| پریمیوم، اشتراک فعال، صوت هست | ✓ | ✓ | — |
| پریمیوم، اشتراک فعال، صوت حذف‌شده | ✓ | ✗ | «دانلود صوت» |
| پریمیوم، اشتراک تمام‌شده (با یا بی‌صوت) | 🔒 کل بسته قفل | 🔒 | «تمدید اشتراک» (برگرداندن صوت هم همین) |
| بستهٔ قدیمی بدون تمرین نسخهٔ ۲ | ✓ (فقط سؤال‌های نوشته‌شده) | ✗ (ورودی بازی‌ها پنهان) | — |

ترتیب بررسی در هر صفحه: **۱) قفل پریمیوم** (اگر قفل است، هیچ چیز دیگری رندر نمی‌شود) → **۲) صوت** (`offlineFeatures`) → **۳) وجود داده در بسته** (`listen` / `gapFill` / `echo`).

---

## ۳. ترتیب انتشار

1. **اپ اندروید** با هر سه بخش منتشر شود (قطعه‌های schema `access` و تمرین نسخهٔ ۲، `ContentAccessStore`، پاکت اشتراک، حذف تولید خودکار، `MediaOffloadStore`). نسخهٔ تازه همهٔ بسته‌های قبلی را هم نصب و اجرا می‌کند.
2. **سرور و پنل:** جدول‌ها و endpointهای اشتراک (سند پریمیوم §۱۱)، فیلد `access` کاتالوگ آهنگ‌ها و همسان‌سازی آن با بسته (§A3).
3. وقتی بیشتر کاربران نسخهٔ تازه را دارند، در **استودیو → تنظیمات**:
   - «نوشتن نوع دسترسی (رایگان / پریمیوم) داخل بسته» را روشن کن. از آن به بعد انتخاب نوع دسترسی پیش از هر خروجی لازم است.
   - «انتشار تمرین‌های نسخهٔ ۲ در بسته» را روشن کن.
4. آهنگ‌های موجود را یکی‌یکی در استودیو باز کن، در تب «سؤال‌ها» پیشنهادها را بزن و بازبینی کن، و خروجی تازه بگیر. تا آن موقع این آهنگ‌ها سؤال شنیداری و دو بازی ندارند (Q11).
5. حذف صوت کلید ندارد و با انتشار اپ فعال است.

---

## ۴. چک‌لیست نهایی

**بخش A**
- [ ] قطعهٔ `access` در `lesson.schema.json`، schema تازهٔ ReeView، قاعده در `validateReeTalk`.
- [ ] سه نصب‌کننده `access` را می‌خوانند، قاعدهٔ کاتالوگ را اجرا و در `ContentAccessStore` ثبت می‌کنند؛ `repair` در شروع اپ.
- [ ] هیچ `s("access")` روی `lesson.json` نمانده (کرش با شیء).
- [ ] همهٔ جاهای جدول §A4 از `accessFor(...)` می‌خوانند؛ `LessonAccess.limit = 0` برای قفل.
- [ ] `PremiumEntitlement` از پاکت امضاشده + ساعت قابل‌اعتماد؛ ۱۹ + ۶ + ۶ وکتور پاس.
- [ ] پنل `access` آهنگ‌ها را دارد و با بسته همسان است.

**بخش B**
- [ ] قطعهٔ تمرین نسخهٔ ۲ جایگزین شد و `merge_practice_fragment.py` کلیدهای تازه را ادغام می‌کند.
- [ ] ۱۳ قاعدهٔ §B4 در `LessonValidation.kt` با مسیر فیلد.
- [ ] `prepareListeningQuestions`، `autoGaps`، `reviewQuestion` حذف شدند (grep §B6 خالی).
- [ ] سؤال شنیداری دقیقاً `listen.startMs`–`endMs` را پخش می‌کند و متن را تا پاسخ پنهان می‌کند.
- [ ] `extraChunks` با بذر شناسه بُر خورده و در نمره هیچ‌وقت درست نیستند؛ `chunksLanguage: "fa"` راست‌به‌چپ.
- [ ] `gapChoices` فقط از `distractors`؛ بازی‌ها بدون `gapFill` / `echo` پنهان‌اند.
- [ ] همهٔ تست‌های §B10 با فیکسچر طلایی پاس.

**بخش C**
- [ ] `MediaOffloadStore` با ترتیب «ثبت ← پاک» و «فایل ← پاک کردن ثبت» و `reconcile`.
- [ ] بارگذارها رسانهٔ پاک‌شده را خرابی حساب نمی‌کنند.
- [ ] برگرداندن فقط از همان بسته با هش هر فایل؛ نسخهٔ بالاتر = به‌روزرسانی عادی.
- [ ] بدون صوت آهنگ، سؤال‌های شنیداری و دو بازی اجرا نمی‌شوند (§C3) و شمرده نمی‌شوند.
- [ ] همهٔ حالت‌های `media-offload/index.json` پاس.

---

## ۵. پرامپت آماده برای ایجنت اندروید

```
تو روی ریپوی khodehydro/reedance-android کار می‌کنی. سند اصلی کار
docs/interop/ANDROID_PACKS_HANDOFF_FA.md در ریپوی khodehydro/reedance-desktop است
(شاخهٔ arena/0bd4efcc-reedance-desktop). آن را کامل بخوان، همراه با دو سندی که بخش A و C به آن‌ها
ارجاع می‌دهند (docs/interop/PREMIUM_ACCESS_ANDROID_FA.md و docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md).

سه کار، به همین ترتیب، هر کدام با تست‌های خودش:
1) بخش B (همهٔ سؤال‌ها از JSON): قطعهٔ contracts/lesson-practice.fragment.json دسکتاپ را جایگزین
   contracts/v1/fragments/lesson-practice.fragment.json کن و scripts/merge_practice_fragment.py را طبق §B5
   به‌روز کن؛ ۱۳ قاعدهٔ §B4 را در LessonValidation.kt بگذار؛ تولید خودکار §B6 را حذف کن و کد §B7 تا §B9
   را پیاده کن؛ contracts/fixtures/practice-v2.lesson.json را فیکسچر طلایی کن و همهٔ تست‌های §B10 را بنویس.
2) بخش A (پریمیوم کل بسته): همهٔ جدول §A4 و سند پریمیوم، با وکتورهای contracts/fixtures/entitlement و
   بسته‌های contracts/fixtures/access-packs.
3) بخش C (حذف صوت): سند حذف صوت، به‌علاوهٔ §C3 و §C5 این سند، با contracts/fixtures/media-offload.

قواعد: اپ هیچ سؤال، جای خالی، گزینهٔ غلط یا سطری از خودش نمی‌سازد. هیچ داده‌ای را «درست» نکن؛
بستهٔ ناسازگار نصب نمی‌شود. Room مهاجرت نمی‌خواهد. حدس نزن: اگر چیزی با سند نخواند، اول فیکسچر را
ببین، بعد بپرس. در پایان grep §B6 را اجرا کن و خروجی همهٔ تست‌ها و چک‌لیست §۴ را گزارش بده.
```
