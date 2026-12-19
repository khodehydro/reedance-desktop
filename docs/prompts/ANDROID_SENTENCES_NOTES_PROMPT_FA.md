# پرامپت ایجنت اندروید: «جمله‌ها و اصطلاحات» یک فهرست، گرامر فقط گرامر، «نکته‌ها»ی جدا، و زبان‌های آموزشی (Studio 1.0.75)

> **راهنما برای صاحب پروژه:** این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند.
> بازبینی شاخهٔ `arena/52f06eda-reedance-android` در کامیت `5d0f3f7` نشان داد که اپ هنوز فهرست `idioms` را می‌خواند (۵۱ جا در ۱۸ فایل)، `notes` درس آهنگ را نمی‌شناسد و چند برچسب تب با محتوایش نمی‌خواند (§۷). **اپ امروز بسته‌های Studio 1.0.74 را رد می‌کند**، چون `sentences[].kind` و `notes` در schema آن نیستند. تا این کار انجام نشده، بستهٔ 1.0.74 منتشر نمی‌شود.
> **تازه (1.0.75):** بخش ۴ کار زبان‌های آموزشی (`lang-XX.json`) را هم دارد — سقف ZIP و انتخاب زبان و برگشت به پایه. این کار باید قبل از اولین بستهٔ دارای زبان روی اپ باشد؛ بسته‌های بدون زبان دست‌نخورده‌اند.
> **تازه (1.0.76): حذف کامل بخش داستان + ویس تک‌تیکی.** داستان (کلید `story`، فایل `story.mp3`/`.story.txt`، صفحهٔ «داستان»، سؤال «درک داستان») از قرارداد، استودیو و بسته حذف شده؛ ویس‌ها به **یک تیک برای همهٔ باکس‌ها** تبدیل شده (`voices.audio`، فایل واحد). جزئیات در §۱ بند ۸.

---

## شروع پرامپت

### ۱. نقش و هدف

تو ایجنت اندروید **Reedance** هستی. از Studio **1.0.74** ساختار بخش‌های آموزشی هر سه نوع محتوا (آهنگ، ری‌تاک، ری‌ویو) عوض شده است:

1. **«جمله‌ها و اصطلاحات» یک فهرست است: `sentences`.** فهرست `idioms` **حذف شد.** هر مورد یک `kind` الزامی دارد:

   | `kind` | برچسب فارسی | English |
   |---|---|---|
   | `sentence` | جملهٔ کاربردی | Useful sentence |
   | `idiom` | اصطلاح | Idiom |
   | `expression` | عبارت ثابت | Expression |
   | `phrasalVerb` | فعل عبارتی | Phrasal verb |
   | `slang` | عامیانه | Slang |

   فیلدهای اختیاری تازه: `literalFa`/`literalEn` (معنای کلمه‌به‌کلمه، وقتی با معنای واقعی فرق دارد) و `tone`. سقف آهنگ: ۱ تا ۷۰۰ مورد.

2. **گرامر فقط گرامر است** (`grammar`، بدون تغییر شکل).

3. **`notes` فهرست تازهٔ «نکته‌ها»ست** (۰ تا ۲۰۰ در آهنگ): چیزهایی که گرامر نیستند. شکل: `{ id, kind, titleFa, titleEn?, bodyFa, bodyEn?, lineIds? }`. `lineIds` (۱ تا ۵۰) سطرهایی است که نکته توضیح می‌دهد؛ نکتهٔ بی‌`lineIds` دربارهٔ کل آهنگ است و فقط در تب «نکته‌ها»ی درس می‌آید.

   | `kind` | برچسب فارسی | English |
   |---|---|---|
   | `culture` | نکتهٔ فرهنگی | Culture |
   | `background` | پیش‌زمینه | Background |
   | `colloquial` | محاوره و شکسته | Colloquial |
   | `pronunciation` | تلفظ | Pronunciation |
   | `usage` | کاربرد واقعی | Usage |
   | `mistake` | اشتباه رایج فارسی‌زبان‌ها | Common mistake |
   | `humor` | شوخی و طعنه | Humor |
   | `listening` | شنیدن (وصل‌گویی، حذف) | Listening |

   > استودیو نکتهٔ `background` تازه نمی‌سازد (نکته‌ها فقط آموزشی‌اند و دربارهٔ خواننده یا آهنگ نیستند)، ولی schema آن را دارد و بسته‌های قدیمی ممکن است داشته باشند. اپ باید آن را بپذیرد و با همین برچسب نشان دهد؛ در فیلتر یا شمارش نوع‌ها، اگر شمارش صفر است، آن را پنهان کن.

