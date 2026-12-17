# پرامپت ایجنت اندروید: حذف کامل «کلاس آهنگ» (Studio 1.0.67، بخش D)

> **راهنمای استفاده برای صاحب پروژه:** این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند.
> بازبینی شاخهٔ `arena/52f06eda-reedance-android` در کامیت `09e540f` نشان داد که **بخش D هنوز پیاده نشده است.** دلیلش این است که نسخهٔ `docs/interop/ANDROID_PACKS_HANDOFF_FA.md` در ریپوی اندروید (کامیت `06c0410`) قدیمی‌تر از Studio 1.0.67 است و بخش D را ندارد. بخش‌های A تا C قبلاً بازبینی و تأیید شده‌اند و کامیت‌های بعدی (CI، crash report، ارقام فارسی Setup، کاورها) به آن‌ها آسیبی نزده‌اند.

---

## شروع پرامپت

### ۱. نقش و هدف

تو ایجنت اندروید **Reedance** هستی. از Reedance Studio **1.0.67** «کلاس آهنگ» (تختهٔ متحرک، دو صدای `class-teacher` / `class-model`، فصل‌ها، قدم‌ها، بانک و گزارش) **دیگر وجود ندارد.** آموزش صوتی هر آهنگ فقط **ویس‌ها** (`voices`) و سؤال‌های داخل باکس‌هاست.

هیچ اپ یا بسته‌ای منتشر نشده است، پس کلاس را **کامل پاک کن.** هیچ کد سازگاری، پرچم، حالت «اگر بسته کلاس داشت» یا مهاجرت نگه ندار. رفتار ویس‌ها نباید عوض شود.

### ۲. منابع (اول کامل بخوان)

ریپوی `https://github.com/khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`:

1. `docs/interop/ANDROID_PACKS_HANDOFF_FA.md` ← **بخش D** (تصمیم‌های D-1 تا D-6، جدول فایل‌ها D2 و پذیرش D3). این پرامپت همان بخش را با شماره‌خط‌های امروز ریپوی تو کامل می‌کند.
2. `docs/interop/SONG_VOICES_FA.md` ← قرارداد ویس‌ها (بدون کلاس).
3. `src/shared/voiceAnswer.ts` ← مرجع ارزیابی جواب سؤال‌های ویس (`evaluateVoiceAnswer`، `normalizeVoiceAnswer`، `shuffleNotIdentity`).
4. `contracts/lesson.schema.json` + `contracts/lesson-*.fragment.json` ← schema درس بدون کلاس.

**قدم اول:** همهٔ `docs/interop/*` را از دسکتاپ دوباره کپی کن. `docs/interop/SONG_CLASS_FA.md` در دسکتاپ نیست، پس در اندروید هم **حذف** می‌شود.

### ۳. جاهایی که کلاس هنوز هست (کامیت `09e540f`)

مسیرها نسبت به `android/app/src/main/java/com/hydro/reedance/` هستند، مگر خلافش نوشته شده باشد.

