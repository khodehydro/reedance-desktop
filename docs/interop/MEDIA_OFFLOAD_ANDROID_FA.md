# حذف صوت بسته برای آزاد کردن حافظه، و برگرداندن آن با دانلود دوباره: راهنمای کامل اندروید

> از Studio 1.0.60 · مرجع اجرایی: `src/shared/packMedia.ts` و `decideUpdate` در `src/main/packCheck.ts` · فیکسچرها: `contracts/fixtures/media-offload/index.json`
> همهٔ فایل‌های مرجع در ریپوی دسکتاپ `khodehydro/reedance-desktop` هستند (جدول §۲).
> پیش‌نیاز: [`PREMIUM_ACCESS_ANDROID_FA.md`](PREMIUM_ACCESS_ANDROID_FA.md) (کلید محتوا، `ContentAccessStore` و قاعدهٔ اشتراک از آن‌جا می‌آیند).

بسته‌ها دانلودی‌اند و روی گوشی می‌مانند. بیشتر حجم هر بسته صوت (یا ویدئو) است و محتوای آموزشی فقط چند ده تا چند صد کیلوبایت است. این سند می‌گوید چطور:

1. کاربر **صوت یک بسته** را پاک کند تا حافظه آزاد شود، در حالی که **محتوای آموزشی همان بسته** (متن، ترجمه، کلمه‌به‌کلمه، واژه‌ها، گرامر، اصطلاح‌ها، سؤال‌ها، داستان، یادداشت‌های ویس، کارت‌های مرور، نشان‌ها و پیشرفت) سر جایش بماند و قابل استفاده باشد.
2. هر وقت دوباره صوت را خواست، **همان بسته** را دوباره دانلود کند و **فقط فایل‌های پاک‌شده** برگردند. هیچ چیز دیگری عوض نمی‌شود: واژه‌های نشان‌دار، جعبهٔ لایتنر، موعد مرورها، نتیجهٔ سؤال‌ها، پیشرفت کلاس، ویس‌ها و کارت‌های ReeView همان می‌مانند، چون فایل محتوا (`lesson.json` و…) اصلاً جایگزین نمی‌شود.

همهٔ قاعده‌ها نهایی‌اند و با فیکسچرهای واقعی (§۱۲) سنجیده می‌شوند. اگر چیزی در کد اندروید با این سند نخواند، اول §۱۱ (حالت‌های مرزی) را ببین. حدس نزن.

## فهرست

