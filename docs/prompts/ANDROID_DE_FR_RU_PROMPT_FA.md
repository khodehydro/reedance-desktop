# پرامپت ایجنت اندروید: افزودن آلمانی، فرانسوی و روسی (de / fr / ru)

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند. همهٔ مسیرها، شماره‌خط‌ها و مقادیر از روی شاخهٔ `arena/f1399a5c-reedance-android` در کامیت `88a7dcc` («Stage welcome entrance and pin Start to the bottom»، نسخهٔ 0.1.3 / versionCode 4) برداشته شده‌اند. اگر شماره‌خط‌ها کمی جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن. لازم نیست چیزی را حدس بزنی.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. Reedance Studio (ویندوز) از نسخهٔ **1.0.17** علاوه بر `en`، `es`، `ko` و `tr`، سه زبان مقصد تازه دارد:

| کد | زبان | `locale` پیش‌فرض استودیو | localeهای مجاز دیگر | پرچم |
| --- | --- | --- | --- | --- |
| `de` | آلمانی / German / Deutsch | `de-DE` | `de-AT`، `de-CH` | آلمان 🇩🇪 |
| `fr` | فرانسوی / French / Français | `fr-FR` | `fr-CA`، `fr-BE` | فرانسه 🇫🇷 |
| `ru` | روسی / Russian / Русский | `ru-RU` | — | روسیه 🇷🇺 |

استودیو بستهٔ آهنگ (`.rdpack`) و ری‌تاک این سه زبان را می‌سازد. اما اندرویدِ فعلی آن‌ها را **رد می‌کند**، چون در شش جا فهرست ثابت `en/es/ko/tr` دارد. تا وقتی آپدیت تو منتشر نشود، استودیو روی هر پروژهٔ de/fr/ru این هشدار را نشان می‌دهد: «needs the Android language update».

کار تو:

1. بسته‌های de/fr/ru را **بپذیری، اعتبارسنجی و نصب کنی**، دقیقاً با همان قواعد زبان‌های فعلی.
2. هر جای رابط کاربری که زبان مقصد را نشان می‌دهد (پرچم، نام، انتخاب زبان، کارت اشتراک‌گذاری، بازی) سه زبان را درست نشان دهد.
3. متن روسی (سیریلیک) و حروف آلمانی و فرانسوی همه‌جا بدون مربع خالی (tofu) نمایش داده شوند.

**فرمت بسته هیچ فیلد تازه‌ای ندارد.** فقط فهرست مقادیر مجاز `targetLanguage` و دو الگوی regex بزرگ‌تر شده است.

---

## مرجع‌ها

- ریپوی استودیو: `khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`.
  - `contracts/lesson.schema.json`: نسخهٔ تازهٔ schema. **منبع حقیقت همین فایل است.**
  - `src/shared/types.ts`: ثابت‌های `SUPPORTED_LANGUAGES`، `ANDROID_PENDING_LANGUAGES` و `LANGUAGE_META` (نام فارسی، نام انگلیسی، نام بومی، locale).
  - `tests/new-languages.test.ts`: پیش‌نویس‌های نمونهٔ de/fr/ru و خروجی کامل یک بستهٔ روسی.
  - `docs/prompts/SONG_DRAFT_AGENT_PROMPT_FA.md`: قواعد آوانویسی `lexemeId` برای این سه زبان (بخش ۹).
- در ریپوی خودت: `docs/reference/PACKAGE_V1.md`، `docs/STARTER_ACTIVITY.md`، `docs/UI_REFRESH.md`، `docs/REFERENCE.md` (قاعدهٔ پرچم‌ها).

---

## قرارداد (عیناً پیاده کن)

### ۱. schema درس: کپی بایت‌به‌بایت

فایل `contracts/lesson.schema.json` استودیو را **بدون هیچ تغییری** روی این دو مسیر کپی کن:

- `android/app/src/main/assets/lesson.schema.json`
- `contracts/v1/lesson.schema.json`

| | SHA-256 |
| --- | --- |
| فعلی در اندروید (قدیمی) | `ea70aab79680be1e0e9247075a87be786f91f7b1ae403fa79e167ef1d4fd2ba4` |
| جدید (باید بعد از کپی همین باشد) | `19f7705b4199f33289e25004e7d84cbce8fa0e91dd5086e2e6b9d8d45ea6413a` |