| فایل : خط | چه چیزی هست | کار |
|---|---|---|
| `domain/SongClass.kt` (کل فایل؛ `lesson.obj("class")` در خط ۱۴۸–۱۴۹) | مدل کلاس و نوع‌های سؤال (`ClassCheck`، `ClassAnswer`، `ClassGrade`، `ClassOption`، `MatchPair`، `OrderChunk`، `ClassLyric`، …) | نوع‌هایی که ویس لازم دارد → `domain/VoiceChecks.kt` با نام ویس (D-5)؛ بقیه و خود فایل حذف |
| `domain/ClassEngine.kt` (کل فایل) | موتور، `ClassPlan`، تایمینگ، `replayPlan`، `gradeClassCheck`، `normalizeClassAnswer` | `gradeClassCheck` → `gradeVoiceCheck`، `normalizeClassAnswer` → `normalizeVoiceAnswer` در `VoiceChecks.kt`؛ فایل حذف |
| `domain/ClassCardText.kt` (کل فایل) | `CLASS_TRUE_FA`، `CLASS_FALSE_FA`، `CLASS_DONT_KNOW_FA`، `classFillBlank`، `classCorrectAnswerText`، `classGivenAnswerText` | هر چه کارت ویس استفاده می‌کند با نام ویس منتقل؛ فایل حذف |
| `domain/SongVoices.kt:11–12، 41–46، 76–87، 101، 305` | `VoiceCheck.check: ClassCheck`، `VoiceCheck.step: ClassStep.Check`، سازنده‌های `ClassCheck.*`، `voiceResult(grade: ClassGrade)`، `lyricLineRange(lines: List<ClassLyric>…)` | به نوع‌های ویس وصل شود؛ `step` حذف؛ هیچ نام `Class…` نماند |
| `ui/VoiceQuestionCard.kt:44–46، 151` | `import …ClassAnswer/ClassCheck/ClassGrade`؛ امضای `VoiceQuestionCard(…, check: ClassCheck, …)` | با `VoiceCheckType`/`VoiceAnswer`/`VoiceGrade` |
| `install/VoiceValidation.kt:5، 29` | `normalizeClassAnswer` | `normalizeVoiceAnswer` |
| `install/ClassValidation.kt` (کل فایل) و `install/LessonValidation.kt:349` | قاعده‌های S1–S16 و L1–L3 و فراخوانی `ClassValidation.validate(lesson)` | فایل و فراخوانی حذف |
| `install/StrictPackZip.kt:26–30` | توضیح «the song class pair» و سقف `count in 2..12` | سقف بستهٔ آهنگ **۲..۱۰** (lesson، audio، cover، story، voice-v-1..6) |
| `install/StrictPackZip.kt:41` | `require(nameLength in 1..17) // "class-teacher.mp3" is the longest name` | سقف طول نام با بلندترین نام مجاز امروز (`voice-v-6.mp3` یا `lesson.json`/`reeview.json`) |
| `install/StrictPackZip.kt:55–56` | نام‌های `class-teacher.*` / `class-model.*` با سقف ۲۴۰ MB | حذف؛ این نام‌ها ورودی ناشناخته‌اند و بسته رد می‌شود (D-2) |
| `install/StrictPackZip.kt:128–131` | قاعدهٔ «هر دو صدای کلاس یا هیچ‌کدام» | حذف |
| `install/PackInstaller.kt:268` | `listOf("audio", "cover", "storyAudio", "classTeacher", "classModel")` | `classTeacher` و `classModel` حذف |
| `install/PackInstaller.kt:494` | بررسی mime، magic، هش و مدت صدای کلاس (L3) | حذف |
| `install/PackMedia.kt:5، 8، 11` | `audioTracks = setOf("storyAudio", "classTeacher", "classModel", "voice")` و توضیح «song class L3» | `classTeacher`/`classModel` و توضیح حذف |
| `domain/MediaOffload.kt:17، 34، 72–73، 94` | `MediaGroup.CLASS("class", "صوت کلاس", …)`، `classLesson`، دو `add(MediaGroup.CLASS, …)` | حذف؛ پنج گروه می‌ماند: `song`، `story`، `voices`، `dialogue`، `clips` (D-3) |
| `data/LocalContentRepository.kt:122–129` | `classAudioFiles` | حذف |
| `data/AppModel.kt:1199–1201` | `classAudio(lesson)` | حذف |
| `data/AppModel.kt:1212–1216` | `recordClassMisses` (لغت سؤال غلط کلاس → جعبهٔ مرور) | حذف. اگر ویس‌ها همین را لازم دارند، با نام ویس (`recordVoiceMisses`) و فقط طبق `SONG_VOICES_FA.md` |
| `data/ClassProgressStore.kt` (کل فایل؛ SharedPreferences `song_class_p…` در خط ۱۵) | پیشرفت کلاس | حذف (D-6؛ مهاجرت لازم نیست) |
| `ui/ClassScreen.kt`، `ui/ClassBoard.kt`، `ui/ClassAudioPlayer.kt`، `ui/ClassQuestionCard.kt` | صفحه، تخته، پخش‌کننده و کارت سؤال کلاس | حذف؛ تکهٔ لازم کارت ویس به `VoiceQuestionCard.kt` منتقل شود |
| `ui/ClassBoard.kt:70` + `res/font/patrick_hand.ttf` + `assets/fonts-provenance.json:40` (`classBoard`) | فونت دست‌نویس تخته | فونت و ردیف provenance حذف (فقط تخته از آن استفاده می‌کند) |
| `ui/App.kt:154، 161، 166، 169، 190، 252، 302، 491–493، 573` | مسیر `"song-class"` در مجموعه‌ها، بازگشت، `model.pause()`، قفل پریمیوم، insets، `SongClassScreen` و `{ navigate("song-class") }` | همه حذف |
| `ui/Song.kt:89–97، 263، 300` | `hasClass`، `classNeedsAudio`، `openClass` و `onClass = openClass` | حذف، همراه پارامتر `onClass` و دکمه‌اش |
| `domain/BidiText.kt:97` | توضیح با ارجاع به `SONG_CLASS_FA.md` | ارجاع به `SONG_VOICES_FA.md` یا حذف توضیح |
| `android/app/src/main/assets/lesson.schema.json:194، 2885` و `$defs` با پیشوند `class…` (`classStep`، `classChapter`، `classBoardOp`، …) و `media.classTeacher`/`media.classModel` (خط ۴۵۲–۵۰۰) | schema با کلاس | دوباره از schema ادغام‌شدهٔ دسکتاپ ساخته شود، **بدون** قطعهٔ کلاس؛ همین برای `contracts/v1/lesson.schema.json` |
| `contracts/v1/fragments/lesson-class.fragment.json`، `contracts/v1/fixtures/class.lesson.json`، `contracts/v1/fixtures/class-quiet-step.rddraft.json`، `scripts/merge_class_fragment.py` | قطعه، نمونه‌ها و اسکریپت ادغام کلاس | حذف؛ `scripts/test_assets.py` و `contracts/v1/README.md` به‌روز |
| `contracts/v1/fixtures/media-offload/index.json` (۴ بار `"class"`) | گروه `class` | دوباره از دسکتاپ کپی شود |
| `docs/STATUS.md:19` | بند «کلاس آهنگ در Android 0.1.8» | حذف؛ یک بند کوتاه: «کلاس آهنگ از Studio 1.0.67 حذف شد؛ ویس‌ها جایش را گرفته‌اند» |
| `docs/interop/SONG_CLASS_FA.md` | سند کلاس | حذف (قدم اول بخش ۲) |
| تست‌ها: `test/…/ClassEngineTest.kt`، `ClassCardTextTest.kt`، `SongClassPackTest.kt`، `SongClassValidationTest.kt`، `androidTest/…/ClassQuestionCardTest.kt`؛ ارجاع‌ها در `PackMediaTest.kt` | تست‌های کلاس | حذف؛ تست‌های لازم ارزیابی جواب (هر ۶ نوع، «نمی‌دونم»، نرمال‌سازی) → `VoiceChecksTest.kt` |

