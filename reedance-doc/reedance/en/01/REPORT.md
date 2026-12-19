# گزارش بازبینی سطح 01 (Studio 1.0.76)

## مهاجرت معماری انجام‌شده

- کلید `story` از همهٔ draftهای این سطح حذف شده؛ سؤال‌های «Story comprehension» حذف شده‌اند. فایل `.story.txt` جداگانه‌ای در repo نیست.
- `voices` در draft همان باکس‌های متنی (`scriptFa`, examples, checks, links) را نگه می‌دارد؛ `audio`/زمان روی کلید `voices` یا باکس‌ها اضافه نشده. مطابق قرارداد Studio 1.0.76، یک take برای همهٔ باکس‌ها هنگام ساخت lesson/pack تولید می‌شود.
- متن لیریک و شناسهٔ سطرها دست‌نخورده مانده‌اند.

## آهنگ‌های بدون درس

این گزارش فقط ۱۶ درس موجود را پوشش می‌دهد، نه تمام فایل‌های منبع سطح ۰۱. **۱۷ آهنگ دیگر عمداً درس ندارند**؛ وضعیت و دلیل هرکدام در [گزارش فیلتر محتوایی](../../../other/drafts/en/01/REPORT.md#آهنگ‌های-کنارگذاشته‌شده) ثبت شده‌اند: Bad Liar، Bluest Flame، Feel me، good for you، How Does It Feel To Be Forgotten، Ice Cream، Love On، Love You Like A Love Song، Me & My Girls، Me & The Rhythm، Perfect، Same Old Love، Scared Of Loving You، Sunset Blvd، Talk، The Heart Wants What It Wants و Wolves.

## آهنگ‌های بدون درس

این گزارش فقط ۱۶ درس موجود را پوشش می‌دهد، نه تمام فایل‌های منبع سطح ۰۱. **۱۷ آهنگ دیگر عمداً درس ندارند**؛ وضعیت و معیار فیلتر هرکدام در [گزارش فیلتر محتوایی](../../../other/drafts/en/01/REPORT.md#آهنگ‌های-کنارگذاشته‌شده) ثبت شده‌اند: Bad Liar، Bluest Flame، Feel me، good for you، How Does It Feel To Be Forgotten، Ice Cream، Love On، Love You Like A Love Song، Me & My Girls، Me & The Rhythm، Perfect، Same Old Love، Scared Of Loving You، Sunset Blvd، Talk، The Heart Wants What It Wants و Wolves.

## اعتبارسنجی

`npm run validate:draft -- reedance/en/01 --strict --require-voices --baseline /tmp/current-baseline-01` (Studio 1.0.76).

نتیجه: **16/16 در strict پاس شدند؛ baseline نیز با changedLines=0 حفظ شد.**

| آهنگ | نتیجه | آمار validator | QUALITY / هشدارهای مهم |
|---|---|---|---|
| A Year Without Rain | PASS | `lines=52 foreignLines=0 vocabulary=103 grammar=24 sentences=23 notes=5 questions=41 practice=9L/3S/3lv/10e lexemeCoverage=94% relatedWords=57 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:58 voiceChecks=8` | — |
| Come & Get It | PASS | `lines=62 foreignLines=3 vocabulary=77 grammar=22 sentences=17 notes=4 questions=38 practice=9L/3S/3lv/10e lexemeCoverage=90% relatedWords=54 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:59 voiceChecks=8` | — |
| It Ain't Me (with Selena Gomez) | PASS | `lines=58 foreignLines=0 vocabulary=71 grammar=18 sentences=12 notes=5 questions=31 practice=9L/3S/3lv/10e lexemeCoverage=95% relatedWords=29 lineSheets=98% highlights=10w/3g/5s voices=4 box(es) ~6:42 voiceChecks=8` | — |
| Kill Em With Kindness | PASS | `lines=44 foreignLines=0 vocabulary=60 grammar=20 sentences=16 notes=3 questions=38 practice=9L/3S/3lv/10e lexemeCoverage=100% relatedWords=39 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:54 voiceChecks=8` | — |
| Let Me Get Me | PASS | `lines=39 foreignLines=0 vocabulary=78 grammar=16 sentences=11 notes=3 questions=32 practice=9L/3S/3lv/10e lexemeCoverage=95% relatedWords=36 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:52 voiceChecks=8` | — |
| Look At Her Now | PASS | `lines=63 foreignLines=0 vocabulary=90 grammar=30 sentences=19 notes=3 questions=37 practice=9L/3S/3lv/10e lexemeCoverage=92% relatedWords=58 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:21 voiceChecks=8` | — |
| Lose You To Love Me | PASS | `lines=63 foreignLines=0 vocabulary=79 grammar=25 sentences=19 notes=4 questions=35 practice=9L/3S/3lv/10e lexemeCoverage=100% relatedWords=61 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:35 voiceChecks=8 synced=63/63` | — |
| My Mind & Me | PASS | `lines=32 foreignLines=0 vocabulary=90 grammar=25 sentences=19 notes=4 questions=39 practice=9L/3S/3lv/10e lexemeCoverage=95% relatedWords=55 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:42 voiceChecks=8 synced=26/32` | — |
| Naturally | PASS | `lines=48 foreignLines=0 vocabulary=62 grammar=18 sentences=16 notes=4 questions=35 practice=9L/3S/3lv/10e lexemeCoverage=99% relatedWords=30 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:43 voiceChecks=8 synced=46/48` | — |
| People You Know | PASS | `lines=60 foreignLines=0 vocabulary=61 grammar=21 sentences=16 notes=4 questions=36 practice=9L/3S/3lv/10e lexemeCoverage=92% relatedWords=34 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:31 voiceChecks=8 synced=46/60` | — |
| Rare | PASS | `lines=64 foreignLines=0 vocabulary=78 grammar=24 sentences=19 notes=4 questions=41 practice=9L/3S/3lv/10e lexemeCoverage=97% relatedWords=52 lineSheets=98% highlights=10w/3g/5s voices=5 box(es) ~8:58 voiceChecks=11 synced=57/64` | — |
| Round & Round | PASS | `lines=63 foreignLines=0 vocabulary=87 grammar=25 sentences=19 notes=5 questions=42 practice=9L/3S/3lv/10e lexemeCoverage=98% relatedWords=54 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:20 voiceChecks=8 synced=58/63` | — |
| Selfish Love (with Selena Gomez) | PASS | `lines=38 foreignLines=14 vocabulary=35 grammar=14 sentences=9 notes=4 questions=30 practice=9L/3S/3lv/9e lexemeCoverage=89% relatedWords=17 lineSheets=96% highlights=10w/3g/5s voices=4 box(es) ~6:47 voiceChecks=8 synced=35/38` | — |
| Single Soon | PASS | `lines=62 foreignLines=0 vocabulary=79 grammar=24 sentences=17 notes=4 questions=38 practice=9L/3S/3lv/10e lexemeCoverage=99% relatedWords=38 lineSheets=100% highlights=10w/3g/5s voices=5 box(es) ~9:22 voiceChecks=10 synced=41/62` | — |
| Who Says | PASS | `lines=58 foreignLines=0 vocabulary=88 grammar=22 sentences=18 notes=5 questions=37 practice=9L/3S/3lv/10e lexemeCoverage=94% relatedWords=52 lineSheets=98% highlights=10w/3g/5s voices=4 box(es) ~6:28 voiceChecks=8 synced=56/58` | — |
| Younger And Hotter Than Me | PASS | `lines=31 foreignLines=0 vocabulary=74 grammar=19 sentences=9 notes=3 questions=30 practice=9L/3S/3lv/10e lexemeCoverage=99% relatedWords=27 lineSheets=100% highlights=10w/3g/5s voices=4 box(es) ~6:36 voiceChecks=8 synced=26/31` | — |

## نکتهٔ قرارداد صوتی

در پیش‌نویس صوت یا مسیر فایل صوتی ذخیره نمی‌شود. باکس‌ها جداگانه از نظر متن آموزشی می‌مانند، اما Studio صدای واحد `voice.<ext>` را برای کل تب تولید/ضبط می‌کند.
