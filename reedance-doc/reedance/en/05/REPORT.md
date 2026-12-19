# گزارش سطح 05 (در حال انجام — ۲ از ۱۱ درس)

## فیلتر محتوا (SONG_DRAFT_AGENT_PROMPT_FA.md §4)

از ۱۵ فایلِ خامِ این سطح، **۴ آهنگ کامل حذف شد** (هیچ JSONی برایشان ساخته نشد) و **۱۱ آهنگ** در فهرستِ ساخت ماند. شماره‌های سطر، مربوط به فایلِ خامِ همان آهنگ است؛ متنِ ناسزاها در این گزارش نقل نشده است.

| آهنگ | دسته | سطرهای شاهد در فایل خام | دلیل، بدون نقل ناسزا |
|---|---|---|---|
| I Can Do It With a Broken Heart | فحش | ۹، ۱۲، ۳۸، ۴۱ | ناسزاهای فهرست §4 در بافتِ وصفی/عامیانه؛ حذفِ کاملِ آهنگ طبق دستور. |
| Lavender Haze | فحش | ۱۰، ۱۴، ۲۹، ۴۵ | ناسزای سانسورشده در چندین سطر (همچنین ۱۳، ۲۸، ۴۴ با damn در نقش ناسزا). |
| The Fate of Ophelia | فحش | ۲۱، ۴۶، ۷۱ | hell در نقشِ ناسزا/تشدید در پرسشِ تکرارشونده؛ نه مکان. |
| The Albatross | مرزی | ۲۵ | ترکیبِ عامیانه با hell در عبارتِ اسمی؛ ابهام در بارِ ناسزایی — اجرای قاعدهٔ شک. |

**نگه داشته‌شده‌ها با بررسی:**

- Anti-Hero خط ۵۰: hell در نقشِ مکان/آخرت است، نه فحش — بدون ابهام نگه داشته شد.
- Opalite خط ۴۲ و Christmas Tree Farm خط ۲۳: inside در بافتِ مکانی است — برچسبِ جنسیِ اسکن، مثبتِ کاذب بود.

## درس‌های ساخته‌شده و نتیجهٔ اعتبارسنج

`npm run validate:draft -- reedance-doc/reedance/en/05 --strict --require-voices`

| آهنگ | نتیجه | آمار |
|---|---|---|
| How Did It End | PASS | `lines=40 vocabulary=117 grammar=15 sentences=3 notes=5 questions=39 practice=8L lexemeCoverage=99%` |
| Anti-Hero | PASS | `lines=61 vocabulary=132 grammar=14 sentences=8 notes=5 questions=42 practice=8L lexemeCoverage=100%` |

نتیجهٔ کلیِ فعلی: **2/2 draft(s) pass (strict)**.

## باقی‌مانده (۹ آهنگ)

Chloe or Sam or Sophia or Marcus، Christmas Tree Farm، Cruel Summer، Elizabeth Taylor، Eyes Open (Taylor's Version)، Fortnight (feat. Post Malone)، If This Was A Movie (Taylor's Version)، Love Story (Taylor's Version)، Opalite — پس از تکمیلِ همه، این گزارش با آمارِ نهایی و `11/11` به‌روز می‌شود.

## ابزار تولید

اسکریپت‌های `reedance-doc/other/scripts/gen/` (استخراج خطوط، ترجمهٔ خودکارِ ساختارهای ثابت، مولِ draft، مخزنِ کارت‌های واژگانِ مشترک) همین‌جا کامیت شده‌اند تا بازتولید هر درس تکرارپذیر باشد.
