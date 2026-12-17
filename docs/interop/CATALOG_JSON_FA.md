# `catalog.json` — رکورد کامل بسته برای پنل مدیریت محتوا

> از استودیو 1.0.73. قرارداد: `contracts/catalog.schema.json` (JSON Schema 2020-12، `urn:reedance:catalog:v1`).
> سازنده: `src/shared/catalog.ts` (ساخت رکورد) و `src/main/packCatalog.ts` (خواندن بسته و نوشتن فایل).
> نمونه‌های واقعی: `contracts/fixtures/catalog/song.catalog.json`، `reetalk.catalog.json`، `reeview.catalog.json`.

## خلاصه

استودیو کنار هر بسته‌ای که می‌سازد یک فایل `catalog.json` می‌نویسد. این فایل همهٔ اطلاعاتی را دارد که پنل مدیریت محتوا برای آن بسته لازم دارد: شناسه، نام آهنگ/فیلم/مکالمه، خواننده، سطح، نوع دسترسی، نسخه، حجم، hash، فهرست واژه‌ها، گرامر، اصطلاح‌ها، جمله‌ها، تعداد سؤال‌ها و غیره. **پنل این فایل را وارد می‌کند و هیچ‌کدام از این اطلاعات دیگر دستی تایپ نمی‌شود.**

```
<پوشهٔ خروجی>/<زبان>/<شناسه>/
  v000001.rdpack
  v000002.rdpack
  v000003.rdpack      ← جدیدترین نسخه
  catalog.json        ← رکورد v000003 (همیشه جدیدترین نسخه)
  cover.png           ← کاور خوانا (آهنگ و ری‌تاک، اگر کاور دارد)
```

- **آهنگ:** `<archive>/en/<songId>/catalog.json`
- **ری‌تاک:** `<archive>/en/<dialogueId>/catalog.json`
- **ری‌ویو:** `<archive>/en/<movieId>/catalog.json`

## قاعده‌ها

1. **از خود بسته خوانده می‌شود.** استودیو بعد از نوشتن `.rdpack` همان فایل را رمزگشایی و باز می‌کند (مثل اپ اندروید) و رکورد را از `lesson.json` / `dialogue.json` / `reeview.json` و فهرست فایل‌های داخل ZIP می‌سازد. پس `catalog.json` هرگز با بسته اختلاف ندارد.
2. **قطعی است.** همان بسته روی هر کامپیوتری (صاحب کار یا کارمند) دقیقاً همان `catalog.json` را می‌دهد، بایت به بایت: ترتیب کلیدها ثابت است، JSON با دو فاصله و یک خط خالی آخر نوشته می‌شود، و هیچ تاریخ، مسیر کامپیوتر، نام کاربر یا نسخهٔ استودیو داخلش نیست. اگر بستهٔ تازه همان بایت‌های قبلی باشد، `catalog.json` اصلاً بازنویسی نمی‌شود.
3. **همیشه جدیدترین نسخه.** فایل همیشه بستهٔ آخر پوشه را توصیف می‌کند. برای نسخه‌های قدیمی‌تر `catalog.json` جداگانه نیست (پنل هم فقط نسخهٔ فعلی را نمایش می‌دهد).
4. **امضا ندارد و لینک ندارد.** هیچ امضا، manifest یا `latest.json` در کار نیست (از 1.0.73 کد آن‌ها کلاً حذف شده). لینک دانلود (`packageUrl`) و لینک کاور (`coverUrl`) را **پنل** بعد از آپلود اضافه می‌کند؛ این دو در `catalog.json` نیستند و اسکیما وجودشان را رد می‌کند.
5. **اپ اندروید این فایل را نمی‌خواند.** اپ مثل قبل فقط کاتالوگ سرور (`/api/catalog/v1`) را می‌خواند. `catalog.json` ورودی پنل است، نه اپ.
6. **همان رکورد در پایگاه دادهٔ استودیو.** ستون `exports.payload_json` هر خروجی همین رکورد است (فشرده). «آماده‌سازی برای آپلود» (stage) `catalog.json` را همراه بسته و کاور در پوشهٔ مقصد کپی می‌کند، به شرطی که `packageVersion` و `package.sha256` آن دقیقاً همان خروجی باشد.

## فیلدهای مشترک (هر سه نوع)