4. **«مهم‌ها»:** `highlights.idioms` (`idiomId`) حذف شد؛ اصطلاح‌ها با `sentenceId` در `highlights.sentences` (سقف **۸**، قبلاً ۵) می‌آیند. سقف لغت ۱۲ و گرامر ۵ بدون تغییر.

5. **ویس‌ها:** `voices.boxes[].links.idiomIds` حذف شد؛ `noteIds` تازه (≤ ۴، به `notes[].id`). `sentenceIds` حالا اصطلاح‌ها را هم دارد.

6. **ری‌تاک:** `learning.phrases` ← `learning.sentences` (با `kind`) و `learning.notes` تازه: `{ id, kind, title {fa, en}, body {fa, en}, evidenceTurnIds? }`.

7. **ری‌ویو:** در هر کارت `idioms` ← `sentences` (۰ تا ۱۰، شکل `sentence` درس آهنگ). `notes` کارت همان هشت `kind` را دارد (`background` تازه است)، `titleEn` اختیاری اضافه شد و `lineIds` **اختیاری** شد (نکتهٔ بی‌`lineIds` دربارهٔ کل صحنه است). در `censorLog[].removed`، `idioms` ← `sentences`.

8. **داستان حذف شد و ویس‌ها یک تیک شد (Studio 1.0.76).**
   - **داستان:** `lesson.story`، `story.mp3`، `<song-stem>.story.txt` و سؤال‌های `skillEn: "Story comprehension"` دیگر وجود ندارند. صفحه/تب «داستان» و هر مسیر کد که story می‌خواند حذف شود؛ به درسِ قدیمیِ دارای `story` برخورد کنی، کلید را نادیده بگیر (پارسر ناشناخته را رد نکند — بستهٔ تازه اصلاً کلید را ندارد).
   - **ویس‌ها (یک تیک برای همهٔ باکس‌ها):** `lesson.voices.audio = { path, mimeType, durationMs, sha256 }` یک فایل واحد (`voice.mp3`) دارد؛ `boxes[].audio`، `voice-v-N` و `durations` حذف شده‌اند. `boxes` فقط `{ id, titleFa, focus, noteFa, checks }` (+ فیلدهای اختیاری قبلی مثل `lineIds`/`links`) است. پخش صدا: **یک پلیر ویس بالای باکس‌ها**؛ «متوجه شدم» هر باکس سؤال‌های همان باکس را باز می‌کند؛ دیگر خبری از سینک/برش ویس نیست.
   - سقف ورودی ZIP: درس + صوت + کاور + **یک** `voice` + تا ۱۰ زبان (`lang-XX.json`) = حداکثر ۱۴ ورودی واقعی با سقف سخت ۲۰. نام‌های `story.mp3`، `voice-v-*.mp3` و `language-XX.json` نامعتبرند.

هیچ بستهٔ 1.0.74 منتشر نشده و بسته‌های قدیمی باید دوباره ساخته شوند. پس **شکل قدیمی را کامل پاک کن**: کد سازگاری برای `idioms`، `idiomId`، `idiomIds` یا `phrases`، `story`، `boxes[].audio` یا `voice-v-*` نگه ندار.

### ۲. منابع (اول کامل بخوان)

ریپوی `https://github.com/khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`:

1. `contracts/lesson.schema.json` (`$defs/sentence`، `sentenceKind`، `note`، `noteKind`)، `contracts/lesson-highlights.fragment.json`، `contracts/lesson-voices.fragment.json`.
2. `contracts/reeview.schema.json` و `contracts/reeview.android.schema.json` (نسخهٔ تک‌فایلی برای asset اپ).
3. `docs/interop/LINE_LEARNING_SHEET_FA.md`: برگهٔ «یادگیری این خط» با چهار زبانه. پیاده‌سازی مرجع: `src/shared/lineLearning.ts`.
4. `docs/interop/SONG_HIGHLIGHTS_FA.md`، `docs/interop/SONG_VOICES_FA.md`، `docs/interop/CARD_AUDIO_AND_LINE_LANGUAGE.md`.
5. `docs/interop/REEVIEW_ANDROID_FA.md` (§۴.۲ جدول `kind`ها، §۹.۲ `reeViewCardLesson`، §۹.۳ نشان‌ها، §۱۰.۵ تب‌های کارت).
6. `docs/interop/CATALOG_JSON_FA.md` (بخش «جمله‌ها و نکته‌ها به تفکیک نوع»).
7. برچسب‌ها و ترتیب `kind`ها: `SENTENCE_KIND_LABELS` و `NOTE_KIND_LABELS` در `src/shared/types.ts`. **همان برچسب‌ها را عیناً به کار ببر.**
8. `docs/interop/TEACHING_LANGUAGES_FA.md`: قرارداد زبان‌های آموزشی (بخش ۴ این پرامپت خلاصهٔ آن است).
9. فیکسچرها: `contracts/fixtures/` (همه از نو ساخته شده‌اند).

