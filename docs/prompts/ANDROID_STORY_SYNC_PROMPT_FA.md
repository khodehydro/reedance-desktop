# پرامپت ایجنت اندروید: سینک خط‌به‌خط داستان با صوت روایت

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند. همهٔ مسیرها، نام فایل‌ها و قواعد داخلش دقیق است. لازم نیست چیزی را حدس بزند.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. Reedance Studio (ویندوز) از نسخهٔ **1.0.15** برای هر سطر داستان آهنگ، زمان روایت را صادر می‌کند. کار تو این است که اپ اندروید:

1. این دو فیلد جدید را **بپذیرد و اعتبارسنجی کند** (الان رد می‌شوند و پکیج نصب نمی‌شود).
2. در کتاب‌خوان داستان (`StoryReader`)، هنگام پخش صوت روایت، **سطر در حال خواندن را برجسته کند**.
3. **صفحه را خودش ورق بزند** وقتی روایت به سطری در صفحهٔ بعد می‌رسد.
4. با **زدن روی هر سطر**، پخش را به شروع همان سطر ببرد.
5. پکیج‌های قدیمی (داستان بدون زمان یا بدون صوت) **دقیقاً مثل الان** کار کنند.

نسخهٔ پیشنهادی: **0.1.3** (`versionCode = 4`). نسخهٔ فعلی 0.1.2 با `versionCode = 3` است.

## مرجع‌ها

- قرارداد کامل: `khodehydro/reedance-desktop`، شاخهٔ `arena/0bd4efcc-reedance-desktop`، فایل `docs/interop/STORY_AUDIO_SYNC_FA.md`.
- schemaی Studio: `contracts/lesson.schema.json`، بخش `$defs/storyLine`.
- اعتبارسنج مرجع: `src/main/validation.ts`، تابع `validateStoryTiming`.
- قاعدهٔ صدور زمان: `src/main/lesson.ts`، تابع `storyLineTimes`.
- منطق مرجع هایلایت و ورق‌زدن: `src/shared/storyTiming.ts` و کامپوننت `StoryReaderSim` در `src/renderer/components/PreviewTab.tsx`.
- تست‌های مرجع: `tests/story-sync.test.ts`.

## قرارداد (عیناً پیاده کن)

دو فیلد **اختیاری** به `$defs/storyLine` اضافه می‌شود. `schemaVersion` همان `1` می‌ماند:

```json
"startMs": { "type": "integer", "minimum": 0 },
"endMs": { "type": "integer", "minimum": 1 }
```

**قواعد معنایی** (بعد از schema و در `LessonValidation.semantics`). اگر هر کدام نقض شود، نصب با `IllegalArgumentException` رد می‌شود:

1. اگر `media.storyAudio` **نیست**، هیچ سطر داستانی نباید `startMs` یا `endMs` داشته باشد.
2. اگر `media.storyAudio` **هست** و حتی یک سطر داستان زمان دارد:
   - **همهٔ** سطرهای همهٔ صفحه‌ها باید هر دو فیلد را داشته باشند؛
   - صفحهٔ رشته‌ای (string) هم مجاز نیست.
3. اگر صوت هست ولی هیچ سطری زمان ندارد، پکیج مجاز است: پکیج قدیمی است و پخش پیوسته می‌ماند.
4. ترتیب خواندن یعنی صفحه‌ها به ترتیب، و درون هر صفحه سطرها به ترتیب. در این ترتیب:
   - `startMs` اکیداً صعودی است؛
   - `startMs < storyAudio.durationMs`؛
   - `startMs < endMs ≤ storyAudio.durationMs`؛
   - `endMs ≤ startMs` سطر بعدی. سکوت بین سطرها مجاز است.

**مرز صفحه معنا ندارد.** زمان به سطر وابسته است. اپ خودش صفحه‌ها را بر اساس اندازهٔ صفحه‌نمایش دوباره صفحه‌بندی می‌کند (`storyPageStarts`).

## فایل‌هایی که باید عوض شوند

