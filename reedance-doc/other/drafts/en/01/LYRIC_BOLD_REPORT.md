# گزارش Bold لیریک — `en/01` (Selena Gomez)

> پرامپت: `other/docs/prompts/CONTENT_LYRIC_BOLD_PROMPT_FA.md` · دامنه: `reedance/en/01` (۱۶ آهنگ) · Studio 1.0.33 (`07a965b`)
> اعتبارسنجی: `node --import tsx other/scripts/validate-draft.ts reedance/en/01 --strict --baseline /tmp/orig-en-01`

## ۱. نتیجه

**این مرحله در این دور تغییر لازم نداشت و هیچ فایلی ویرایش نشد.** لیریکِ هر ۱۶ آهنگ از قبل کامل بود: هر ۱۰ کارتِ `highlights.vocabulary` در همهٔ تکرارها و شکل‌های صرف‌شده روی سطرهای زبان آهنگ `lexemeId` دارد.

| مورد | مقدار |
| --- | --- |
| آهنگ‌ها | ۱۶ |
| جاهای Bold لیریک (کل) | **۵۳۷** (قبل = بعد) |
| توکن لیریکِ تازه‌وصل‌شده | **۰** |
| QUALITY `is the key word … but has no lexemeId` | **۰** |
| QUALITY `is not linked from any lyric token …` | **۰** |
| QUALITY `highlights is missing` | **۰** |
| ERROR | **۰** |

## ۲. جدول آهنگ‌ها

| آهنگ | `songId` | واژه‌های مهم | جاهای Bold لیریک قبل → بعد | توکن تازه‌وصل‌شده | اعتبارسنج |
| --- | --- | --- | --- | --- | --- |
| A Year Without Rain | `selena-gomez-a-year-without-rain` | 10 | 37 → 37 | ۰ | ✓ pass (strict) |
| Come & Get It | `selena-gomez-come-get-it` | 10 | 36 → 36 | ۰ | ✓ pass (strict) |
| It Ain't Me (with Selena Gomez) | `selena-gomez-it-ain-t-me-with-selena-gomez` | 10 | 20 → 20 | ۰ | ✓ pass (strict) |
| Kill Em With Kindness | `selena-gomez-kill-em-with-kindness` | 10 | 34 → 34 | ۰ | ✓ pass (strict) |
| Let Me Get Me | `selena-gomez-let-me-get-me` | 10 | 29 → 29 | ۰ | ✓ pass (strict) |
| Look At Her Now | `selena-gomez-look-at-her-now` | 10 | 19 → 19 | ۰ | ✓ pass (strict) |
| Lose You To Love Me | `selena-gomez-lose-you-to-love-me` | 10 | 27 → 27 | ۰ | ✓ pass (strict) |
| My Mind & Me | `selena-gomez-my-mind-me` | 10 | 26 → 26 | ۰ | ✓ pass (strict) |
| Naturally | `selena-gomez-naturally` | 10 | 57 → 57 | ۰ | ✓ pass (strict) |
| People You Know | `selena-gomez-people-you-know` | 10 | 27 → 27 | ۰ | ✓ pass (strict) |
| Rare | `selena-gomez-rare` | 10 | 48 → 48 | ۰ | ✓ pass (strict) |
| Round & Round | `selena-gomez-round-round` | 10 | 21 → 21 | ۰ | ✓ pass (strict) |
| Selfish Love (with Selena Gomez) | `selena-gomez-selfish-love-with-selena-gomez` | 10 | 35 → 35 | ۰ | ✓ pass (strict) |
| Single Soon | `selena-gomez-single-soon` | 10 | 66 → 66 | ۰ | ✓ pass (strict) |
| Who Says | `selena-gomez-who-says` | 10 | 38 → 38 | ۰ | ✓ pass (strict) |
| Younger And Hotter Than Me | `selena-gomez-younger-and-hotter-than-me` | 10 | 17 → 17 | ۰ | ✓ pass (strict) |

ستون «Bold لیریک» یعنی تعداد توکن‌های لیریکِ زبان آهنگ که `lexemeId`شان یکی از ۱۰ کارتِ واژهٔ مهم است (یعنی همان چیزی که در اپ Bold دیده می‌شود).

## ۳. چه چیزی بررسی شد

برای هر ۱۶ فایل، برای هر ۱۰ کارتِ واژهٔ مهم:
1. همهٔ شکل‌های سطحیِ آن کارت در لیریک پیدا شد (`lemma`، `normalizedKey`، شکل‌های صرفی و جمع، حرف بزرگ/کوچک، علامت‌ها).
2. تأیید شد که هر تکرار `lexemeId` همان کارت را دارد.
3. `highlights` دست نخورد (دور پیشین، `e823f5e`).

نتیجه: هیچ واژهٔ مهمی بدون توکنِ وصل‌شده نبود و هیچ تکرارِ بی‌پیوندی پیدا نشد؛ بنابراین «فهرست تغییرها» خالی است.

## ۴. موارد مرزی — هم‌نویسه‌ها

همهٔ توکن‌های لیریک که **عمداً** بی‌پیوند مانده‌اند صداهای آوازی و نام‌های خاص‌اند (کارت ندارند و ساختنِ کارت برایشان آموزشی نیست):

| آهنگ | توکن‌های بی‌پیوند |
| --- | --- |
| A Year Without Rain | `Oh`، `Oh-oh`، `Ooh`، `Ooh-ooh`، `Woah` |
| Come & Get It | `Na-na-na-na` |
| It Ain't Me | `Ah-ooh`، `Oh`، `Bowery`، `Libertines` |
| Let Me Get Me | `Oh`، `Ooh` |
| Look At Her Now | `Mm`، `Mm-mm(-mm)`، `Ah` |
| My Mind & Me | `Ah` |
| Naturally | `Mm`، `Mmm` |
| People You Know | `Dum-dum-dum`، `Da-da-dum(-dum)`، `Ooh` |
| Rare | `Ah`، `Ah-ha`، `Mmm`، `Ooh` |
| Round & Round | `Ooh-woah` |
| Selfish Love | `Yeah`، `Ayy`، `DJ`، `Snake` |
| Single Soon | `Ha-ah` |
| Who Says | `Na-na-na-na(-na)` |
| Younger And Hotter Than Me | `X`، `Sharpie` |
| Kill Em With Kindness، Lose You To Love Me | — (همهٔ توکن‌ها وصل‌اند) |

## ۵. واژه‌های مهمی که در لیریک نیامده‌اند

هیچ. هر ۱۰ کارتِ واژهٔ مهم در هر ۱۶ آهنگ دست‌کم یک توکنِ وصل‌شده در لیریک دارد (QUALITYِ `is not linked from any lyric token` صفر است).

## ۶. QUALITYهای غیرمرتبطِ از قبل موجود

در حوزهٔ لیریک هیچ QUALITYای نبود. تنها QUALITYهای نسخهٔ اصلی مربوط به مرحلهٔ داستان بودند (۴۷ مورد «story word … has no lexemeId») که در `STORY_BOLD_REPORT.md` و `SONG_UPDATE_REPORT.md` آمده است.