**قدم اول:** `contracts/*.json`، `docs/interop/*` و `contracts/fixtures/**` را از دسکتاپ دوباره کپی کن:
- `app/src/main/assets/lesson.schema.json` ← `contracts/lesson.schema.json` (با fragmentهایی که اپ امروز در آن ادغام کرده است: highlights، voices، practice، release).
- `app/src/main/assets/reeview.schema.json` ← `contracts/reeview.android.schema.json`.
- بردار قرارداد `contracts/fixtures/v000001.rdpack` و `keys.test.json` **با هم** (nonce بسته عوض شده است)، `android-packs/` (۱۵ بسته، ۳۱ مورد)، `android-packs/reeview/` (۸ بسته، ۱۳ مورد)، `access-packs/`، `media-offload/index.json` و `catalog/`. فیکسچر قدیمی نگه ندار.

### ۳. داده و اعتبارسنجی

| فایل | تغییر |
|---|---|
| `install/LessonValidation.kt` (L292، L295، L342) | بخش‌های ارجاع سطر: `lyrics`، `grammar`، `sentences`، `notes`، `questions` (بدون `idioms`). `sentences[].lineId` و `notes[].lineIds` نباید به سطر زبان دیگر اشاره کنند. ارجاع «مهم‌ها»: فقط `vocabulary`/`lexemeId`، `grammar`/`grammarId`، `sentences`/`sentenceId`. `id`های `notes` یکتا. |
| `install/VoiceValidation.kt` (L34، L49، L55) | `idiomIds` ← `noteIds` (برچسب «نکته»، به `notes[].id`)؛ شمارش پیوندها: `lexemeIds`، `grammarIds`، `sentenceIds`، `noteIds`. |
| `install/ReeViewValidation.kt` (L83، L87) | `card.a("sentences")` به‌جای `idioms`؛ شناسه‌های یکتا در `grammar`، `sentences`، `notes`، `questions`؛ `notes[].lineIds` اختیاری. |
| `domain/LessonHighlights.kt` | کلاس فقط `vocabulary`، `grammar`، `sentences`. `phrases` و `idioms` را حذف کن. سقف `sentences` = ۸. |
| `domain/SongVoices.kt` (L32، L70) | `VoiceLinks(lexemeIds, grammarIds, sentenceIds, noteIds)`. |
| `domain/ReeViewLessons.kt` (L14، L23، L34) | دقیقاً مثل §۹.۲ سند: `listOf("vocabulary", "grammar", "sentences", "notes", "questions")`. |
| `domain/EssentialWords.kt` (L71) و `ui/EssentialWords.kt` (L529، L546) | درس‌های «واژه‌های ضروری» هم شکل درس آهنگ‌اند: اگر `idioms` می‌سازند، به `sentences` با `kind: "idiom"` ببر؛ عنوان «اصطلاح‌ها و الگوهای کاربردی» ← «جمله‌ها و اصطلاحات». |
| `data/LibraryContentLoader.kt` (L53، L69، L85) | نوع‌های کتابخانه: `vocabulary`، `grammar`، `sentences`، `notes` (آهنگ) و `grammar`، `sentences`، `reeview-note` (ری‌ویو). |
| `data/AppModel.kt` (L1050) | توضیح و شمارش: `idioms` ← `notes`. |
| `ui/SentencePractice.kt` (L64) | `lesson.a("sentences")` به‌تنهایی (اصطلاح‌ها داخلش‌اند). |

**نشان‌ها (bookmarks):** `itemType` جدید `"notes"` برای نکتهٔ آهنگ (کلید `id` نکته) و `"sentences"` برای همهٔ جمله‌ها و اصطلاحات. نشان‌های قدیمی `"idioms"` را **پاک کن** (هیچ نسخه‌ای منتشر نشده)؛ مهاجرت لازم نیست. در ری‌ویو `"idioms"` ← `"sentences"` با همان کلید `card:item`.

