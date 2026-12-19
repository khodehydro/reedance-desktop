# گزارش تغییر معماری درس‌های آهنگ — Studio 1.0.76

## تغییرات انجام‌شده در تمام draftها

- **۵۹/۵۹** فایل در سطح‌های `reedance/en/01` و `reedance/en/02` بدون خطای JSON parse شدند.
- کلید ریشهٔ `story` از همهٔ ۵۹ draft حذف شد. سؤال‌های دارای `skillEn: Story comprehension` یا `skillFa: درک داستان` نیز حذف شدند؛ سؤال‌های جایگزینِ دو آهنگ سطح ۰۱ بر اساس خودِ سطرهای ترانه نوشته شدند تا حداقل بانک سؤال حفظ شود.
- هیچ فایل `.story.txt` در repo وجود ندارد.
- قرارداد پیش‌نویس Studio 1.0.76 حفظ شد: `voices` در draft باکس‌ها، متن‌ها و سؤال‌هایشان را نگه می‌دارد، اما `audio` یا زمان‌بندی ندارد. یک take صوتی برای کل تب را Studio هنگام ساخت/ضبط lesson تولید می‌کند؛ فایل صوتی به draft افزوده نشده.
- همهٔ **۲۰۵** متن `scriptFa` در محدودهٔ پرامپت ۱۱۷۰ تا ۲۳۴۰ نویسه قرار دارند. (یک مورد ۱۱۶۸ نویسه بود و به ۱۱۷۱ اصلاح شد.)
- برای سطح ۰۲، ۸۶۹ مثالِ کپی‌شده از متن ترانه با نمونه‌های موجود و خارج از متن همان ترانه جایگزین شدند.
- در `Symmetry`، ترجمهٔ ۱۶ سطر هندی و معنی سه توکن نیز اصلاح شده است.

## نتیجهٔ اعتبارسنجی Studio 1.0.76

- سطح ۰۱: **۱۶/۱۶ پاس در strict**.
- سطح ۰۲: **۴۳/۴۳ پاس در validator عادی، ۰/۴۳ در strict**. strict هنوز اشکالات کیفی دیگری را می‌گیرد (واژه‌نامه، صرف، بانک سؤال و پوشش). این‌ها در `reedance/en/02/REPORT.md` آهنگ‌به‌آهنگ ثبت شده‌اند؛ بنابراین سطح ۰۲ تأیید نهایی strict ندارد.
- گزارش‌های به‌تفکیک هر فایل: [`reedance/en/01/REPORT.md`](../reedance/en/01/REPORT.md) و [`reedance/en/02/REPORT.md`](../reedance/en/02/REPORT.md).

## وضعیت انتشار

تغییر معماری اعمال و اعتبارسنجی شد؛ بااین‌حال، طبق پرامپت Studio 1.0.76، فایل‌های سطح ۰۲ تا رفع QUALITYهای باقی‌مانده نباید با برچسب تأیید strict منتشر شوند.

## بازبینی نهاییِ آهنگ‌به‌آهنگ

این جدول وضعیت اجرای validator و بازبینی انسانی را از هم جدا می‌کند. «PASS در strict» به‌تنهایی به معنی تکمیل چک‌لیست انسانی نیست. بازبینی ۱۰مرحله‌ایِ انسانی در این نوبت برای هیچ‌یک از ۵۹ درس تکمیل نشده است؛ بنابراین همهٔ آن‌ها در ستون بازبینی انسانی `NOT CHECKED` هستند. سطح ۰۲ به‌علاوه به‌علت QUALITYهای باقیمانده `BLOCKED` است.

| سطح | آهنگ | strict | بازبینی انسانی ۱۰مرحله‌ای | یادداشت |
|---|---|---|---|---|
| 01 | A Year Without Rain | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Come & Get It | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | It Ain't Me (with Selena Gomez) | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Kill Em With Kindness | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Let Me Get Me | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Look At Her Now | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Lose You To Love Me | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | My Mind & Me | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Naturally | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | People You Know | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Rare | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Round & Round | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Selfish Love (with Selena Gomez) | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Single Soon | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Who Says | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 01 | Younger And Hotter Than Me | PASS | NOT CHECKED | اعتبارسنجی pass؛ بازبینی دستی کامل نشده. |
| 02 | A Little More | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | American Town | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Azizam | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Bad Habits | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Bloodstream | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Blue | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Boat | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Camera | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Castle on the Hill | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Celestial | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Curtains | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Don't | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Don’t Look Down | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | End Of Youth | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Eyes Closed | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | F64 | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Freedom | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Galway Girl | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Give Me Love | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Happier | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Heaven | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | I Don't Care (with Justin Bieber) | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | I See Fire | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | In Other Words | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Lego House | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Magical | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Merry Christmas | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Old Phone | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Perfect | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Photograph | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Sapphire | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Satellite | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Shape of You | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Shivers | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Sing | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Skeletons | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Supermarket Flowers | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Symmetry | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Tenerife Sea | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | The A Team | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Thinking out Loud | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | Visiting Hours | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
| 02 | You Need Me, I Don't Need You | FAIL | NOT CHECKED | Strict-fail؛ جزئیات در گزارش سطح ۰۲. |
