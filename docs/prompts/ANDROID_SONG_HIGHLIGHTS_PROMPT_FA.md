# پرامپت ایجنت اندروید: «مهم‌ها» در درس آهنگ (`highlights`)

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند.
> مسیرها و شماره‌خط‌ها از شاخهٔ `arena/52f06eda-reedance-android`، کامیت `ad28d2d` برداشته شده‌اند (نسخهٔ 0.1.5، versionCode 6). اگر شماره‌خط‌ها جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن.
> قرارداد مرجع در ریپوی استودیو (`khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`): `docs/interop/SONG_HIGHLIGHTS_FA.md` و `contracts/lesson-highlights.fragment.json`.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. هر درس آهنگ همهٔ لغات، گرامرها، اصطلاح‌ها و جمله‌هایش را آموزش می‌دهد. از Reedance Studio **1.0.26** به بعد، درس می‌تواند یک فیلد اختیاری **`highlights`** هم داشته باشد. این فیلد فهرستی **مرتب و کوتاه** از مهم‌ترین و کاربردی‌ترین موارد همان آهنگ است. هدفش این است که کاربری که انرژی خواندن کل درس را ندارد، **حداقل مهم‌ها را** یاد بگیرد.

کار تو در این نسخه (**0.1.6**):
1. اپ درسی را که `highlights` دارد **بپذیرد و درست اعتبارسنجی کند**. نسخهٔ 0.1.5 چنین درسی را رد می‌کند.
2. یک تجربهٔ ساده و سریع برای «فقط مهم‌ها» بسازد.
3. درس‌های قدیمی بدون این فیلد دقیقاً مثل قبل کار کنند.

---

## ۱. قرارداد داده

```json
"highlights": {
  "vocabulary": [
    { "lexemeId": "en:remember", "reasonFa": "از پرکاربردترین فعل‌های گفت‌وگوی روزمره", "reasonEn": "One of the most common everyday verbs" },
    { "lexemeId": "en:anyway" }
  ],
  "grammar":   [ { "grammarId": "present-perfect", "reasonFa": "…", "reasonEn": "…" } ],
  "idioms":    [ { "idiomId": "let-it-go" } ],
  "sentences": [ { "sentenceId": "how-are-you" } ]
}
```

- هر عضو فقط به **شناسهٔ** موردی اشاره می‌کند که از قبل در همان درس هست:
  - `vocabulary[].lexemeId`
  - `grammar[].id`
  - `idioms[].id`
  - `sentences[].id`
- **ترتیب هر فهرست همان ترتیب پیشنهادی یادگیری است.** همان را نشان بده و مرتب‌سازی دیگری انجام نده.
- `reasonFa` / `reasonEn` اختیاری‌اند (حداکثر ۲۵۶ کاراکتر). استودیو معمولاً هر دو را می‌فرستد. اگر فقط یکی بود، همان را در هر دو زبان رابط نشان بده.
- حداکثر تعداد: لغت ۱۲، و گرامر، اصطلاح و جمله هر کدام ۵. فهرستی که هست حداقل ۱ عضو دارد.
- هر چهار فهرست اختیاری‌اند، ولی اگر `highlights` هست، حداقل یکی از فهرست‌ها غیرخالی است.

---

## ۲. schema

`highlights` را دقیقاً با fragment زیر به **هر دو** نسخهٔ schema اضافه کن:
- `contracts/v1/lesson.schema.json`
- `android/app/src/main/assets/lesson.schema.json`

این دو فایل باید **بایت‌به‌بایت یکسان** بمانند؛ `scripts/test_assets.py` حدود خط 690 همین را بررسی می‌کند.

- کلیدهای `properties` در fragment را به `properties` ریشه اضافه کن. **`highlights` را به `required` اضافه نکن.**
- کلیدهای `$defs` در fragment را به `$defs` ریشه اضافه کن.
- همهٔ `$ref`ها محلی‌اند (`#/$defs/...`) و از تعریف‌های موجود (`lexemeId`، `id`، `shortText`) استفاده می‌کنند.
- فقط کلیدواژه‌هایی به کار رفته‌اند که `install/LessonValidation.kt` پشتیبانی می‌کند. `minProperties` و `dependentRequired` عمداً نیستند.
- `$comment` بالای fragment لازم نیست وارد schema شود.