### ۴. تست تازه (الزامی)

1. `lesson.json` دارای کلید ریشهٔ `class` → نصب **رد** می‌شود (schema با `additionalProperties: false`)، با پیام خطای schema.
2. ZIP آهنگ با ورودی `class-teacher.mp3` → `StrictPackZip` رد می‌کند (نام ناشناخته).
3. ZIP آهنگ با ۱۱ ورودی → رد می‌شود؛ با ۱۰ ورودی (lesson، audio، cover، story، voice-v-1..6) → پذیرفته می‌شود.
4. `MediaGroup.entries` دقیقاً پنج گروه است و `offlineFeatures` فیلد `classLesson` ندارد.

### ۵. پذیرش

- این دستور در ریشهٔ ریپو **خروجی خالی** دارد:
  ```bash
  grep -rniE "SongClass|ClassEngine|ClassCheck|ClassAnswer|ClassGrade|ClassStep|ClassLyric|ClassOption|ClassCardText|ClassProgress|ClassBoard|ClassScreen|ClassAudio|ClassQuestion|ClassValidation|classLesson|classTeacher|classModel|class-teacher|class-model|song-class|song_class|MediaGroup.CLASS|SONG_CLASS|patrick_hand|normalizeClassAnswer|gradeClassCheck|recordClassMisses" android contracts scripts docs
  ```
- همهٔ تست‌های واحد و `scripts/test_assets.py` سبزند؛ build و lint در CI پاس می‌شوند.
- رفتار ویس‌ها دقیقاً مثل قبل است: سؤال بعد از تمام شدن صدای باکس یا «متوجه شدم»؛ جواب درست → تشویق؛ جواب غلط → بازپخش همان قسمت مرتبط و **سؤال تکرار نمی‌شود.**
- صفحهٔ آهنگ هیچ دکمه، کاشی، پیام یا اشاره‌ای به کلاس ندارد.
- بسته‌های آهنگی که Studio 1.0.67 به بعد می‌سازد (بدون کلاس) نصب و اجرا می‌شوند.

### ۶. کامیت و گزارش

- روی شاخهٔ فعلی کار کن؛ شاخهٔ دیگری نساز.
- پیشنهاد پیام کامیت: `Remove the song class completely (Studio 1.0.67, handoff §D); voice checks use their own Voice* types`.
- در گزارش آخر: فهرست فایل‌های حذف‌شده، فایل‌های تغییرکرده، نام‌های تازهٔ D-5، خروجی دستور grep بالا (خالی) و نتیجهٔ تست‌ها.