تفاوت فقط این سه خط داخل `$defs` است:

```diff
-    "lexemeId": { "type": "string", "minLength": 4, "maxLength": 100, "pattern": "^(?:en|es|ko|tr):[a-z0-9]+(?:-[a-z0-9]+)*$" },
-    "language": { "enum": ["en", "es", "ko", "tr"] },
-    "locale": { "type": "string", "minLength": 5, "maxLength": 32, "pattern": "^(?:en|es|ko|tr)(?:-[A-Za-z0-9]{2,8}){1,3}$" },
+    "lexemeId": { "type": "string", "minLength": 4, "maxLength": 100, "pattern": "^(?:en|es|ko|tr|de|fr|ru):[a-z0-9]+(?:-[a-z0-9]+)*$" },
+    "language": { "enum": ["en", "es", "ko", "tr", "de", "fr", "ru"] },
+    "locale": { "type": "string", "minLength": 5, "maxLength": 32, "pattern": "^(?:en|es|ko|tr|de|fr|ru)(?:-[A-Za-z0-9]{2,8}){1,3}$" },
```

### ۲. schemaهای manifest و bootstrap (فقط مستندات و تست‌های پایتون)

این دو فایل استودیو را هم روی `contracts/v1/` کپی کن. در هر دو، `targetLanguage` از `["en", "es", "ko"]` به هفت زبان رسیده است:

| فایل | SHA-256 جدید |
| --- | --- |
| `manifest-payload.schema.json` | `b3327a60d2e10376aaecdc9799b91651564b9e06e91b67d617ee3c000a4aef6b` |
| `bootstrap-catalog.schema.json` | `15dd88c0c64c4e57d50543aa18730074d89c1f29d1d51ac64901fa6a2c44e886` |

`manifest-envelope.schema.json` تغییری نکرده است. **`draft.schema.json` را کپی نکن.** پیش‌نویس فقط ورودی استودیوست و نسخهٔ استودیو از قبل با نسخهٔ تو فرق دارد.

### ۳. قواعد داده‌ها (برای اعتبارسنجی و تست)

- `lexemeId` و `conceptId` همچنان **اسلاگ لاتین** هستند: `ru:lyubov`، `de:schoen`، `fr:coeur`. شناسهٔ سیریلیک (`ru:любовь`) نامعتبر است و باید رد شود.
  - آوانویسی روسی: `ж→zh`، `х→kh`، `ц→ts`، `ч→ch`، `ш→sh`، `щ→shch`، `ю→yu`، `я→ya`، `ё→yo`، `й→y`، `ы→y`؛ `ъ` و `ь` حذف می‌شوند.
  - آلمانی: `ä→ae`، `ö→oe`، `ü→ue`، `ß→ss`.
  - فرانسوی: اعراب حذف می‌شود، `œ→oe`، `æ→ae`، `ç→c`، آپستروف حذف می‌شود.
- متن‌ها (`text`، `surface`، `lemma`، `normalizedKey`) با الفبای خود زبان می‌مانند: سیریلیک، `ß`، `é`، `œ`.
  - `normalizedKey` همان NFC + lowercase است که الان چک می‌کنی (`LessonValidation.kt:92`). برای این سه زبان، lowercase وابسته به locale همان نتیجهٔ lowercase معمولی را می‌دهد.
- قاعدهٔ توکن تغییری نکرده است: `surface`ها با یک فاصله، متن سطر را می‌سازند.
  - در فرانسوی `j'aime` و `l'amour` یک توکن‌اند.
  - در آلمانی پیشوند جداشدنی فعل یک توکن جداست (`rufe` … `an.`) و هر دو توکن به `de:anrufen` وصل می‌شوند. یعنی **دو توکن در یک سطر می‌توانند `lexemeId` یکسان داشته باشند.** اگر جایی این را رد می‌کنی، اصلاحش کن.