- [۰. خلاصه در ده خط](#۰-خلاصه-در-ده-خط)
- [۱. تصمیم‌های قطعی](#۱-تصمیمهای-قطعی)
- [۲. فایل‌های مرجع](#۲-فایلهای-مرجع)
- [۳. چه چیزی پاک‌شدنی است](#۳-چه-چیزی-پاکشدنی-است)
- [۴. وضعیت ذخیره‌شده: `MediaOffloadStore`](#۴-وضعیت-ذخیرهشده-mediaoffloadstore)
- [۵. پاک کردن صوت](#۵-پاک-کردن-صوت)
- [۶. بارگذاری بستهٔ بدون صوت](#۶-بارگذاری-بستهٔ-بدون-صوت)
- [۷. برگرداندن با دانلود دوباره](#۷-برگرداندن-با-دانلود-دوباره)
- [۸. رابط کاربری](#۸-رابط-کاربری)
- [۹. چه چیزی بدون صوت کار می‌کند](#۹-چه-چیزی-بدون-صوت-کار-میکند)
- [۱۰. اشتراک و دسترسی](#۱۰-اشتراک-و-دسترسی)
- [۱۱. حالت‌های مرزی](#۱۱-حالتهای-مرزی)
- [۱۲. تست‌ها و فیکسچرها](#۱۲-تستها-و-فیکسچرها)
- [۱۳. فهرست تغییر فایل‌ها](#۱۳-فهرست-تغییر-فایلها)
- [۱۴. چک‌لیست نهایی](#۱۴-چکلیست-نهایی)
- [۱۵. پرامپت آماده برای ایجنت اندروید](#۱۵-پرامپت-آماده-برای-ایجنت-اندروید)

---

## ۰. خلاصه در ده خط

1. **قالب بسته عوض نمی‌شود.** هر فایل صوت/ویدئو همین الان یک ورودی جدا در ZIP است و `sha256` آن در فایل محتوا نوشته شده است. پس اپ می‌داند کدام فایل‌ها پاک‌شدنی‌اند و هر فایل برگشتی را با چه هشی بسنجد.
2. پاک‌شدنی‌ها در شش گروه‌اند: `song` (صوت آهنگ)، `story`، `class`، `voices` (برای آهنگ)، `dialogue` (ری‌تاک) و `clips` (ReeView). فایل محتوا و کاور **هرگز** پاک نمی‌شوند.
3. پاک کردن یعنی حذف همان فایل‌ها از پوشهٔ نصب فعال، و ثبت گروه‌های حذف‌شده در `filesDir/media_offload.json`. پوشهٔ فعال، رکورد نصب، نسخه و هش بسته **دست نمی‌خورند**.
4. پایگاه Room، پیشرفت، لایتنر، نشان‌ها و نتیجه‌ها **دست نمی‌خورند**. هیچ مهاجرتی لازم نیست.
5. بارگذارهای نصب (آهنگ، ری‌تاک، ReeView) فایل رسانهٔ پاک‌شده را «نصب خراب» حساب نمی‌کنند. محتوا با رسانهٔ `null` بارگذاری می‌شود.
6. صفحه‌ها از `offlineFeatures` می‌خوانند که چه چیزی کار می‌کند: متن همیشه، پخش و دکمه‌های «شنیدن» فقط با صوت، کلاس فقط با صوت کلاس و صوت آهنگ.
7. دکمهٔ «دانلود صوت»: `decideUpdate(catalog, installed + mediaRemoved)`. اگر همان نسخه و همان هش است → `restore-media`. اگر نسخهٔ بالاتر هست → به‌روزرسانی عادی (نسخهٔ تازه با صوت کامل).
8. `restore-media`: همان بسته دانلود می‌شود. هش کل فایل باید با هش ثبت‌شدهٔ نصب برابر باشد. بعد در پوشهٔ موقت باز می‌شود و **فقط** فایل‌های پاک‌شده، هر کدام با هش اعلام‌شده در فایل محتوای نصب‌شده، به پوشهٔ فعال برمی‌گردند. فایل محتوا جایگزین نمی‌شود.
9. پاک کردن همیشه مجاز است، حتی برای بستهٔ پریمیومِ قفل. برگرداندن یک دانلود است و قاعدهٔ دانلود پریمیوم را دارد (اشتراک فعال).
10. صفحهٔ «مدیریت حافظه» همهٔ بسته‌ها را با حجم «می‌ماند / قابل پاک کردن» نشان می‌دهد و پاک کردن گروهی دارد.

---

## ۱. تصمیم‌های قطعی

| # | تصمیم | دلیل |
|---|---|---|
| M1 | قالب بسته و schemaها عوض نمی‌شوند. نسخهٔ تازهٔ اپ همهٔ بسته‌های قبلی را هم پشتیبانی می‌کند. | همهٔ اطلاعات لازم (نام ورودی و `sha256` هر رسانه) همین الان در فایل محتواست. |
| M2 | فایل محتوا (`lesson.json`، `dialogue.json`، `reeview.json`) و کاور (`cover.*`) هرگز پاک نمی‌شوند. | محتوای آموزشی و نمایش کتابخانه به آن‌ها بسته است و حجمشان ناچیز است. |
| M3 | واحد پاک کردن «گروه» است (§۳). دکمهٔ اصلی همهٔ گروه‌های پاک‌شدنی بسته را با هم پاک می‌کند. در برگه می‌شود تیک گروه‌ها را برداشت. | کاربر معمولاً می‌خواهد بیشترین حافظه آزاد شود. انتخاب گروهی برای کسی است که مثلاً فقط ویس‌ها را می‌خواهد نگه دارد. |
| M4 | برگرداندن همیشه **همهٔ** گروه‌های پاک‌شده را با هم برمی‌گرداند. | به هر حال کل بسته دانلود می‌شود. برگرداندن جزئی فقط پیچیدگی اضافه می‌کند. |
| M5 | برگرداندن فقط از **همان بسته** است: همان نسخه و همان `sha256` کل فایل. فایل محتوای نصب‌شده عیناً می‌ماند و هر فایل برگشتی با هش اعلام‌شده در آن سنجیده می‌شود. | خواستهٔ محصول: «چون داده‌ها همان قبلی‌اند، چیزی دستخوش تغییر نشود». |
| M6 | اگر کاتالوگ نسخهٔ بالاتری دارد، «دانلود صوت» یک **به‌روزرسانی عادی** است (کل بستهٔ تازه با صوت کامل). صوت نسخهٔ N هرگز کنار متن نسخهٔ N−1 گذاشته نمی‌شود. | زمان سطرها، کلاس و ویس‌ها به صوت همان نسخه بسته‌اند. ترکیب دو نسخه هماهنگی را خراب می‌کند. پیشرفت در به‌روزرسانی عادی هم طبق قاعدهٔ فعلی حفظ می‌شود (کلیدها شناسه‌محورند). |
| M7 | نسخهٔ پایین‌تر یا همان نسخه با هش دیگر رد می‌شود؛ محتوای نصب‌شده بدون صوت می‌ماند. | همان قاعدهٔ بدون بازگشت و ناهمخوانی (`PackVersions`). |
| M8 | Room، `PracticeProgressStore`، پیشرفت کلاس، `VoicesProgressStore`، پیشرفت ReeView، لایتنر، نشان‌ها و `QuizResult` هیچ تغییری نمی‌کنند. | داده‌های کاربر به شناسهٔ محتوا (`songId` و…) و شناسهٔ آیتم (`lexemeId` و…) بسته‌اند و فایل محتوا عوض نمی‌شود. |
| M9 | وضعیت حذف در یک فایل JSON جدا (`filesDir/media_offload.json`) نگه داشته می‌شود، نه در Room و نه در رکورد `.state` نصب‌کننده‌ها. | بدون مهاجرت، یکسان برای سه نوع محتوا، و رکورد نصب (`version`، `sha256`، `highestSeen`) دست‌نخورده می‌ماند. |
| M10 | ترتیب حذف «اول ثبت، بعد پاک کردن فایل» و ترتیب برگرداندن «اول فایل، بعد پاک کردن ثبت» است، و در هر شروع اپ یک بار هماهنگ‌سازی می‌شود (§۴.۳). | هر قطع شدنی (بسته شدن اپ، خاموشی گوشی) به حالتی سالم و قابل‌فهم ختم می‌شود. |
| M11 | پاک کردن همیشه مجاز است، حتی برای بستهٔ پریمیومِ قفل. برگرداندن یک دانلود است و همان قاعدهٔ دانلود را دارد. | حافظه مال کاربر است. دانلود پریمیوم بدون اشتراک ممنوع است (سند پریمیوم §۴.۵). |
| M12 | اپ هیچ‌وقت خودکار صوت را پاک نمی‌کند. فقط وقتی حافظهٔ گوشی کم است **پیشنهاد** می‌دهد (§۸.۵). | حذف بی‌اجازه یعنی کاربر آفلاین ناگهان صوت ندارد. |

---

## ۲. فایل‌های مرجع

| فایل در ریپوی دسکتاپ | چیست | در اندروید |
|---|---|---|
| `src/shared/packMedia.ts` | `removableMedia`، `mediaGroupsOf`، `offlineFeatures`، `planMediaRestore`، `packStorage` | خط به خط به `install/PackMedia.kt` برگردان (§۳، §۷، §۹) |
| `src/main/packCheck.ts` → `decideUpdate` | حالت تازهٔ `restore-media` (وقتی `installed.mediaRemoved`) | به `PackVersions.state` اضافه شود (§۷.۱) |
| `contracts/fixtures/media-offload/index.json` | ۶ بستهٔ واقعی با فهرست ورودی‌های ماندنی و پاک‌شدنی و حجمشان، ۲ درس (کلاس و ویس)، ۹ حالت `decideUpdate`، ۸ حالت برگرداندن و ۸ حالت قابلیت | `src/test/resources/media-offload/index.json` (§۱۲) |
| `contracts/fixtures/android-packs/` (`song/`، `reetalk/`، `reeview/`) | خود بسته‌هایی که `index.json` به آن‌ها اشاره می‌کند | اگر از قبل در `src/test/resources/` هستند، همان‌ها |
| `contracts/fixtures/class.lesson.json`، `contracts/fixtures/voices.lesson.json` | درس دارای کلاس و ویس | همان |
| `src/main/mediaOffloadFixtures.ts` | سازندهٔ `index.json` از بسته‌های بالا (`npm run fixture:media`) | فقط مرجع |

---

## ۳. چه چیزی پاک‌شدنی است

### ۳.۱ جدول

| نوع | گروه | ورودی ZIP | از کجای فایل محتوا (`path` و `sha256`) |
|---|---|---|---|
| آهنگ | `song` | `audio.mp3` / `audio.m4a` / `audio.wav` | `media.audio` |
| آهنگ | `story` | `story.*` | `media.storyAudio` (اختیاری) |
| آهنگ | `class` | `class-teacher.*` و `class-model.*` | `media.classTeacher` و `media.classModel` (اختیاری، با هم) |
| آهنگ | `voices` | `voice-v-1.*` … `voice-v-6.*` | `voices.boxes[].audio` (اختیاری) |
| ری‌تاک | `dialogue` | `audio.*` | `media.audio` |
| ReeView | `clips` | `clip-c-1.mp4` … `clip-c-N.mp4` | `cards[].clip` |
| همه | — (هرگز) | فایل محتوا و `cover.*` | — |

ترتیب خروجی `removableMedia` همین ترتیب جدول است و در ReeView ترتیب کارت‌ها. گروه‌هایی که در یک بسته نیستند در برگه نشان داده نمی‌شوند (`mediaGroupsOf`).

حجم معمول: صوت آهنگ چند مگابایت، `lesson.json` چند ده تا چند صد کیلوبایت. کلاس و ویس‌ها هر کدام چند مگابایت. ReeView تا ۳۵ کلیپ و معمولاً ده‌ها مگابایت، در برابر `reeview.json` زیر یک مگابایت. در فیکسچرها (بسته‌های کوچک آزمایشی): آهنگ ۱۴٫۸ KB می‌ماند و ۶۴ KB پاک‌شدنی است؛ ReeView ۳۶٫۵ KB می‌ماند و ۲۰۴ KB پاک‌شدنی است.

### ۳.۲ Kotlin

```kotlin
enum class MediaGroup(val id: String, val fa: String, val en: String) {
    SONG("song", "صوت آهنگ", "Song audio"),
    STORY("story", "صوت داستان", "Story narration"),
    CLASS("class", "صوت کلاس", "Class audio"),
    VOICES("voices", "ویس‌های مدرس", "Teacher voices"),
    DIALOGUE("dialogue", "صوت دیالوگ", "Dialogue audio"),
    CLIPS("clips", "ویدئوی کارت‌ها", "Card videos");
    companion object { fun of(id: String) = entries.firstOrNull { it.id == id } }
}

enum class PackKind(val contentEntry: String) { SONG("lesson.json"), REETALK("dialogue.json"), REEVIEW("reeview.json") }

data class RemovableMedia(val group: MediaGroup, val path: String, val sha256: String)

object PackMedia {
    private fun ref(e: JsonElement?): Pair<String, String>? {
        val o = e?.takeIf { it.isJsonObject }?.asJsonObject ?: return null
        val p = o.get("path")?.takeIf { it.isJsonPrimitive }?.asString ?: return null
        val h = o.get("sha256")?.takeIf { it.isJsonPrimitive }?.asString ?: return null
        return p to h
    }

    /** src/shared/packMedia.ts removableMedia: call only on a validated content JSON. */
    fun removable(kind: PackKind, content: JsonObject): List<RemovableMedia> {
        val out = ArrayList<RemovableMedia>()
        fun add(g: MediaGroup, r: Pair<String, String>?) { if (r != null) out += RemovableMedia(g, r.first, r.second) }
        when (kind) {
            PackKind.SONG -> {
                val media = content.getAsJsonObject("media")
                add(MediaGroup.SONG, ref(media?.get("audio")))
                add(MediaGroup.STORY, ref(media?.get("storyAudio")))
                add(MediaGroup.CLASS, ref(media?.get("classTeacher")))
                add(MediaGroup.CLASS, ref(media?.get("classModel")))
                content.getAsJsonObject("voices")?.getAsJsonArray("boxes")?.forEach { add(MediaGroup.VOICES, ref(it.asJsonObject.get("audio"))) }
            }
            PackKind.REETALK -> add(MediaGroup.DIALOGUE, ref(content.getAsJsonObject("media")?.get("audio")))
            PackKind.REEVIEW -> content.getAsJsonArray("cards")?.forEach { add(MediaGroup.CLIPS, ref(it.asJsonObject.get("clip"))) }
        }
        return out
    }

    fun groups(kind: PackKind, content: JsonObject): List<MediaGroup> {
        val present = removable(kind, content).map { it.group }.toSet()
        return MediaGroup.entries.filter { it in present }
    }
}
```

---

## ۴. وضعیت ذخیره‌شده: `MediaOffloadStore`

### ۴.۱ فایل

`filesDir/media_offload.json`، نوشتن اتمیک (فایل موقت، `fsync`، `renameTo`)، مثل `ContentAccessStore`:

```json
{
  "v": 1,
  "items": {
    "quiet-step": { "version": 4, "sha256": "…64 hex…", "removed": ["song", "story"], "removedAt": 1795773600000, "freedBytes": 7340032 },
    "reeview:en-the-lighthouse-keeper": { "version": 1, "sha256": "…", "removed": ["clips"], "removedAt": 1795777200000, "freedBytes": 96468992 }
  }
}
```

- **کلید** همان کلید محتوای سند پریمیوم است (`songId`، `reeview:<movieId>`، و شناسهٔ ری‌تاک همان‌طور که در `ReviewCard.songId` نوشته می‌شود).
- `version` و `sha256` نسخه و هش **بستهٔ نصب‌شده‌ای** است که صوتش پاک شده. اگر نصب‌کننده نسخهٔ دیگری نصب کرد، این رکورد دیگر معتبر نیست و پاک می‌شود (§۴.۳).
- `removed`: گروه‌ها با همان شناسه‌های §۳ و به ترتیب `MediaGroup.entries`.
- کلیدی که رکورد ندارد = بسته کامل است.

### ۴.۲ API

```kotlin
data class OffloadRecord(val version: Int, val sha256: String, val removed: List<MediaGroup>, val removedAt: Long, val freedBytes: Long)

class MediaOffloadStore(private val file: File) {
    @Synchronized fun get(contentKey: String): OffloadRecord?
    @Synchronized fun put(contentKey: String, record: OffloadRecord)
    @Synchronized fun clear(contentKey: String)
    val changes: StateFlow<Long>   // bumps on every write, for combine() in AppModel
}
```

### ۴.۳ هماهنگ‌سازی در شروع اپ (`reconcile`)

یک بار در `Application.onCreate` (روی `Dispatchers.IO`، پیش از اولین نمایش کتابخانه) و زیر قفل نصب هر نوع:

برای هر رکورد:

1. محتوا نصب نیست → `clear(key)`.
2. نسخه یا هش نصب فعلی با رکورد فرق دارد (به‌روزرسانی شده) → `clear(key)`.
3. برای هر گروه در `removed`: فایل‌هایش هنوز روی دیسک‌اند → پاکشان کن (حذف نیمه‌کاره ادامه پیدا می‌کند). فایل `*.part` به‌جامانده از برگرداندن نیمه‌کاره → پاکش کن.

برای هر بستهٔ نصب‌شده (با یا بدون رکورد):

4. فایل رسانه‌ای که در `PackMedia.removable` هست، روی دیسک نیست و گروهش در `removed` نیست (مثلاً برگرداندن وسط کار قطع شد، یا فایل دستی پاک شد) → آن گروه را به `removed` اضافه کن. بسته «بدون این صوت» دیده می‌شود، **نه** «خراب» یا «نصب نیست».
5. همهٔ فایل‌های یک گروهِ `removed` روی دیسک‌اند و هش‌شان درست است (برگرداندن پیش از پاک شدن ثبت قطع شد) → گروه را از `removed` بردار. اگر هش درست نیست → فایل را پاک کن و گروه در `removed` بماند.
6. رکوردی که `removed` آن خالی شد → `clear(key)`.

هش در گام ۵ فقط وقتی حساب می‌شود که این حالت پیش آمده باشد (نادر). در حالت عادی `reconcile` فقط `File.exists()` می‌زند و چند میلی‌ثانیه طول می‌کشد.

---

## ۵. پاک کردن صوت

```kotlin
suspend fun removeMedia(kind: PackKind, contentKey: String, groups: Set<MediaGroup>): Long = withContext(Dispatchers.IO) {
    installLock(kind).withLock {
        val installed = loadInstalled(kind, contentKey) ?: error("not installed")          // §6
        val present = PackMedia.groups(kind, installed.content).toSet()
        val target = groups intersect present
        require(target.isNotEmpty()) { "nothing to remove" }
        withContext(Dispatchers.Main) { players.stopIfPlaying(contentKey, target) }        // ExoPlayer, MediaSession, notification
        val files = PackMedia.removable(kind, installed.content).filter { it.group in target }.map { File(installed.dir, it.path) }
        val freed = files.sumOf { if (it.exists()) it.length() else 0L }
        val old = offload.get(contentKey)
        val removed = MediaGroup.entries.filter { it in target || old?.removed?.contains(it) == true }
        // M10: record first, then delete. A crash in between is finished by reconcile (§4.3 step 3).
        offload.put(contentKey, OffloadRecord(installed.version, installed.sha256, removed, System.currentTimeMillis(), (old?.freedBytes ?: 0) + freed))
        files.forEach { it.delete() }
        freed
    }
}
```

- `stopIfPlaying` هر پخش‌کننده‌ای را که فایلی از این گروه‌ها را باز کرده متوقف و آزاد می‌کند (پخش آهنگ، `SongCardAudio`، داستان، کلاس، ویس، دیالوگ ری‌تاک، کلیپ ReeView) و اعلان پخش را برمی‌دارد. پیشرفت همان لحظه طبق روال فعلی ذخیره می‌شود.
- اگر بسته در حال دانلود یا نصب است، `installLock` صبر می‌کند. دکمه در این حالت غیرفعال است.
- فایل‌ها باید با `File.delete()` پاک شوند، نه با بازنویسی صفر. کش‌های رمزگشایی‌شده یا موقت همان فایل‌ها (اگر اپ دارد، مثلاً کش ExoPlayer) هم پاک شوند، وگرنه حافظه واقعاً آزاد نمی‌شود.
- خروجی (`freed`) برای پیام «۶٫۴ مگابایت آزاد شد» است.

---

## ۶. بارگذاری بستهٔ بدون صوت

امروز بارگذارها (مثلاً `InstalledReeView(film, dir, clips, sha256)` و معادل آهنگ و ری‌تاک) ممکن است نبودن یک فایل رسانه را «پوشهٔ فعال خراب» حساب کنند و بسته را «نصب نیست» نشان دهند. این باید عوض شود:

| بارگذار | تغییر |
|---|---|
| آهنگ (`PackInstaller` و هر چیزی که `installed(songId)` را می‌سازد) | فایل صوت آهنگ، داستان، کلاس و ویس‌ها `File?` می‌شوند. اگر فایل نیست **و** گروهش در `offload.get(songId)?.removed` هست → `null`، بدون خطا |
| `ReeTalkInstaller` | صوت دیالوگ `File?` |
| `ReeViewInstaller.installed` | `clips: Map<String, File>` فقط کلیپ‌های موجود را دارد. نبودن کلیپ با گروه `clips` در رکورد خطا نیست |
| همه | اگر فایلی نیست و گروهش در رکورد **نیست**، طبق §۴.۳ گام ۴ به رکورد اضافه کن، نه این‌که نصب را خراب حساب کنی |

فایل محتوا (`lesson.json`، …) همیشه باید باشد. نبودن آن همان «خراب / نصب نیست» قبلی است.

```kotlin
data class InstalledPack(val kind: PackKind, val contentKey: String, val content: JsonObject, val dir: File,
                         val version: Int, val sha256: String, val removed: Set<MediaGroup>) {
    fun file(path: String): File? = File(dir, path).takeIf { it.isFile }
}
```

---

## ۷. برگرداندن با دانلود دوباره

### ۷.۱ تصمیم پیش از دانلود (`PackVersions.state`)

مرجع: `decideUpdate` در `src/main/packCheck.ts`. به `Update` یک حالت تازه اضافه کن: `RestoreMedia`.

```
nothing installed                     → Download
catalog version  > installed version  → Update            (normal install of the new pack; media comes back with it)
catalog version  < installed version  → refuse (no rollback)
same version, catalog sha ≠ installed → refuse (mismatch)
same version, same sha, media removed → RestoreMedia      ← new
same version, same sha, complete      → UpToDate
```

`installed.mediaRemoved = offload.get(key)?.removed?.isNotEmpty() == true`. همهٔ بررسی‌های قبلی (نام فایل، `packageSha256`، `packageSizeBytes` برای ReeView، `packageUrl`) بدون تغییر پیش از این‌ها اجرا می‌شوند.

### ۷.۲ دانلود و برگرداندن

همان مسیر دانلود فعلی تا رمزگشایی، با این فرق که **هیچ‌وقت پوشهٔ فعال جابه‌جا نمی‌شود**:

1. `check(allowed())` (رایگان: همیشه؛ پریمیوم: `PremiumEntitlement.active.value`).
2. فضا: `usableSpace > packageSizeBytes * 2 + removedBytesEstimate + 32 MiB` (برآورد از `freedBytes` رکورد).
3. `transport.download(url, pack, packageSizeBytes, allowedHosts)` با پیشرفت `"download"` و `check(allowed())` در هر callback.
4. `require(pack.length() == spec.bytes && transport.hash(pack) == record.sha256)`. یعنی **همان بسته‌ای** که نصب است. اگر برابر نبود → «این بسته با نسخهٔ نصب‌شده نمی‌خواند» و هیچ تغییری.
5. `transport.decrypt` و `StrictPackZip.extract(zip, stage, profile)` در `stage = root/.stage-restore-<random>` (مثل نصب).
6. فایل محتوای stage را با همان اعتبارسنجی نصب بخوان (schema و قاعده‌های معنایی). بعد `sha256(stage/contentEntry) == sha256(active/contentEntry)`. این بررسی اضافه است (هش کل بسته برابر است)، ولی ارزان است و جلوی هر خطای برنامه‌نویسی را می‌گیرد.
7. `planMediaRestore(kind, installed.content, installedMedia, downloaded)`. برای هر فایل `files`:
   1. `stage/path` باید باشد و `sha256` آن برابر `RemovableMedia.sha256` از **محتوای نصب‌شده** باشد. وگرنه کل عمل لغو می‌شود.
   2. بررسی رسانهٔ فعلی نصب‌کننده (magic و `MediaMetadataRetriever` برای کلیپ‌ها، با همان تحمل‌ها) روی فایل stage.
8. زیر `installLock` و در `NonCancellable`، برای هر فایل: `stage/path` → `active/path.part` (کپی یا `renameTo` اگر روی همان پارتیشن است)، بعد `active/path.part` → `active/path`. **فایل محتوا و کاور کپی نمی‌شوند.**
9. بعد از همهٔ فایل‌ها: `offload.clear(key)` (M10: اول فایل، بعد ثبت).
10. `finally { stage.deleteRecursively(); pack.delete() }`.

اگر `planMediaRestore` بگوید `update` (نسخهٔ دانلودشده بالاتر است؛ مثلاً کاتالوگ بین تصمیم و دانلود عوض شد): همان فایل دانلودشده را به مسیر نصب عادی بده. اگر بگوید `refuse` → پیام و هیچ تغییر.

### ۷.۳ به‌روزرسانی عادی وقتی صوت پاک شده

اگر تصمیم `Update` بود، نصب عادی نسخهٔ تازه انجام می‌شود (پوشهٔ فعال تازه با همهٔ رسانه‌ها). بعد از `saveRecord` موفق: `offload.clear(key)`. پیشرفت و نشان‌ها طبق قاعدهٔ فعلی به‌روزرسانی حفظ می‌شوند. اگر واژه‌ای در نسخهٔ تازه حذف شده باشد، رفتارش همان رفتار امروز به‌روزرسانی است و ربطی به این قابلیت ندارد.

پیام برگه پیش از شروع: «نسخهٔ تازه‌تری از این آهنگ منتشر شده. با دانلود، نسخهٔ تازه با صوت کامل نصب می‌شود. پیشرفت و واژه‌های نشان‌دارت حفظ می‌شوند.» دکمه‌ها: «دانلود نسخهٔ تازه (۷٫۲ MB)» و «انصراف».

### ۷.۴ پیام‌ها

| حالت | فارسی | English |
|---|---|---|
| موفق | «صوت برگشت.» | “Audio is back.” |
| آفلاین | «برای دانلود صوت به اینترنت وصل شو.» | “Connect to the internet to download the audio.” |
| پریمیوم بدون اشتراک | «برای دانلود این محتوا اشتراک لازم است.» + `openPremium()` | “A subscription is needed to download this.” |
| هش متفاوت / نسخهٔ پایین‌تر | «این بسته با نسخهٔ نصب‌شده نمی‌خواند. بعداً دوباره امتحان کن.» | “This pack does not match the installed version. Try again later.” |
| فضا کم | «فضای خالی گوشی کافی نیست (⟨X⟩ لازم است).» | “Not enough free space (⟨X⟩ needed).” |

---

## ۸. رابط کاربری

### ۸.۱ صفحهٔ آهنگ / دیالوگ / فیلم

- منوی «⋮» گزینهٔ **«حذف صوت (⟨حجم⟩)»** دارد (برای ReeView: «حذف ویدئوها (⟨حجم⟩)»). وقتی صوت پاک شده، جایش **«دانلود صوت (⟨حجم بسته⟩)»** است. «حذف بسته» مثل قبل جداست.
- زدن «حذف صوت» یک `ReedanceBottomSheet` باز می‌کند:
  - عنوان: «حذف صوت برای آزاد کردن حافظه».
  - متن: «متن، ترجمه، واژه‌ها، سؤال‌ها، کارت‌های مرور و پیشرفتت می‌مانند. هر وقت بخواهی، با دانلود دوباره صوت برمی‌گردد.»
  - یک ردیف تیک‌دار برای هر گروه موجود (`PackMedia.groups`) با حجم واقعی روی دیسک، همه به‌طور پیش‌فرض تیک‌خورده. مثال: «☑ صوت آهنگ — ۵٫۸ MB»، «☑ صوت کلاس — ۹٫۱ MB»، «☑ ویس‌های مدرس — ۴٫۲ MB».
  - اگر گروه `song` تیک دارد ولی `class` ندارد، زیر کلاس بنویس: «کلاس بدون صوت آهنگ اجرا نمی‌شود.» (`offlineFeatures`).
  - دکمه‌ها: «حذف ⟨جمع⟩» (قرمز) و «انصراف».
- بعد از حذف: snackbar «⟨X⟩ آزاد شد».
- بالای صفحهٔ آهنگی که صوتش پاک شده، به‌جای نوار پخش یک نوار ثابت: «صوت این آهنگ حذف شده. [دانلود صوت]». نوار پخش، سرعت، تکرار و دکمه‌های ▶ سطرها نیستند. متن و تب‌ها همه هستند.

استودیو همین را در شبیه‌ساز نشان می‌دهد: زبانهٔ «پیش‌نمایش» → کلید «شبیه‌سازی: صوت از گوشی حذف شده».

### ۸.۲ کاشی‌ها در کتابخانه و فهرست‌ها

یک نشان کوچک «بدون صوت» (آیکون بلندگوی خط‌خورده) کنار کاشی محتوایی که دست‌کم یک گروهش پاک شده. کاشی باز می‌شود و محتوا را نشان می‌دهد.

### ۸.۳ صفحهٔ «مدیریت حافظه»

مسیر: تنظیمات ← «حافظه و دانلودها».

- بالای صفحه: فضای اشغال‌شدهٔ Reedance (جمع پوشه‌های نصب) و فضای آزاد گوشی (`StatFs(filesDir).availableBytes`).
- فهرست همهٔ محتواهای نصب‌شده، بزرگ‌ترین بالا. هر ردیف: کاور، عنوان، نوع، «⟨درس⟩ می‌ماند · ⟨صوت⟩ قابل حذف» (یا «صوت حذف شده»)، و آخرین باز شدن.
- انتخاب چندتایی و دکمهٔ «حذف صوت انتخاب‌شده‌ها (⟨جمع⟩)». برگهٔ تأیید همان متن §۸.۱ را دارد، بدون تیک گروه (همهٔ گروه‌ها).
- هر ردیف منوی «دانلود صوت» / «حذف صوت» / «حذف بسته» دارد.
- حجم‌ها از `File.length()` فایل‌های موجود می‌آیند. برای نمایش سریع، نتیجه را تا تغییر بعدی `offload.changes` یا نصب کش کن.

### ۸.۴ دسترس‌پذیری

برچسب‌های TalkBack: «صوت حذف شده»، «دانلود صوت، ⟨حجم⟩». نوار جایگزین پخش `liveRegion = Polite` نیست (ثابت است). دکمه‌ها حداقل ۴۸dp.

### ۸.۵ پیشنهاد هنگام کمبود حافظه (اختیاری)

وقتی `availableBytes < 500 MiB` و دست‌کم یک بسته بیش از ۳۰ روز باز نشده و صوت دارد، یک بار در هفته در صفحهٔ «حافظه» (نه اعلان) یک کارت پیشنهاد: «صوت ⟨n⟩ محتوایی که یک ماه است باز نکرده‌ای را حذف کن و ⟨X⟩ آزاد کن.» با دکمه که همان انتخاب را در فهرست تیک می‌زند. هیچ حذف خودکاری نیست (M12).

---

## ۹. چه چیزی بدون صوت کار می‌کند

مرجع: `offlineFeatures(kind, content, removed)`:

| ویژگی | شرط |
|---|---|
| `text` (متن، ترجمه، کلمه‌به‌کلمه، واژه‌ها، گرامر، اصطلاح، جمله‌ها، جدول‌ها، سؤال‌ها، متن داستان، یادداشت ویس، مرور، نشان، کتابخانه، جست‌وجو) | **همیشه** |
| `songAudio` (نوار پخش، هایلایت سطر فعال، ▶ سطر، `SongCardAudio` در کارت واژه و کارت مرور، دکمهٔ «شنیدن» شاهد سؤال) | گروه `song` |
| `storyNarration` (روایت داستان، ورق خوردن خودکار، زدن سطر برای پرش) | گروه `story`؛ بدون آن، خوانندهٔ سادهٔ داستان (مثل بسته‌های بدون روایت) |
| `classLesson` (کلاس آهنگ) | گروه `class` **و** گروه `song` |
| `voicesAudio` (پخش صوت هر باکس ویس) | گروه `voices` |
| `voicesListenChecks` (سؤال‌های `listen` باکس‌های ویس که یک سطر آهنگ را پخش می‌کنند) | بسته ویس دارد **و** گروه `song` |
| `dialogueAudio` (ری‌تاک: پخش، حالت‌های «گوش دادن» و «نقش‌آفرینی»، صدای هر نوبت) | گروه `dialogue` |
| `clipVideo` (ReeView: ویدئوی کارت و صدای جمله که از کلیپ بریده می‌شود) | گروه `clips` |

رفتار هر صفحه وقتی ویژگی `false` است:

- **آهنگ:** تب‌ها همه هستند. نوار پخش جایش را به نوار «دانلود صوت» می‌دهد. سطر فعال هایلایت نمی‌شود و اسکرول خودکار نیست. دکمه‌های ▶ و «شنیدن» **نمایش داده نمی‌شوند** (غیرفعال کم‌رنگ هم نه).
- **کارت‌های مرور (`ReviewScreen`، `ReviewWidget`):** کارت‌های این آهنگ مثل همیشه در مرورند. فقط دکمهٔ صدا ندارند. جعبه و موعد هیچ تغییری نمی‌کنند.
- **باشگاه (`gymRound`):** سؤال‌های این آهنگ مثل قبل می‌آیند (نوع‌های `choice`، `match`، `order` و `typing` صوت لازم ندارند). فقط دکمهٔ شاهد صوتی ندارند.
- **داستان:** خوانندهٔ ساده با متن و معنی.
- **کلاس:** کارت ورود کلاس دیده می‌شود با پیام «کلاس به صوت نیاز دارد. [دانلود صوت]». پیشرفت ذخیره‌شدهٔ کلاس می‌ماند و بعد از برگرداندن، از همان‌جا ادامه می‌دهد.
- **ویس‌ها:** هر باکس عنوان، یادداشت و مثال‌هایش را نشان می‌دهد. چون صوتی نیست که تمام شود، سؤال‌های باکس بعد از زدن «متوجه شدم» می‌آیند (همان مسیر فعلی «متوجه شدم»). سؤال‌های `listen` وقتی `voicesListenChecks == false` رد می‌شوند و در نتیجه شمرده نمی‌شوند، نه این‌که غلط ثبت شوند.
- **ری‌تاک:** متن دیالوگ با ترجمه، جدول‌ها و سؤال‌ها. حالت‌های صوتی غیرفعال‌اند با یک خط «صوت این دیالوگ حذف شده. [دانلود صوت]».
- **ReeView:** هر کارت به‌جای ویدئو یک کادر هم‌اندازه با متن «ویدئو حذف شده · [دانلود]» دارد. جمله‌ها، کلمه‌به‌کلمه، واژه‌ها، گرامر، نکته‌ها و سؤال‌ها هستند. دکمهٔ «شنیدن جمله» نیست. پیشرفت کارت‌ها همان است.

---

## ۱۰. اشتراک و دسترسی

- **پاک کردن** صوت بستهٔ پریمیوم همیشه مجاز است، حتی وقتی قفل است. در صفحهٔ «حافظه» محتوای قفل هم دیده می‌شود و حذف صوت و حذف بسته دارد (عنوان و کاور، بدون محتوا).
- **برگرداندن** یک دانلود است. بستهٔ پریمیوم فقط با اشتراک فعال (همان `check(allowed())`). بدون اشتراک، دکمه «تمدید اشتراک» است.
- قفل پریمیوم (سند پریمیوم §۹) بر این قابلیت مقدم است: محتوای قفل، با صوت یا بی‌صوت، باز نمی‌شود.
- `ContentAccessStore` با پاک کردن صوت عوض نمی‌شود. در برگرداندن هم عوض نمی‌شود (همان بسته است). در به‌روزرسانی عادی، طبق سند پریمیوم دوباره نوشته می‌شود.

---

## ۱۱. حالت‌های مرزی

| حالت | رفتار |
|---|---|
| در حال پخش، کاربر صوت را پاک کرد | پخش متوقف، اعلان برداشته، پیشرفت ذخیره، بعد حذف (§۵) |
| اپ وسط حذف بسته شد | رکورد پیش از حذف نوشته شده؛ `reconcile` باقی فایل‌ها را پاک می‌کند |
| اپ وسط برگرداندن بسته شد | فایل‌های `.part` پاک می‌شوند. فایل‌های کامل‌شده اگر همهٔ گروه را کامل کنند و هش درست باشد، گروه از `removed` برداشته می‌شود؛ وگرنه گروه پاک‌شده می‌ماند و دکمهٔ دانلود دوباره هست |
| فایل رسانه بیرون از اپ یا با خطای دیسک گم شد | `reconcile` گروه را «پاک‌شده» ثبت می‌کند؛ کاربر «دانلود صوت» می‌بیند، نه «بسته خراب است» |
| همان نسخه در کاتالوگ با هش دیگر | رد (ناهمخوانی)؛ محتوا بدون صوت می‌ماند؛ لاگ برای پنل |
| نسخهٔ بالاتر در کاتالوگ | به‌روزرسانی عادی با پیام §۷.۳ |
| کاتالوگ محتوا را دیگر ندارد (حذف از سایت) | «دانلود صوت» غیرفعال با متن «این محتوا دیگر برای دانلود نیست». محتوای آموزشی می‌ماند |
| فایل بسته روی هاست حذف شده ولی کاتالوگ هنوز به آن اشاره می‌کند (404) | خطای دانلود عادی؛ هیچ تغییر |
| لینک ساده (`01.rdpack`) که حالا نسخهٔ بالاتری است | تصمیم بر اساس `packageVersion` کاتالوگ است؛ اگر هش دانلودشده با هش نصب برابر نبود و نسخهٔ داخل بسته بالاتر بود، `planMediaRestore` → `update` |
| حذف بستهٔ کامل بعد از حذف صوت | همان «حذف بسته» قبلی؛ رکورد `media_offload` هم پاک می‌شود. پیشرفت و لایتنر طبق قاعدهٔ قبلی می‌مانند |
| پاک کردن دادهٔ اپ یا نصب دوباره | همه‌چیز از نو، مثل امروز |
| بکاپ و بازگردانی اپ | `media_offload.json` در `filesDir` است. اگر پوشه‌های نصب در بکاپ نیستند (که نباید باشند)، `reconcile` رکوردهای بی‌نصب را پاک می‌کند |
| محتوای پایهٔ داخل اپ (`isEssentialSongId`) | گزینهٔ حذف صوت ندارد (از assets خوانده می‌شود و فضایی آزاد نمی‌شود) |
| کاربر فقط `voices` را پاک کرد | صوت آهنگ و کلاس کار می‌کنند؛ باکس‌ها بی‌صدا با «متوجه شدم» |
| کاربر فقط `song` را پاک کرد و کلاس دارد | کلاس اجرا نمی‌شود (`classLesson = false`)؛ صوت کلاس روی دیسک می‌ماند |
| ReeView با ۳۵ کلیپ، برگرداندن | همهٔ کلیپ‌ها؛ هر کدام با هش و `MediaMetadataRetriever` |
| دو دکمهٔ «دانلود صوت» پشت سر هم | دومی منتظر `installLock` می‌ماند و بعد `UpToDate` می‌بیند |
| فضای خالی برای برگرداندن کافی نیست | پیام §۷.۴، پیش از دانلود |

---

## ۱۲. تست‌ها و فیکسچرها

### ۱۲.۱ فایل `media-offload/index.json`

`contracts/fixtures/media-offload/index.json` را در `src/test/resources/media-offload/index.json` کپی کن. بسته‌هایی که به آن‌ها اشاره می‌کند (`packs[].file` نسبت به `contracts/fixtures/`) همان `android-packs/song/…`، `android-packs/reetalk/…` و `android-packs/reeview/…` هستند.

| بخش | محتوا | تست |
|---|---|---|
| `packs[]` | `key`، `file`، `kind`، `contentId`، `version`، `sha256`، `contentEntry`، `contentSha256`، `kept[{path,bytes}]`، `removable[{group,path,sha256,bytes}]`، `groups`، `keptBytes`، `removableBytes` | بسته را با نصب‌کنندهٔ واقعی در یک پوشهٔ موقت نصب کن؛ `PackMedia.removable` باید همان `removable` (بدون `bytes`) باشد و اندازهٔ فایل‌ها همان `bytes` |
| `lessons[]` | `class.lesson.json` (`song`، `class`) و `voices.lesson.json` (`song`، `voices`) | `PackMedia.removable` و `groups` |
| `update[]` | ۹ حالت: `installed` (`version`، `sha256`، `mediaRemoved`) + `catalog` → `expect` (`restore-media`، `up-to-date`، `update`، `refuse`) | `PackVersions.state` |
| `restore[]` | ۸ حالت: `installed` (`removed`) + `downloaded` (کلید بسته) → `expect` و `files` | `planMediaRestore` |
| `features[]` | ۸ حالت: `source` (کلید بسته یا نام فایل درس) + `removed` → `expect` | `offlineFeatures` |

### ۱۲.۲ تست‌های لازم

| تست | چه |
|---|---|
| `PackMediaTest` | سه بخش اول جدول بالا |
| `MediaOffloadRoundTripTest` | برای `songV1`، `talkV2` و `filmV1`: نصب → `removeMedia(همهٔ گروه‌ها)` → فایل‌های `removable` نیستند، فایل محتوا و کاور بایت‌به‌بایت همان‌اند، `loadInstalled` کار می‌کند و `removed` درست است → `restore` با **همان فایل بسته** → همهٔ فایل‌ها با همان `sha256` برگشته‌اند، فایل محتوا هنوز همان بایت‌هاست (زمان تغییر فایل هم عوض نشده)، رکورد پاک شده |
| `MediaOffloadRefuseTest` | `restore` با بستهٔ نسخهٔ دیگر (`songV2` روی `songV1`) → از مسیر برگرداندن رد و به نصب عادی سپرده می‌شود؛ با بستهٔ دست‌کاری‌شده (`invalid/song-tampered`) → رد بدون هیچ تغییر |
| `MediaOffloadReconcileTest` | رکورد بدون حذف فایل (قطع وسط حذف)؛ فایل `.part`؛ فایل گم‌شده بدون رکورد؛ رکورد با نسخهٔ قدیمی |
| `ProgressUntouchedTest` | پیش و پس از حذف و برگرداندن: ردیف‌های `ReviewCard`، `Bookmark`، `QuizResult` و پیشرفت‌ها برای همان `songId` بدون تغییر |
| `PlaybackStopTest` (instrumented) | حذف وسط پخش، پخش‌کننده آزاد و اعلان برداشته شود |

### ۱۲.۳ آزمون دستی

1. آهنگی با کلاس و ویس نصب کن. چند واژه نشان بزن، چند کارت مرور بساز و نیمی از کلاس را برو.
2. «حذف صوت» با همهٔ گروه‌ها → پیام حجم آزادشده. در «حافظه» حجم کم شده است.
3. حالت هواپیما: همهٔ تب‌های متنی باز می‌شوند، نشان‌ها و مرور هستند و کارت‌ها دکمهٔ صدا ندارند. کلاس پیام «به صوت نیاز دارد» می‌دهد. ویس‌ها با «متوجه شدم».
4. اینترنت → «دانلود صوت» → فقط صوت برمی‌گردد. کلاس از همان‌جا ادامه دارد و نشان‌ها و جعبه‌های مرور همان‌اند.
5. پنل: نسخهٔ تازه منتشر کن. صوت را پاک کن و «دانلود صوت» بزن → پیام نسخهٔ تازه → به‌روزرسانی عادی.
6. ReeView: «حذف ویدئوها» → کارت‌ها متنی → دانلود → ویدئوها برمی‌گردند.

---

## ۱۳. فهرست تغییر فایل‌ها

| فایل اندروید (پیشنهادی؛ با ساختار فعلی تطبیق بده) | تغییر |
|---|---|
| `install/PackMedia.kt` (تازه) | `MediaGroup`، `PackKind`، `PackMedia.removable/groups`، `offlineFeatures`، `planMediaRestore` (§۳، §۷، §۹) |
| `install/MediaOffloadStore.kt` (تازه) | §۴ با `reconcile` |
| `install/MediaOffload.kt` (تازه) | `removeMedia` (§۵) و `restoreMedia` (§۷.۲) |
| `install/PackVersions.kt` | حالت `RestoreMedia` (§۷.۱) |
| `install/PackInstaller.kt`، `ReeTalkInstaller.kt`، `ReeViewInstaller.kt` | بارگذاری با رسانهٔ `null` (§۶)؛ پاک کردن رکورد بعد از نصب عادی (§۷.۳)؛ پاک کردن رکورد در «حذف بسته» |
| `data/AppModel.kt` | `offload.changes` در `combine`ها؛ `removeMedia`/`restoreMedia` برای صفحه‌ها؛ `offlineFeatures` برای هر محتوای باز |
| صفحهٔ آهنگ، `SongCardAudio`، داستان، کلاس، ویس‌ها، ری‌تاک، `ReeViewCardScreen` | §۸.۱ و §۹ |
| `ui/ReviewScreen.kt`، `widget/ReviewWidget.kt` | دکمهٔ صدای کارت فقط با `songAudio` |
| صفحهٔ تازهٔ «حافظه و دانلودها» در تنظیمات | §۸.۳ (و اختیاری §۸.۵) |
| کاشی‌های کتابخانه | نشان «بدون صوت» (§۸.۲) |
| `Application.onCreate` | `MediaOffloadStore.reconcile()` (§۴.۳) |

---

## ۱۴. چک‌لیست نهایی

- [ ] `PackMedia` خط به خط با `src/shared/packMedia.ts`؛ همهٔ بخش‌های `media-offload/index.json` سبز.
- [ ] `MediaOffloadStore` با نوشتن اتمیک و `reconcile` (همهٔ ۶ گام).
- [ ] `removeMedia`: توقف پخش، اول ثبت بعد حذف، کش‌ها هم پاک، پیام حجم.
- [ ] بارگذارها با رسانهٔ `null`؛ فایل گم‌شده = «بدون صوت»، نه «خراب».
- [ ] `PackVersions.state` با `RestoreMedia`.
- [ ] `restoreMedia`: هش کل فایل = هش نصب، stage، هش فایل محتوا، هش هر فایل از محتوای نصب‌شده، بررسی رسانه، `.part` و rename، اول فایل بعد پاک کردن رکورد. فایل محتوا و کاور هرگز بازنویسی نمی‌شوند.
- [ ] نسخهٔ بالاتر → به‌روزرسانی عادی + پاک کردن رکورد.
- [ ] رفتار همهٔ صفحه‌ها طبق §۹، بدون دکمهٔ صدای غیرفعال.
- [ ] صفحهٔ «حافظه و دانلودها»، نشان کاشی، برگهٔ حذف با گروه‌ها.
- [ ] پریمیوم: حذف همیشه، برگرداندن فقط با اشتراک.
- [ ] Room و همهٔ پیشرفت‌ها بدون تغییر (`ProgressUntouchedTest`).
- [ ] آزمون دستی §۱۲.۳.

---

## ۱۵. پرامپت آماده برای ایجنت اندروید

```
تو روی اپ اندروید Reedance کار می‌کنی. سند مرجع: docs/interop/MEDIA_OFFLOAD_ANDROID_FA.md در ریپوی
khodehydro/reedance-desktop (Studio 1.0.60). پیش‌نیاز: docs/interop/PREMIUM_ACCESS_ANDROID_FA.md. همه را دقیق بخوان و
بدون حدس پیاده کن.

هدف: کاربر صوت (یا ویدئوی ReeView) هر بستهٔ نصب‌شده را برای آزاد کردن حافظه پاک کند و محتوای آموزشی و همهٔ
پیشرفت‌ها، نشان‌ها و کارت‌های مرورش بماند. با دانلود دوبارهٔ همان بسته فقط فایل‌های پاک‌شده برگردند و هیچ چیز
دیگری عوض نشود. قالب بسته عوض نمی‌شود.

۱. install/PackMedia.kt را خط به خط از src/shared/packMedia.ts بساز (§۳، §۹، §۷).
۲. MediaOffloadStore با فایل filesDir/media_offload.json و reconcile در شروع اپ (§۴). Room دست نمی‌خورد.
۳. removeMedia (§۵) و بارگذاری بسته با رسانهٔ null در سه نصب‌کننده (§۶).
۴. حالت RestoreMedia در PackVersions.state و restoreMedia با همهٔ بررسی‌های §۷.۲. فایل محتوا هرگز بازنویسی نشود.
   نسخهٔ بالاتر = به‌روزرسانی عادی (§۷.۳).
۵. رابط کاربری §۸ (منوی صفحه، برگهٔ حذف با گروه‌ها، نوار «دانلود صوت»، نشان کاشی، صفحهٔ «حافظه و دانلودها») و
   رفتار بدون صوت همهٔ صفحه‌ها طبق §۹.
۶. پریمیوم طبق §۱۰.
۷. contracts/fixtures/media-offload/index.json را با بسته‌های android-packs در src/test/resources کپی کن و
   تست‌های §۱۲.۲ را بنویس. همه سبز.
۸. در پایان چک‌لیست §۱۴ را تیک بزن و فهرست فایل‌های تغییرکرده و نتیجهٔ تست‌ها را گزارش کن.
```