| فیلد | نوع | توضیح |
|---|---|---|
| `catalogSchemaVersion` | `1` | نسخهٔ همین قرارداد |
| `kind` | `"song"` / `"reetalk"` / `"reeview"` | نوع بسته |
| `id` | رشته | `songId` / `dialogueId` / `movieId` — کلید یکتای پنل |
| `language` | `en` `es` `ko` `tr` `de` `fr` `ru` | زبان محتوا |
| `locale` | رشته | مثلاً `en-US` |
| `level` | `A1`…`C2` | سطح |
| `access` | `"free"` / `"paid"` | **مقدار کاتالوگ سرور** (پریمیوم = `paid`). پنل همین را ذخیره کند |
| `accessTier` | `"free"` / `"premium"` | همان مقدار به شکل داخل بسته |
| `packageVersion` | عدد ۱…۲۱۴۷۴۸۳۶۴۷ | نسخهٔ داخل بسته؛ اندروید با نسخهٔ نصب‌شده مقایسه می‌کند |
| `packageSizeBytes` | عدد | حجم فایل `.rdpack` (برای نوار پیشرفت دانلود) |
| `package.fileName` | `v000003.rdpack` | نام نسخه‌دار در آرشیو (روی سرور می‌تواند نام ساده مثل `01.rdpack` باشد) |
| `package.sizeBytes` / `package.sha256` | | حجم و sha256 کل فایل؛ پنل بعد از آپلود با فایل آپلودشده مقایسه کند |
| `package.encryptionKeyId` | `"enc-main"` | |
| `package.entries[]` | `{name, sizeBytes}` | فایل‌های داخل بسته به ترتیب بسته |
| `package.storage` | `{keptBytes, removableBytes}` | حجم روی گوشی: آنچه همیشه می‌ماند و آنچه کاربر می‌تواند پاک کند (صوت/کلیپ) |
| `cover` | `{fileName, mimeType, sizeBytes, sha256}` یا `null` | کاور داخل بسته؛ همان بایت‌های `cover.*` کنار بسته |

## آهنگ (`kind: "song"`)

| فیلد | توضیح |
|---|---|
| `songId`, `title`, `artist` | شناسه، نام آهنگ، خواننده |
| `displayVersion` | نسخهٔ نمایشی (مثلاً `1.0.0`) |
| `durationMs` | طول آهنگ |
| `credits` | `{audio, lyrics, cover?}` |
| `has` | `{story, storyAudio, voices, gapFill, echo, highlights, cover}` — چه بخش‌هایی دارد |
| `counts` | `lyricLines`, `vocabulary`, `grammar`, `sentences {total, byKind}`, `notes {total, byKind}`, `vocabularyTables`, `questions {total, listening, speaking, byType {choice, match, order, typing, speak}}`, `storyPages`, `storyLines`, `voiceBoxes`, `voiceChecks`, `gapFill {easy, medium, hard}`, `echoLines` |
| `vocabulary[]` | واژه‌ها: `{lexemeId, lemma, translationFa, translationEn, partFa?, partEn?, ipa?}` |
| `grammar[]` | `{id, tagFa, tagEn, titleFa, titleEn}` |
| `sentences[]` | «جمله‌ها و اصطلاحات»: `{id, kind, text, translationFa, translationEn}` |
| `notes[]` | نکته‌ها: `{id, kind, titleFa, titleEn?}` |
| `story` | `{title, pages, lines, audioDurationMs}` یا `null` |
| `voices` | `{teacher {nameFa, gender}, totalDurationMs, boxes [{id, titleFa, focus, durationMs, checks}]}` یا `null` |
| `highlights` | شناسه‌های برجسته: `{vocabulary, grammar, sentences}` یا `null` |

## ری‌تاک (`kind: "reetalk"`)

| فیلد | توضیح |
|---|---|
| `dialogueId`, `categoryId` | شناسه (`en-t01-s01`) و دسته — هر دو بین نسخه‌ها ثابت‌اند |
| `titleFa`, `titleEn`, `objectiveFa`, `objectiveEn` | عنوان و هدف |
| `durationMs` | طول صوت |
| `speakers[]` | `{id, name, gender}` |
| `counts` | `turns`, `words`, `grammar`, `sentences {total, byKind}`, `notes {total, byKind}`, `questions {total, gist, detail, review}` |
| `words[]` | `{id, text, meaningFa, meaningEn}` |
| `sentences[]` | `{id, kind, text, meaningFa, meaningEn}` (جای `phrases` قبلی) |
| `notes[]` | `{id, kind, titleFa, titleEn?}` |
| `grammar[]` | `{id, titleFa, titleEn}` |