<!-- highlights-fragment -->
```json
{
  "$comment": "Reedance lesson v1 extension: `highlights` (the most important items of a song). Merge `properties` into the root `properties` of lesson.schema.json and `$defs` into its `$defs`. Every `$ref` points at a local definition of lesson.schema.json (lexemeId, id, shortText) or at a definition in this fragment. Only keywords the Android evaluator supports are used (no minProperties, no dependentRequired): the rules that need cross references (ids exist, no duplicates, at least one list) are semantic checks in the studio and the app. Optional for every lesson; the studio writes it into lesson.json only when publishing highlights is enabled in its settings.",
  "properties": {
    "highlights": { "$ref": "#/$defs/highlights" }
  },
  "$defs": {
    "highlights": {
      "description": "Ordered selection of the most important, most reusable items of this song for a learner with little time. Every entry points at an item that exists in the same lesson; the list order is the recommended learning order.",
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "vocabulary": { "type": "array", "minItems": 1, "maxItems": 12, "items": { "$ref": "#/$defs/highlightWord" } },
        "grammar": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "$ref": "#/$defs/highlightGrammar" } },
        "idioms": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "$ref": "#/$defs/highlightIdiom" } },
        "sentences": { "type": "array", "minItems": 1, "maxItems": 5, "items": { "$ref": "#/$defs/highlightSentence" } }
      }
    },
    "highlightWord": {
      "type": "object",
      "additionalProperties": false,
      "required": ["lexemeId"],
      "properties": {
        "lexemeId": { "$ref": "#/$defs/lexemeId" },
        "reasonFa": { "$ref": "#/$defs/shortText" },
        "reasonEn": { "$ref": "#/$defs/shortText" }
      }
    },
    "highlightGrammar": {
      "type": "object",
      "additionalProperties": false,
      "required": ["grammarId"],
      "properties": {
        "grammarId": { "$ref": "#/$defs/id" },
        "reasonFa": { "$ref": "#/$defs/shortText" },
        "reasonEn": { "$ref": "#/$defs/shortText" }
      }
    },
    "highlightIdiom": {
      "type": "object",
      "additionalProperties": false,
      "required": ["idiomId"],
      "properties": {
        "idiomId": { "$ref": "#/$defs/id" },
        "reasonFa": { "$ref": "#/$defs/shortText" },
        "reasonEn": { "$ref": "#/$defs/shortText" }
      }
    },
    "highlightSentence": {
      "type": "object",
      "additionalProperties": false,
      "required": ["sentenceId"],
      "properties": {
        "sentenceId": { "$ref": "#/$defs/id" },
        "reasonFa": { "$ref": "#/$defs/shortText" },
        "reasonEn": { "$ref": "#/$defs/shortText" }
      }
    }
  }
}
```

---

## ۳. اعتبارسنجی معنایی (`install/LessonValidation.kt`، تابع `semantics`)

بعد از بررسی‌های موجود (مثلاً بعد از حلقهٔ `questions`، قبل از `}` آخر تابع)، این قوانین را اضافه کن. نمونهٔ پیشنهادی:

```kotlin
if(lesson.has("highlights")) {
    val highlights = lesson.obj("highlights")
    val targets = mapOf(
        "vocabulary" to ("lexemeId" to words.toSet()),
        "grammar" to ("grammarId" to lesson.a("grammar").map { it.s("id") }.toSet()),
        "idioms" to ("idiomId" to lesson.a("idioms").map { it.s("id") }.toSet()),
        "sentences" to ("sentenceId" to lesson.a("sentences").map { it.s("id") }.toSet()),
    )
    require(targets.keys.any { highlights.a(it).isNotEmpty() }) { "Empty highlights" }
    targets.forEach { (list, target) ->
        val (field, known) = target
        val refs = highlights.a(list).map { it.s(field) }
        require(refs.distinct().size == refs.size) { "Repeated $list highlight" }
        require(refs.all { it in known }) { "Unknown $list highlight" }
    }
}
```

- `words` همان فهرست `lexemeId`هایی است که تابع از قبل ساخته (خط حدود 96).
- درس بدون `highlights` باید دقیقاً مثل قبل پذیرفته شود.
- رد شدن درس یعنی نصب انجام نمی‌شود، مثل بقیهٔ قوانین سخت‌گیر فعلی. استودیو هرگز درس نامعتبر نمی‌فرستد، پس این مسیر فقط محافظ است.