### ۴. زبان‌های آموزشی (`lang-XX.json`، Studio 1.0.75)

قرارداد کامل: `docs/interop/TEACHING_LANGUAGES_FA.md`. خلاصهٔ کار روی اپ:

- **ZIP:** سقف ورودی‌های بستهٔ آهنگ **۲۰** است (درس + صوت + کاور + **یک** `voice.<ext>` + تا ۱۰ زبان = حداکثر ۱۴ ورودی واقعی؛ story و `voice-v-*` حذف‌شده‌اند). ورودی‌های `lang-XX.json` (الگوی `^[a-z]{2,3}$`، ریشهٔ ZIP بدون `/`) را بشناس و بخوان؛ هر نام ناشناخته‌ای را همچنان رد کن (`language-tr.json`، `lang-tr.JSON` غلط‌اند).
- **خواندن درس:** اگر زبان آموزشی کاربر `X` باشد و `lang-X.json` داخل بسته باشد، **همان فایل** را به‌جای `lesson.json` با همان schema و parser پارس کن (درس کامل، نه ادغام فیلدبه‌فیلد). `songId` و `targetLanguage` و `locale`اش باید با `lesson.json` یکی باشند؛ `release.contentVersionCode` هم با نسخهٔ بسته. اگر فایل زبان خراب یا ناهماهنگ بود، **بی‌صدا به `lesson.json` برگرد** و در دیباگ ثبت کن؛ هرگز بسته را رد نکن.
- **انتخاب زبان در تنظیمات اپ:** فارسی (پیش‌فرض ← `*Fa`ِ پایه) | English (← `*En`ِ پایه) | زبان‌های موجود در بسته (← فایل `lang-XX.json`، اسلات‌های `*Fa` آن). زبانی که فایل ندارد به `*En`ِ پایه برمی‌گردد.
- **ترتیب اجرا:** این کار و سقف ۲۰ باید **قبل از اولین بستهٔ دارای زبان** روی اپ باشد؛ بسته‌های بدون زبان برای اپ قدیمی دقیقاً همان بسته‌های قبلی‌اند.
- **تست:** بستهٔ دارای `lang-tr.json` باز و ترکی نمایش داده شود؛ بستهٔ بدون فایل زبان به فارسی/انگلیسی برگردد؛ فایل زبانِ خراب برگشت بی‌صدا داشته باشد؛ `lang-tr.JSON` رد شود؛ و بستهٔ پرحجم (۱۱ تا ۲۰ ورودی) با سقف تازه باز شود.

### ۵. برگهٔ «یادگیری این خط» (آهنگ)

- `domain/LineLearning.kt`: `LineLearning(grammar, notes, sentences, words)`.
  - `notes` = هر نکته‌ای که `lineIds` آن شامل id خط است (بدون تطبیق متن).
  - `sentences` = `lesson.a("sentences")` با همان قاعدهٔ فعلی (`lineId` یا متنِ برابر با خط).
- `ui/LineLearningSheet.kt` (L20): **چهار زبانه** به این ترتیب: «گرامر» | «نکته‌ها» | «جمله‌ها و اصطلاحات» | «لغات». برگه روی اولین زبانهٔ غیرخالی باز می‌شود (گرامر ← نکته‌ها ← جمله‌ها ← لغات). رنگ هر زبانه رنگ تب خودش در صفحهٔ درس باشد (امروز زبانهٔ گرامر `TabTint.Notes` و زبانهٔ «نکات» `TabTint.Phrases` است).
- کارت جمله: برچسب `kind` (جدول §۱) بالای کارت؛ اگر `literalFa` هست، یک خط «کلمه‌به‌کلمه: …» زیر معنی. کارت نکته: برچسب `kind`، `titleFa`، `bodyFa` (و نسخهٔ انگلیسی طبق زبان آموزش).
- پیام زبانهٔ خالی همان پیام فعلی.

### ۶. صفحهٔ درس آهنگ، ری‌تاک و ری‌ویو