- `lyrics[].language` (سطرِ زبان دیگر) از قبل هر کد دو یا سه حرفی را می‌پذیرد. یک سطر `en` در آهنگ `ru` همان نشان زبان را می‌گیرد و آموزش داده نمی‌شود. تغییری لازم نیست.
- مسیرهای محلی، `songId`، manifest و bootstrap همان تطبیق `targetLanguage` فعلی را دارند. فقط فهرست مجاز بزرگ‌تر شده است.

---

## فایل‌هایی که باید عوض شوند

### ۰. یک منبع واحد برای زبان‌ها (پیشنهاد جدی)

الان فهرست زبان‌ها در **بیش از ده جا** تکرار شده است. یک فایل `android/app/src/main/java/com/hydro/reedance/domain/TargetLanguages.kt` بساز و همهٔ جاهای زیر را به آن وصل کن:

```kotlin
internal data class TargetLanguage(
    val code: String,          // "de"
    val fa: String,            // "آلمانی"
    val en: String,            // "German"
    val defaultLocale: String, // "de-DE"
    val flag: Int,             // R.drawable.flag_de_circle
    val emoji: String,         // "🇩🇪"
    val alphabet: String,      // حروف یدکی بازی کندو
    val launched: Boolean,     // در انتخاب‌گر زبان قابل انتخاب است یا «به‌زودی»
)
internal val TARGET_LANGUAGES: List<TargetLanguage> = listOf(/* en, tr, es, ko, de, fr, ru */)
internal val TARGET_LANGUAGE_CODES: Set<String> = TARGET_LANGUAGES.mapTo(linkedSetOf()) { it.code }
internal fun targetLanguage(code: String): TargetLanguage? = TARGET_LANGUAGES.firstOrNull { it.code == code }
```

- ترتیب نمایش: `en`، `tr`، `es`، `ko`، `de`، `fr`، `ru`. سه زبان اول همان ترتیب فعلی `MainHeader` است.
- `launched`: رفتار فعلی را نگه دار. `en` و `tr` برابر `true` هستند و `es` و `ko` برابر `false`، چون الان در `MainHeader.kt:72` «به‌زودی»اند.
  - `de`، `fr` و `ru` را هم فعلاً `false` بگذار. باز شدن هر زبان فقط با عوض کردن همین یک مقدار انجام می‌شود و تصمیمش با مدیر محصول است.
  - **نصب بسته** به `launched` ربطی ندارد. بستهٔ de/fr/ru همیشه باید نصب شود (قسمت ۱ پایین).
- نام‌ها دقیقاً این‌ها باشند:

| کد | `fa` | `en` |
| --- | --- | --- |
| `de` | آلمانی | German |
| `fr` | فرانسوی | French |
| `ru` | روسی | Russian |

### ۱. پذیرش و نصب (الزامی، بدون این‌ها هیچ بسته‌ای نصب نمی‌شود)

| فایل | خط | الان | تغییر |
| --- | --- | --- | --- |
| `install/PackInstaller.kt` | 161 | `require(language in listOf("en", "es", "ko", "tr"))` | `require(language in TARGET_LANGUAGE_CODES)` |
| `install/PackInstaller.kt` | 208 | همان (`installDirectTestPack`) | همان |
| `install/PackInstaller.kt` | 253 | همان (بستهٔ همراه اپ) | همان |
| `data/Settings.kt` | 19 | `code in listOf("en", "es", "ko", "tr")` | `code in TARGET_LANGUAGE_CODES` |
| `data/Settings.kt` | 24 | `require(value in listOf("en", "es", "ko", "tr"))` | `require(value in TARGET_LANGUAGE_CODES)` |
| `assets/lesson.schema.json` | — | schema قدیمی | کپی بایت‌به‌بایت (قرارداد ۱) |

`PackVerifier.kt:69` فقط برابری `targetLanguage` manifest با زبان کاتالوگ را چک می‌کند و تغییری نمی‌خواهد. `ReeTalkInstaller.kt:127` هم فقط برابری با `spec.language` را چک می‌کند.

### ۲. رابط کاربری

- **`ui/MainHeader.kt`**
  - خط 33 تا 38 (`songLanguages`) و 40 تا 45 (`languageName`) و 72 (`comingSoon`) را از `TARGET_LANGUAGES` بخوان (`comingSoon = !launched`).
  - شیت انتخاب با هفت ردیف باید اسکرول شود و در گوشی کوچک افقی بریده نشود.