---

## ۴. لایهٔ domain (فایل تازه، مثلاً `domain/LessonHighlights.kt`)

یک تابع خالص که `JsonObject` درس را به یک مدل آماده برای UI تبدیل کند:

```kotlin
internal data class HighlightItem(val type: String, val id: String, val card: JsonObject, val reasonFa: String, val reasonEn: String, val sourceIndex: Int)
internal data class LessonHighlights(val vocabulary: List<HighlightItem>, val grammar: List<HighlightItem>, val idioms: List<HighlightItem>, val sentences: List<HighlightItem>) {
    val isEmpty get() = vocabulary.isEmpty() && grammar.isEmpty() && idioms.isEmpty() && sentences.isEmpty()
    val lexemeIds: Set<String> get() = vocabulary.map { it.id }.toSet()
}
internal fun JsonObject.lessonHighlights(): LessonHighlights?
```

- **لغت‌ها** را از `teachingVocabulary()` (`domain/CardClips.kt` خط 39) پیدا کن، تا لغت‌های فقط-زبانِ-دیگر هیچ‌وقت نشان داده نشوند.
- **اصطلاح‌ها و جمله‌ها** را مثل `Song.kt` (حدود خط 249) با `foreignLyricIds()` فیلتر کن.
- ارجاعی که کارتش پیدا نشد را بی‌صدا کنار بگذار. اگر چیزی نماند، `null` برگردان.
- `sourceIndex` = جایگاه کارت در فهرست اصلی همان بخش (همان index که `access.limit(...)` با آن مقایسه می‌شود). بخش ۵-ج را ببین.
- ترتیب = ترتیب `highlights`.

---

## ۵. رابط کاربری

### الف. ورودی «مهم‌ها» در صفحهٔ آهنگ (الزامی)
وقتی `lessonHighlights()` غیر null است، یک دکمه یا کارت فشرده نزدیک `LessonTabs` (`ui/LessonTabs.kt` و `ui/Song.kt`) نشان بده. نمونه: «★ مهم‌ترین‌های این آهنگ · ۸ لغت · ۲ گرامر».
- با زدنش یک برگهٔ پایین (`ReedanceBottomSheet`) یا صفحهٔ کامل باز شود با بخش‌های «لغت‌ها»، «گرامر»، «اصطلاح‌ها» و «جمله‌ها»، به همان ترتیب قرارداد.
- هر مورد شماره‌اش (۱، ۲، …) و دلیلش (`tr(reasonFa, reasonEn)` با جایگزین زبان دیگر) را نشان دهد. با همان کامپوننت‌های موجود باز شود:
  - `WordLearningContent` برای لغت،
  - `LearningNote` برای گرامر،
  - `PhraseLearningContent` برای اصطلاح و جمله،
  - به‌همراه `SongCardAudio` («شنیدن در آهنگ») و `ShareableSaveAction`.
- برای درس بدون `highlights` هیچ چیزی نشان داده نشود.

### ب. فیلتر «فقط مهم‌ها» در تب‌ها (پیشنهادی)
در تب‌های «نکته‌ها»، «لغت‌ها» و «عبارت‌ها» (`Song.kt` حدود خط 229 تا 260) یک چیپ روشن/خاموش «فقط مهم‌ها» بگذار. وقتی روشن است:
- فقط موارد مهم، به ترتیب قرارداد و با دلیل، نشان داده شوند.
- جدول‌های `vocabularyTables` در این حالت پنهان شوند.

حالت چیپ را مثل بقیهٔ ترجیح‌ها (مثلاً الگوی `StoryReaderPrefs` / `DialoguePreferences`) نگه دار.

### ج. اشتراک و حالت پیش‌نمایش (الزامی)
محدودیت‌های `LessonAccess` (`domain/ContentAccess.kt`) **نباید دور زده شوند**.
- قفل بودن هر مورد در نمای «مهم‌ها» با **جایگاه اصلی‌اش** (`sourceIndex`) سنجیده شود، نه با جایگاهش در فهرست مهم‌ها:
  - `sourceIndex < access.limit("vocabulary")` ← باز
  - در غیر این صورت ← `LockedLessonItem` با همان رفتار فعلی (`subscriptionInfo = true`).