1. **`contracts/v1/lesson.schema.json`** و **`android/app/src/main/assets/lesson.schema.json`:** دو فیلد بالا را به `$defs/storyLine` اضافه کن. این دو فایل باید یکسان بمانند. اگر تستی هم‌خوانی‌شان را چک می‌کند، سبز بماند.
2. **`android/app/src/main/java/com/hydro/reedance/install/LessonValidation.kt`:** قواعد معنایی ۱ تا ۴ را در `semantics()` اضافه کن. پیام‌ها کوتاه و انگلیسی باشند، مثل بقیه.
3. **`android/app/src/main/java/com/hydro/reedance/ui/SongStory.kt`:**
   - **مدل:** به `StoryLine` فیلدهای `val startMs: Int? = null, val endMs: Int? = null` را اضافه کن.
   - **خواندن:** در `lessonStory()`، برای صفحه‌های object مقدار `line.get("startMs")` و `line.get("endMs")` را بخوان (اگر عدد نبود، `null`). سطرهای `storyProse` (صفحهٔ رشته‌ای) همیشه بدون زمان‌اند.
   - **`StoryReader`:**
     - `val synced = hasAudio && lines.isNotEmpty() && lines.all { it.startMs != null && it.endMs != null }`.
     - **سطر فعال:** اندیس سطری که `startMs ≤ position < endMs` است، وگرنه `-1` (در سکوت بین سطرها هیچ سطری فعال نیست). `position` همین الان هر ۱۰۰ میلی‌ثانیه از `currentPosition` به‌روز می‌شود. اگر لازم شد، فقط هنگام پخش فاصله را به حدود ۵۰ میلی‌ثانیه کم کن.
     - این تابع را خالص و قابل تست بنویس، مثلاً `internal fun activeStoryLine(lines: List<StoryLine>, positionMs: Int): Int`.
   - **هایلایت:** اندیس سطر فعال را به `StoryPageText` بده تا سطر فعال پس‌زمینهٔ ملایم بگیرد، با رنگ تأکید و شفافیت ۱۵ تا ۲۰ درصد.
     - رنگ متن عوض نشود تا هر سه کاغذ (سفید، کاهی، تیره) خوانا بمانند.
     - انیمیشن کوتاه باشد (حدود ۱۸۰ میلی‌ثانیه). با `LocalReducedMotion` بدون انیمیشن باشد.
   - **ورق‌زدن خودکار:**
     - وقتی `playing && synced` و سطر فعال بیرون از صفحهٔ فعلی است، صفحهٔ هدف را پیدا کن: `pageStarts.indexOfLast { it <= active }`.
     - اگر کاربر در حال کشیدن صفحه نیست (`!pager.isScrollInProgress`)، به آن صفحه برو: `animateScrollToPage`، یا با `LocalReducedMotion` بدون انیمیشن با `scrollToPage`.
     - `readingAnchor` را هم به‌روز کن تا تغییر اندازهٔ فونت یا چرخش صفحه سطر فعال را گم نکند.
     - اگر کاربر دستی صفحه را عوض کرد، ورق‌زدن خودکار با رسیدن **سطر بعدی** دوباره فعال شود. یعنی فقط با تغییر سطر فعال واکنش بده، نه در هر tick.
   - **زدن روی سطر:** فقط وقتی `synced` است، هر سطر قابل کلیک باشد (`Modifier.clickable` با `Role.Button` و برچسب TalkBack «پخش از این سطر» / "Play from this line"):
     - اگر `player` آماده است: `seekTo(startMs)`، `position = startMs`، و اگر پخش متوقف است `play`.
     - اگر هنوز آماده نیست: درخواست پخش بده و بعد از `prepare` اول `seekTo(startMs)` کن. مثلاً یک `pendingSeek` نگه دار.
   - **بدون همگام‌سازی** (`synced == false`) هیچ‌چیز عوض نمی‌شود: پخش پیوسته، بدون هایلایت و بدون کلیک روی سطر.
4. **سرعت پخش:** با `PlaybackParams` زمان‌ها همچنان درست‌اند، چون `currentPosition` زمان رسانه است. چیزی لازم نیست؛ فقط در تست دستی چک کن.
5. **`docs/reference/PACKAGE_V1.md`:** جملهٔ «Studio … برای سطرهای داستان timecode صادر نمی‌کند …» را با قرارداد جدید جایگزین کن: «از Studio 1.0.15 / Android 0.1.3 هر سطر داستان با `media.storyAudio`، `startMs`/`endMs` دارد (همه یا هیچ) …». بقیهٔ قواعد بالا را هم کوتاه آنجا بنویس.

## تست‌ها (`android/app/src/test/java/com/hydro/reedance/`)

- **`PackInstallValidationTest.kt`:**
  - پکیج با صوت داستان و زمان کامل → قبول.
  - زمان بدون `storyAudio` → رد.
  - یک سطر بدون زمان → رد.
  - شروع نزولی → رد.
  - `endMs` بزرگ‌تر از شروع سطر بعد → رد.
  - `endMs > durationMs` → رد.
  - پکیج قدیمی بدون زمان → قبول.
- **تست جدید `StorySyncTest.kt`:**
  - `activeStoryLine` در شروع دقیق، وسط، پایان (انحصاری) و سکوت بین سطرها.
  - `lessonStory` فیلدها را می‌خواند و برای صفحهٔ رشته‌ای `null` می‌دهد.
  - انتخاب صفحهٔ هدف از روی `pageStarts`.
- **`StoryPaginationTest.kt`:** باید سبز بماند.
- **دستور:** `./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug`. همان دستوری که CI اجرا می‌کند.

## معیار پذیرش

- [ ] پکیج داستانِ زمان‌دار Studio 1.0.15 نصب می‌شود. پکیج قدیمی همچنان نصب می‌شود و رفتارش عوض نشده.
- [ ] هنگام پخش روایت، سطر فعال برجسته است و هم‌زمان با صدا جلو می‌رود. در سکوت بین سطرها هایلایت برداشته می‌شود.
- [ ] صفحه هنگام رسیدن روایت به صفحهٔ بعد خودش ورق می‌خورد، با هر اندازهٔ فونت و در حالت افقی و عمودی.
- [ ] زدن روی هر سطر پخش را از شروع همان سطر ادامه می‌دهد، حتی اگر پخش هنوز شروع نشده باشد.
- [ ] سرعت‌های ۰٫۷۵، ۱، ۱٫۲۵ و ۱٫۵ برابر همگامی را به هم نمی‌زنند.
- [ ] «کاهش حرکت» رعایت می‌شود. TalkBack برچسب «پخش از این سطر» را می‌خواند.
- [ ] تست‌ها، lint و assemble سبزند. `versionName` 0.1.3 و `versionCode` 4 است. `PACKAGE_V1.md` به‌روز است.

## محدودیت‌ها

- فقط داستانِ آهنگ‌ها. ری‌تاک و لیریک آهنگ دست نخورند.
- هیچ فیلد دیگری به قرارداد اضافه نکن. `idAliases` همچنان رد می‌شود.
- کاورها و بقیهٔ رسانه‌ها همان رفتار فعلی را داشته باشند.
- کار را commit و push کن و خلاصهٔ تغییرات و نسخه را گزارش بده.