- **`ui/SongDownloadScreen.kt:264-268`**: نام زبان را از `TARGET_LANGUAGES` بخوان.
- **`ui/Catalog.kt:358`**: ایموجی پرچم را از `emoji` بخوان. الان هر زبان ناشناخته 🇬🇧 می‌گیرد و این برای de/fr/ru غلط است.
- **`ui/CardSharing.kt:107-113`**: پرچم کارت اشتراک‌گذاری. الان برای زبان ناشناخته `0` است و کارت بی‌پرچم می‌ماند.
- **`ui/StarterDestination.kt:20-29`**: استارتر فقط برای `en`، `es` و `ko` محتوا دارد (`assets/starter.json`). **de/fr/ru را به استارتر اضافه نکن.**
  - فقط مطمئن شو اگر `targetLanguage` کاربر `de`، `fr` یا `ru` است، استارتر مثل امروز به `en` برمی‌گردد و کرش نمی‌کند.
  - تست پایتون `scripts/test_assets.py:703` و `:873` (فهرست `{'en','es','ko'}` استارتر) باید همان‌طور سبز بماند.
- **`ui/App.kt:375`** (`showDemoEntry = targetLanguage == "tr"`): تغییری نمی‌خواهد.
- **پرچم‌ها:** سه فایل تازه در `android/app/src/main/res/drawable-nodpi/` بساز: `flag_de_circle.png`، `flag_fr_circle.png` و `flag_ru_circle.png`.
  - مثل بقیه: PNG دایره‌ای RGBA، ‏192×192، پس‌زمینهٔ شفاف بیرون دایره.
  - طبق `docs/REFERENCE.md` از SVG مرجع رسمی پرچم ساخته شود، بدون وابستگی به ایموجی.
  - منبع و مجوز را مثل بقیهٔ دارایی‌ها ثبت کن (پرچم‌های ملی مالکیت عمومی دارند، ولی منبع SVG را بنویس).

### ۳. بازی کندو (`domain/HoneycombBoard.kt:68-73`)

حروف یدکی برای این سه زبان (حروف کوچک، بدون تکرار):

```kotlin
"de" -> "abcdefghijklmnopqrstuvwxyzäöüß"
"fr" -> "abcdefghijklmnopqrstuvwxyzàâæçéèêëîïôœùûüÿ"
"ru" -> "абвгдеёжзийклмнопрстуфхцчшщъыьэюя"
```

- `ß` در `uppercaseChar()` سطح کاراکتر تغییری نمی‌کند (`'ß'`). با منطق فعلی `uppercaseChar().lowercaseChar()` درست کار می‌کند. یک تست برایش بنویس.
- برای روسی کاراکترهای یدکی هرگز نباید لاتین باشند. یعنی fallback ‏`'À'..'ɏ'` (خط 75) برای `ru` اجرا نشود، چون الفبای روسی ۳۳ حرف دارد و کافی است. این را با تست ثابت کن.

### ۴. فونت (متن سیریلیک)

نتیجهٔ بررسی cmap فونت‌های فعلی `res/font/`:

| فونت | سیریلیک | `äöüß` | `àâçéèêëîïôœùûÿ` |
| --- | --- | --- | --- |
| `manrope.ttf`، `manrope_bold.ttf` | دارد | دارد | دارد |
| `vazirmatn*.ttf` | **ندارد** | دارد | دارد |

کل typography اپ (`ui/Theme.kt:75-84`) و کارت اشتراک‌گذاری (`ui/CardSharing.kt:243-244`) با Vazirmatn است. پس حروف روسی به فونت سیستم fallback می‌شوند: در یک سطر، حروف سیریلیک یک فونت دارند و اعداد و علائم یک فونت دیگر.