**آهنگ** (`ui/LessonTabs.kt` L45–L47، `ui/Song.kt` L414–L423):
- تب‌ها: «لیریک» | «گرامر» | «نکته‌ها» | «لغت‌ها» | «جمله‌ها و اصطلاحات» | «ویس‌ها» (اگر هست) | «آزمون». تب «نکته‌ها» فقط وقتی درس `notes` دارد.
- تب «جمله‌ها و اصطلاحات»: یک فهرست به ترتیب آرایه، با چیپ‌های فیلتر نوع («همه» + هر `kind` که در درس هست، با شمارنده). سربرگ‌های جدای «اصطلاحات» و «جمله‌های کاربردی» حذف.
- تب «نکته‌ها»: نکته‌ها به ترتیب آرایه، با برچسب `kind` و چیپ «▶ شنیدن در آهنگ» برای نکته‌ای که `lineIds` دارد (همان پخش کارت گرامر).
- «مهم‌ها» (`ui/SongHighlights.kt` L53، L203): بخش «جمله‌ها و اصطلاحات» به‌جای «اصطلاح‌ها»؛ شمارش خلاصه «N جمله و اصطلاح».

**ری‌تاک:** صفحهٔ یادگیری مکالمه شش بخش: چت، لغات، گرامر، جمله‌ها و اصطلاحات، نکته‌ها، سؤال (اگر ری‌تاک در اپ هست؛ اگر نیست، فقط پارسر و schema).

**ری‌ویو** (`ui/ReeViewCard.kt`):
- تب‌های کارت (L91–L94، L294، L305، L479): «جمله‌ها» | «کلمه‌به‌کلمه» | «واژگان» | «گرامر» | «جمله‌ها و اصطلاحات» | «نکته‌ها» | «تمرین». تب `TabNotes` مشترک «گرامر و نکته‌ها» را به سه تب جدا بشکن؛ تب خالی پنهان (جز «جمله‌ها» و «کلمه‌به‌کلمه»).
- برگهٔ هر جمله (`ReeViewLineSheet`، L878): چهار زبانه مثل آهنگ (گرامر | نکته‌ها | جمله‌ها و اصطلاحات | لغت‌ها). امروز زبانهٔ «نکته‌ها» اصطلاح‌ها را هم نشان می‌دهد (L271).
- نکتهٔ بی‌`lineIds` بدون چیپ «جملهٔ N».

**کتابخانه و مجموعه‌ها** (`domain/LearningCollection.kt` L15–L18، `ui/Library.kt` L84، `ui/HomeSavedPreview.kt` L31، `ui/LibraryBookmarkCard.kt` L21، L164): مجموعه‌ها و تب‌ها «گرامر»، «نکته‌ها» و «جمله‌ها و اصطلاحات» جدا؛ `Phrases`/«اصطلاح‌ها» حذف و در `Sentences` ادغام.

### ۷. برچسب‌های غلط امروز (همه را درست کن)

| جا | امروز | محتوای واقعی | درست |
|---|---|---|---|
| `ui/LessonTabs.kt` L45 | «نکته‌ها / Notes» | کارت‌های `grammar` | «گرامر / Grammar» (و تب تازهٔ «نکته‌ها» برای `notes`) |
| `ui/LessonTabs.kt` L47 | «عبارت‌ها / Phrases» | `idioms` + `sentences` | «جمله‌ها و اصطلاحات / Sentences & expressions» |
| `ui/LineLearningSheet.kt` L20 | «نکات / Notes» | `idioms` + `sentences` | زبانهٔ «جمله‌ها و اصطلاحات» + زبانهٔ تازهٔ «نکته‌ها» |
| `ui/LineLearningSheet.kt` L36، L39 | زبانهٔ گرامر با رنگ `TabTint.Notes` | گرامر | رنگ تب گرامر |
| `ui/ReeViewCard.kt` L305 | «گرامر و نکته‌ها» | گرامر + اصطلاح + نکته | سه تب جدا |
| `ui/ReeViewCard.kt` L878 | «نکته‌ها» در برگهٔ جمله | اصطلاح + نکته | «نکته‌ها» و «جمله‌ها و اصطلاحات» جدا |
| `domain/LearningCollection.kt` L15 | «گرامر و نکته‌ها / Grammar & tips» | `grammar` | «گرامر / Grammar» |
| `domain/LearningCollection.kt` L18 | «اصطلاح‌ها / Idioms» | `idioms` | حذف؛ در «جمله‌ها و اصطلاحات» |
| `ui/Library.kt` L84، `ui/HomeSavedPreview.kt` L31 | «نکته‌ها» | نشان‌های گرامر | «گرامر» + «نکته‌ها» جدا |
| `ui/SongDownloadScreen.kt` L508 | «نکته / Notes» | `grammarCount` | «گرامر / Grammar» |
| `ui/SongDownloadScreen.kt` L509–L510 | «اصطلاحات و جملات» = `idiomCount + sentenceCount` | — | «جمله‌ها و اصطلاحات» = شمار `sentences`؛ ردیف تازهٔ «نکته‌ها» = شمار `notes` (از کاتالوگ: `counts.sentences.total` و `counts.notes.total`؛ اگر رکورد کاتالوگ آن را ندارد «—») |
| `ui/Song.kt` L415، L423 | «اصطلاحات / Expressions» | `idioms` | حذف؛ یک فهرست با فیلتر نوع |
| `ui/SongHighlights.kt` L203 | «اصطلاح‌ها / Expressions» | `highlights.idioms` | «جمله‌ها و اصطلاحات» |
| `ui/SettingsFaq.kt` L80 | «نکته‌ها نکته‌های خط‌ها … عبارت‌ها اصطلاحات و جمله‌ها» | — | متن تازه با تب‌های §۶ |