> ری‌تاک فعلاً در اپ اندروید نیست ولی در استودیو می‌ماند؛ قرارداد آن آماده است.

## ری‌ویو (`kind: "reeview"`)

| فیلد | توضیح |
|---|---|
| `movieId`, `titleFa`, `titleEn` | شناسه و عنوان |
| `work` | `{kind: movie/animation/series, originalTitle, year?, season?, episode?, studio?}` |
| `summaryFa`, `summaryEn?` | خلاصه |
| `cardCount` | تعداد کارت‌ها (صحنه‌ها) |
| `durationMs` | **جمع طول کلیپ‌ها** (آنچه کاربر می‌بیند، نه طول کل فیلم) |
| `speakers[]` | `{id, name, nameFa?}` |
| `counts` | `cards`, `lines`, `vocabulary`, `grammar`, `sentences {total, byKind}`, `notes {total, byKind}`, `questions {…}` |
| `cards[]` | برای هر کارت: `{id, titleFa, titleEn, durationMs, lines, vocabulary, grammar, sentences, notes, questions}` (همه عدد) |
| `vocabulary[]`, `grammar[]`, `sentences[]` | فهرست کل فیلم، هر مورد یک بار (اولین کارت برنده است)، به ترتیب کارت‌ها؛ `sentences[]` = `{id, kind, text, translationFa, translationEn}` |
| `notes[]` | همهٔ نکته‌های فیلم به ترتیب کارت‌ها: `{cardId, id, kind, titleFa, titleEn?}` (شناسهٔ نکته فقط داخل کارت یکتاست) |

## جمله‌ها و نکته‌ها به تفکیک نوع (از Studio 1.0.74)

از 1.0.74 در هر سه نوع محتوا «اصطلاح‌ها» فهرست جدایی ندارند: `sentences` = «جمله‌ها و اصطلاحات» و هر مورد `kind` دارد. `notes` فهرست نکته‌هایی است که گرامر نیستند. شمارش هر دو در `counts` این شکل را دارد و **همهٔ نوع‌ها همیشه هستند** (حتی با صفر)، به همین ترتیب:

```json
"sentences": { "total": 2, "byKind": { "sentence": 1, "idiom": 1, "expression": 0, "phrasalVerb": 0, "slang": 0 } },
"notes": { "total": 3, "byKind": { "culture": 0, "background": 0, "colloquial": 1, "pronunciation": 1, "usage": 1, "mistake": 0, "humor": 0, "listening": 0 } }
```

| `kind` جمله | برچسب | `kind` نکته | برچسب |
|---|---|---|---|
| `sentence` | جملهٔ کاربردی | `culture` | نکتهٔ فرهنگی |
| `idiom` | اصطلاح | `background` | پیش‌زمینه (محتوای تازه ندارد؛ همیشه ۰ مگر در بستهٔ قدیمی) |
| `expression` | عبارت ثابت | `colloquial` | محاوره و شکسته |
| `phrasalVerb` | فعل عبارتی | `pronunciation` | تلفظ |
| `slang` | عامیانه | `usage` | کاربرد واقعی |
| | | `mistake` | اشتباه رایج فارسی‌زبان‌ها |
| | | `humor` | شوخی و طعنه |
| | | `listening` | شنیدن (وصل‌گویی، حذف) |

پنل می‌تواند با `byKind` فیلتر بسازد (مثلاً «آهنگ‌هایی که فعل عبارتی دارند»). کاتالوگ‌های قبل از 1.0.74 کلیدهای `idioms` (و در ری‌تاک `phrases`) دارند؛ پنل اگر هنوز آن‌ها را می‌خواند، `idioms` را مثل `sentences` با `kind: "idiom"` و `phrases` را مثل `sentences` با `kind: "expression"` در نظر بگیرد.

## جریان کار پنل