- **الزامی:** هیچ‌جا مربع خالی (tofu) نباشد: لیریک، کارت‌ها، جدول‌ها، سؤال‌ها، کتاب‌خوان داستان (`FontFamily.Serif`) و تصویر کارت اشتراکی که با `Canvas` کشیده می‌شود.
- **پیشنهاد:** متنِ زبان مقصد (لیریک، توکن، کارت واژه، جملهٔ داستان و پاسخ تایپی) را وقتی `targetLanguage == "ru"` است با Manrope بکش. رابط فارسی همان Vazirmatn بماند.
  - برای `CardSharing` می‌توانی از `Typeface.CustomFallbackBuilder` (API 29+) استفاده کنی: Vazirmatn با fallback به Manrope. روی API پایین‌تر fallback سیستم کافی است.

### ۵. چیزهایی که بررسی شدند و تغییری نمی‌خواهند

- **`media/Speech.kt`:** صدای TTS را بر اساس زبان locale پیدا می‌کند و اگر صدایی نصب نباشد `false` برمی‌گرداند. روی گوشی بدون صدای آلمانی/فرانسوی/روسی همان رفتار فعلیِ «صدا نیست» اجرا شود. کرش نکند.
- **`domain/Learning.kt:15`، `domain/LineLearning.kt:14` و `install/LessonValidation.kt:92` و `:147`:** lowercase با `Locale.forLanguageTag(locale)` برای این سه زبان درست است.
- **`ui/StorySync.kt:20`:** `BreakIterator` با locale درس کار می‌کند.
- **`domain/LyricLanguage.kt`:** هر کد دو یا سه حرفی را می‌پذیرد. `ui/LyricLine.kt:38-39` نام زبانِ سطر خارجی را از `Locale.getDisplayLanguage` می‌گیرد، پس «روسی» و «Russian» خودکار درست است.
- **ری‌تاک:** `assets/reetalk_catalog.json` فعلاً `en`، `es` و `tr` را فهرست می‌کند. افزودن de/fr/ru به کاتالوگ ری‌تاک **تصمیم محتوایی است، نه کد**. کد نصب ری‌تاک با تغییرات بالا آماده است.

### ۶. مستندات

- **`docs/reference/PACKAGE_V1.md:31`:** «`targetLanguage` در v1 فقط `en`، `es` یا `ko`…» را به این تغییر بده: «`targetLanguage` یکی از `en`، `es`، `ko`، `tr`، `de`، `fr`، `ru` (de/fr/ru از Studio 1.0.17 / Android 0.1.4)». مثال‌های locale را هم اضافه کن: `de-DE`، `fr-FR`، `ru-RU`. قاعدهٔ اسلاگ لاتین `lexemeId` و جدول آوانویسی بالا را کوتاه بنویس.
- **`docs/reference/README.md:46`** و **`docs/reference/ANDROID_AGENT.md:28`:** فهرست زبان‌ها را به‌روز کن.
- **`docs/UI_REFRESH.md:10`:** پرچم‌های تازه را ثبت کن.

---

## تست‌ها (`android/app/src/test/java/com/hydro/reedance/`)

- **`TargetLanguagesTest.kt` (تازه):**
  - کدها دقیقاً `en, tr, es, ko, de, fr, ru` هستند و یکتا.
  - `defaultLocale` هر زبان با الگوی `locale` schema جور است.
  - هر زبان پرچم غیرصفر و نام fa/en غیرخالی دارد.
  - `TARGET_LANGUAGE_CODES` با `$defs.language.enum` فایل `src/main/assets/lesson.schema.json` **برابر** است (به‌جز ترتیب). این تست جلوی جدا شدن دوبارهٔ این دو فهرست را می‌گیرد.
- **`PackInstallValidationTest.kt`:** برای هر کدام از de، fr و ru یک درس معتبر بساز (مثلاً از روی fixture فعلی با `targetLanguage`، `locale` و پیشوند `lexemeId` عوض‌شده و متن لیریک با الفبای خود زبان) و ثابت کن `LessonValidation` قبولش می‌کند. در مقابل، این‌ها رد شوند:
  - `lexemeId` سیریلیک (`ru:любовь`)،
  - پیشوند نامتناظر (`fr:` در آهنگ `de`)،
  - locale ‏`xx-RU`،
  - زبان ناشناخته (`it`).

  نمونهٔ آمادهٔ این درس‌ها در `tests/new-languages.test.ts` استودیو هست: `Один тихий шаг.`، `Je garde l'espoir vivant.`، `Ich halte Hoffnung wach.`.