- برای گرامر، اصطلاح و جمله هم همین‌طور، با `limit` همان بخش.

### د. علامت در متن آهنگ (الزامی)
در `ui/LyricLine.kt` (حدود خط 49، حلقهٔ `tokens`)، توکنی که `lexemeId` آن در `lexemeIds` مهم‌هاست یک تأکید ملایم بگیرد:
- **فقط رنگ کافی نیست.** مثلاً زیرخط نقطه‌چین یا یک نقطهٔ کوچک هم بگذار تا برای کاربران کم‌بینا هم قابل تشخیص باشد.
- رنگ‌ها از `MaterialTheme` و هماهنگ با تم روشن و تیره باشند.
- با `contentDescription` / `stateDescription` مثل «واژهٔ مهم» برای TalkBack.
- روی سطرهای زبان دیگر هیچ علامتی نزن.

### ه. آزمون مهم‌ها (اختیاری، فاز بعد)
گزینهٔ «آزمون از مهم‌ها» سؤال‌هایی را انتخاب کند که دست‌کم یکی از این شرط‌ها را دارند:
- `relatedLexemeIds` یا `pairs[].lexemeId` آن‌ها در لغت‌های مهم است؛
- `lineId` آن‌ها در `lineIds` یکی از گرامرهای مهم است.

اگر کمتر از ۳ سؤال پیدا شد، این گزینه نشان داده نشود.

---

## ۶. تست‌ها

**Kotlin (`android/app/src/test/...`):**
- درس معتبر با `highlights` (هر چهار فهرست) نصب و اعتبارسنجی شود.
- این‌ها رد شوند:
  - ارجاع ناموجود (`lexemeId`، `grammarId`، `idiomId` یا `sentenceId`)؛
  - ارجاع تکراری؛
  - `highlights: {}`؛
  - فهرست خالی `[]` (schema)؛
  - کلید اضافه در عضو (schema)؛
  - ۱۳ لغت (schema).
- درس بدون `highlights` مثل قبل پذیرفته شود. تست‌های فعلی بدون تغییر سبز بمانند.
- `lessonHighlights()`:
  - ترتیب حفظ شود؛
  - لغت فقط-زبانِ-دیگر و اصطلاحِ سطر زبان دیگر حذف شوند؛
  - `sourceIndex` درست باشد؛
  - درس بدون فیلد `null` بدهد.

**`scripts/test_assets.py`:**
- برابری بایت‌به‌بایت دو نسخهٔ schema حفظ شود.
- یک fixture درس با `highlights` با `Draft202012Validator` در برابر `contracts/v1/lesson.schema.json` معتبر باشد، و نسخهٔ دارای کلید اضافه نامعتبر.
- assertion نسخه به 0.1.6 به‌روز شود.

CI فعلی ریپو از قبل قرمز است: مرحلهٔ `setup-android` و چند تست قدیمی `test_assets.py`. **این تغییر نباید شکست تازه‌ای اضافه کند.** فهرست شکست‌های `test_assets.py` قبل و بعد از تغییر را مقایسه کن و در گزارش بنویس.

---

## ۷. مستندات و انتشار

- `docs/STATUS.md`: بخش «مهم‌ها» (چه چیزی پشتیبانی می‌شود، کجای UI، رفتار پیش‌نمایش).
- `docs/interop/`: یک یادداشت کوتاه با لینک به قرارداد استودیو (`docs/interop/SONG_HIGHLIGHTS_FA.md` در ریپوی استودیو).
- `versionCode` به **7** و `versionName` به **0.1.6**.
- یادداشت انتشار: «درس آهنگ می‌تواند فهرست «مهم‌ها» داشته باشد: برگهٔ مهم‌ترین‌ها، علامت واژه‌های مهم در متن، فیلتر فقط مهم‌ها.»
- **مهم:** بعد از انتشار 0.1.6، به صاحب پروژه بگو در Reedance Studio گزینهٔ «تنظیمات ← خروجی ← انتشار «مهم‌ها» در بستهٔ آهنگ» را روشن کند. تا آن موقع استودیو این فیلد را در `lesson.json` نمی‌نویسد.