### ۸. تست‌ها

- `LineLearningTest`: چهار زبانه؛ ترتیب باز شدن گرامر ← نکته‌ها ← جمله‌ها ← لغات؛ نکته با `lineIds` فقط در همان خط‌ها؛ نکتهٔ بی‌`lineIds` در هیچ برگه‌ای؛ سطر زبان دیگر خالی.
- `LessonHighlightsTest`: `highlights.sentences` تا ۸؛ درس با `highlights.idioms` رد می‌شود.
- `SongVoicesValidationTest` / `SongVoicesPackTest`: `noteIds` به نکتهٔ ناموجود رد؛ `idiomIds` رد (کلید ناشناخته)؛ درس با `boxes[].audio` یا مسیر `voice-v-*` رد شود؛ درس با `voices.audio` (یک فایل `voice.mp3`) پذیرفته و پخش شود؛ درس با `story` بدون خطا باز شود ولی هیچ صفحهٔ داستان نسازد.
- `ReeViewLessonsTest`، `ReeViewValidationTest`، `ReeViewPackTest`: بسته‌های `android-packs/reeview/index.json` همه همان نتیجهٔ اعلام‌شده را بدهند؛ کارت با `idioms` رد.
- تست اعتبارسنجی درس: هر ۳۱ مورد `android-packs/index.json` و ۱۱ مورد `access-packs/index.json` همان نتیجهٔ اعلام‌شده؛ بردار `v000001.rdpack` با `keys.test.json` باز شود و `lesson.json` آن در schema قبول شود.
- `grep -rn '"idioms"\|idiomId\|idiomIds\|"phrases"' app/src` بعد از کار **هیچ** نتیجه‌ای ندهد (جز `kind == "idiom"`).

### ۹. معیار پذیرش

- [ ] `./gradlew testDebugUnitTest` سبز.
- [ ] بستهٔ آهنگ، ری‌تاک و ری‌ویوی 1.0.74 (فیکسچرها) نصب و باز می‌شوند؛ بستهٔ قدیمی با `idioms` رد می‌شود.
- [ ] برچسب‌های جدول §۷ همه درست‌اند و برچسب‌های `kind` عیناً همان `src/shared/types.ts` دسکتاپ‌اند.
- [ ] برگهٔ هر خط آهنگ و برگهٔ هر جملهٔ ری‌ویو چهار زبانه دارند.
- [ ] زبان‌های آموزشی (§۴): سقف ۲۰ ورودی، خواندن `lang-XX.json` به‌جای درس، برگشت بی‌صدا به پایه، و رد نام‌های ناهنجار.
- [ ] **داستان و ویس تک‌تیکی (1.0.76):** هیچ صفحه/تب «داستانی» در اپ نیست؛ `story.mp3` و `voice-v-*` در هیچ بسته‌ای خوانده نمی‌شوند؛ ویس باکس‌ها از یک فایل `voices.audio` با یک پلیر بالای باکس‌ها پخش می‌شود و «متوجه شدم» سؤال‌های همان باکس را باز می‌کند.
- [ ] گزارش کوتاه: فایل‌های عوض‌شده، تست‌های تازه، و هر جایی که نتوانستی دقیقاً مثل سند پیاده کنی.

کار را روی شاخه‌ای که تسک به تو داده است انجام بده، کامیت و پوش کن.