- **schema:** SHA-256 فایل `src/main/assets/lesson.schema.json` برابر `19f7705b…6413a` باشد و فایل با `contracts/v1/lesson.schema.json` بایت‌به‌بایت یکی باشد.
- **`HoneycombBoardTest.kt`:**
  - برای `ru`، همهٔ خانه‌های یدکی سیریلیک‌اند.
  - برای `de`، `ß` و umlautها درست شمرده می‌شوند و تکراری نیستند.
  - برای `fr`، حروف اعراب‌دار تکراری نیستند.
- **تست تنظیمات:** ذخیره و بازخوانی `targetLanguage = "ru"` همان `ru` را برمی‌گرداند و به `en` برنمی‌گردد.
- **`androidTest/LayoutTest.kt`:** شیت انتخاب زبان هفت ردیف دارد. ردیف‌های `launched = false` غیرفعال‌اند. با بزرگ‌ترین اندازهٔ فونت هم ردیف آخر قابل اسکرول و دیدن است.
- **`scripts/test_assets.py`:** اگر جایی فهرست زبان‌ها یا هش schema را چک می‌کند، به‌روزش کن. تست‌های استارتر (`{'en','es','ko'}`) دست نخورند.
- **دستور:** `./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug` و `python3 scripts/test_assets.py`. همان چیزی که CI اجرا می‌کند.

---

## معیار پذیرش

- [ ] یک بستهٔ آهنگِ de، یک fr و یک ru ساخته‌شده با Studio 1.0.17 نصب می‌شود، باز می‌شود و همهٔ بخش‌هایش کار می‌کند: لیریک زمان‌دار، کارت‌ها، کارت صوتی، برگهٔ خط، داستان زمان‌دار، سؤال‌ها و بازی کندو.
- [ ] بسته‌های قبلی en/es/ko/tr دقیقاً مثل قبل نصب می‌شوند و رفتارشان عوض نشده است.
- [ ] متن روسی و حروف `ß`/`é`/`œ` همه‌جا، از جمله تصویر کارت اشتراکی، بدون tofu نمایش داده می‌شوند.
- [ ] پرچم و نام درست سه زبان در انتخاب‌گر زبان، کاتالوگ، صفحهٔ دانلود و کارت اشتراکی دیده می‌شود. هیچ‌جا پرچم انگلیس برای این زبان‌ها نمی‌آید.
- [ ] de/fr/ru در انتخاب‌گر زبان فعلاً «به‌زودی» هستند (`launched = false`). باز کردنشان فقط یک تغییر یک‌خطی در `TargetLanguages.kt` است.
- [ ] فهرست زبان‌ها فقط در `TargetLanguages.kt` و schema است و تستی برابری این دو را تضمین می‌کند. هیچ `listOf("en", "es", "ko", "tr")` دیگری در `src/main` نمانده است.
- [ ] تست‌ها، lint، assemble و `test_assets.py` سبزند. `versionName` برابر **0.1.4** و `versionCode` برابر **5** است. `PACKAGE_V1.md` به‌روز است.

## محدودیت‌ها

- هیچ فیلد تازه‌ای به قرارداد اضافه نکن. schema را دستی ویرایش نکن، فقط کپی کن. `idAliases` همچنان رد می‌شود.
- زبان رابط کاربری همان فارسی/انگلیسی می‌ماند. زبان مقصد ربطی به زبان رابط ندارد.
- محتوای استارتر برای de/fr/ru نساز. کاتالوگ ری‌تاک و کاتالوگ آهنگ‌ها را هم بدون دستور مدیر عوض نکن.
- کاورها و بقیهٔ رسانه‌ها همان رفتار فعلی را داشته باشند.
- **ترتیب انتشار:** اول APK ‏0.1.4 منتشر شود، بعد بسته‌های de/fr/ru. استودیو تا آن موقع روی این پروژه‌ها هشدار زرد نشان می‌دهد.
- کار را commit و push کن و خلاصهٔ تغییرات، نسخه و نتیجهٔ تست‌ها را گزارش بده.