1. صاحب کار در استودیو خروجی می‌گیرد. در پوشهٔ بسته `v00000N.rdpack`، `catalog.json` و (برای آهنگ/ری‌تاک) `cover.*` هست.
2. در پنل، صاحب کار **`catalog.json` و فایل `.rdpack`** (و کاور) را آپلود می‌کند. پنل:
   - `catalog.json` را با `contracts/catalog.schema.json` اعتبارسنجی می‌کند؛ هر خطا = رد.
   - sha256 و حجم فایل آپلودشده را با `package.sha256` و `package.sizeBytes` مقایسه می‌کند؛ اختلاف = رد («این catalog.json مال این بسته نیست»).
   - اگر کاور آپلود شده، sha256 آن را با `cover.sha256` مقایسه می‌کند.
   - رکورد را با `id` پیدا می‌کند یا می‌سازد. `kind`، `language` و (ری‌تاک) `categoryId` یک شناسهٔ موجود هرگز عوض نمی‌شود.
   - `packageVersion` باید **بزرگ‌تر** از نسخهٔ فعلی سرور باشد؛ برابر فقط وقتی پذیرفته می‌شود که `package.sha256` هم دقیقاً همان باشد (همان فایل)؛ کمتر = رد. یک نسخهٔ منتشرشده هرگز بایت دیگری نمی‌گیرد.
   - `packageUrl` و `coverUrl` را خودش از محل آپلود می‌سازد.
3. پنل کاتالوگ عمومی (`/api/catalog/v1`) را از رکوردهای ذخیره‌شده می‌سازد. نگاشت پیشنهادی به فیلدهای فعلی اپ:

| کاتالوگ اپ (آهنگ) | از `catalog.json` |
|---|---|
| `id` | `id` |
| `title`, `artist`, `language`, `level`, `access` | همان نام‌ها |
| `duration` | `durationMs` |
| `packageVersion`, `packageSizeBytes` | همان نام‌ها |
| `vocabularyCount` / `grammarCount` / `questionCount` … | `counts.vocabulary` / `counts.grammar` / `counts.questions.total` … |
| `hasStory` | `has.story` |
| `packageUrl`, `coverUrl` | پنل |

| کاتالوگ اپ (ری‌ویو) | از `catalog.json` |
|---|---|
| `movieId`, `language`, `titleFa`, `titleEn`, `level`, `summaryFa`, `summaryEn`, `access` | همان نام‌ها |
| `kind` | `work.kind` |
| `cardCount`, `durationMs`, `packageVersion`, `packageSizeBytes` | همان نام‌ها |
| `packageUrl`, `coverUrl` | پنل |

4. فهرست‌های کامل (`vocabulary`، `grammar`، `sentences`، `notes`، `cards`) برای جست‌وجو، صفحهٔ معرفی محتوا، آمار و فیلتر در پنل است؛ لازم نیست همه به کاتالوگ اپ برود.

## در استودیو

- **تب خروجی (آهنگ/ری‌تاک):** بعد از ساخت بسته، ردیف «catalog.json» مسیر فایل را نشان می‌دهد با دو دکمهٔ کپی: کپی مسیر و کپی متن JSON.
- **ری‌ویو:** کادر «نسخهٔ N ساخته شد» مسیر `catalog.json` را زیر مسیر بسته نشان می‌دهد.
- **حذف پروژه:** اگر «پوشهٔ بسته‌ها هم حذف شود» روشن باشد، `catalog.json` هم همراه بسته‌ها حذف می‌شود؛ وگرنه سر جایش می‌ماند.

## آزمون‌ها

- `tests/song-pack-only.test.ts` — فیلدهای آهنگ در برابر `lesson.json`، اسکیما، نبود تاریخ/مسیر/لینک، بازنویسی نشدن فایل بدون تغییر، کپی در stage.
- `tests/reetalk.test.ts`، `tests/pack-check.test.ts` — ری‌تاک: `payload_json` = `catalog.json`، اسکیما، فقط بسته + `catalog.json` + کاور در پوشه.
- `tests/reeview.test.ts` — ری‌ویو: اسکیما، `cardCount`، حذف تکراری واژه‌ها، یکسان بودن `catalog.json` در ساخت دوباره.
- `tests/deterministic-pack.test.ts` — دو کامپیوتر = همان `catalog.json`، و برابر نمونه‌های `contracts/fixtures/catalog/`.
- `tests/contracts.test.ts` — سه نمونه با اسکیما معتبرند، `packageUrl` رد می‌شود، و نمونهٔ ری‌ویو دقیقاً از بستهٔ ثابت `android-packs/reeview/v000002.rdpack` ساخته می‌شود.
