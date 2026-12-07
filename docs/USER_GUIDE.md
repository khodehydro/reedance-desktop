# راهنمای استفاده — Reedance Studio

## نصب

1. فایل `Reedance-Studio-Setup-1.0.25-x64.exe` را اجرا کنید.
2. چون فایل با گواهی تجاری امضا نشده است، ویندوز SmartScreen هشدار می‌دهد: **More info → Run anyway**.
3. مسیر نصب را انتخاب کنید (نصب برای کاربر جاری، بدون نیاز به دسترسی مدیر).
4. میان‌بر روی دسکتاپ و منوی استارت ساخته می‌شود.

نسخهٔ فایل: `1.0.25` — SHA-256:
`08e024ebcab9aa0b9705350224df21aac5a378957bcc2fbd5bd373aba1c95a4a`

## زبان‌ها

پیش‌نویس‌های **انگلیسی (`en`)، اسپانیایی (`es`)، کره‌ای (`ko`)، ترکی (`tr`)، آلمانی (`de`)، فرانسوی (`fr`) و روسی (`ru`)** پذیرفته می‌شوند (از نسخهٔ 1.0.17). همهٔ امکانات (ویرایش، تایم‌لاین، سینک خودکار داستان، شبیه‌ساز و خروجی) برای هر هفت زبان یکسان است.

- ⚠️ **آلمانی، فرانسوی و روسی هنوز در اپ اندروید نیستند.** اندروید 0.1.3 فقط بسته‌های en/es/ko/tr را نصب می‌کند، بنابراین پروژه‌های de/fr/ru یک هشدار زرد «needs the Android language update» دارند. خروجی گرفته می‌شود، ولی این بسته‌ها را تا انتشار آپدیت زبان اندروید منتشر نکنید. راهنمای ایجنت اندروید: [`docs/prompts/ANDROID_DE_FR_RU_PROMPT_FA.md`](prompts/ANDROID_DE_FR_RU_PROMPT_FA.md).
- `lexemeId` در همهٔ زبان‌ها اسلاگ لاتین است (روسی با آوانویسی، مثل `ru:lyubov`؛ آلمانی `ä→ae`؛ فرانسوی بدون اعراب). قواعد کامل در پرامپت ایجنت محتوا آمده است.
- اگر پیش‌نویس فیلد `level` نداشته باشد، در تب «نمای کلی» سطح A1–C2 را انتخاب کنید؛ تا آن زمان خروجی قفل است.

## ساخت صدا با Gemini (از نسخهٔ 1.0.20)

۱. کلید API را از [aistudio.google.com/api-keys](https://aistudio.google.com/api-keys) بسازید و در **تنظیمات ← ساخت صدا با Gemini TTS** بچسبانید و «ذخیره کلید» را بزنید. کلید فقط روی همین کامپیوتر و رمزگذاری‌شده با ویندوز ذخیره می‌شود.
۲. **«تست اتصال»** را بزنید؛ باید «اتصال برقرار است ✓» بیاید. این تست هیچ سهمیه‌ای مصرف نمی‌کند.
۳. مدل: **Gemini 3.8 Flash TTS** (بهترین کیفیت) یا **Flash-Lite** (سریع‌تر و ارزان‌تر).
۴. شش صدای استودیو: مرد **Puck، Charon، Achird** — زن **Kore، Aoede، Sulafat**. با «نمونه» هر صدا را بشنوید (بار اول یک درخواست، بعد از حافظه).
۵. **ReeTalk:** در تب «نمای کلی» دکمهٔ **«ساخت صدا با Gemini»**. **داستان آهنگ:** در تب «داستان» کنار صوت داستان (اول صوت آهنگ باید اضافه شده باشد).
۶. استودیو برای هر گوینده بر اساس جنسیتش خودکار صدا انتخاب می‌کند (برای هر پروژه ثابت؛ دو گوینده هرگز یک صدا). در پنجره می‌توانید عوضش کنید.
۷. روش ساخت:
   - **یکجا (طبیعی‌تر):** کل مکالمه/داستان در یک درخواست با لحن واقعی گفت‌وگو؛ بعد «سینک خودکار با هوش مصنوعی» را بزنید.
   - **خط به خط (زمان‌بندی دقیق):** هر سطر جدا ساخته و با مکث ثابت چیده می‌شود؛ زمان همهٔ سطرها همان لحظه دقیق ثبت می‌شود و سینک لازم نیست. (درخواست بیشتری مصرف می‌کند.)
۸. سرعت: «طبیعی» یا «کمی آهسته و شمرده».
۹. خروجی همیشه **MP3 با ۱۲۸ کیلوبیت** است و مستقیم روی پروژه قرار می‌گیرد (WAV نه).
- اگر به محدودیت تعداد درخواست بخورید، استودیو خودش صبر می‌کند و دوباره تلاش می‌کند. اگر سهمیهٔ روزانه تمام شود، بخش‌های ساخته‌شده ذخیره می‌مانند و اجرای بعدی از همان‌جا ادامه می‌دهد بدون هزینهٔ دوباره.
- **تبدیل WAV به MP3:** اگر صوت پروژه WAV است، دکمهٔ «تبدیل WAV به MP3» آن را به MP3 ۱۲۸ کیلوبیت تبدیل می‌کند و زمان‌بندی‌ها حفظ می‌شوند.
- در سطح رایگان گوگل ممکن است از متن‌ها برای بهبود مدل استفاده کند.

### چند کلید با جابه‌جایی خودکار (از نسخهٔ 1.0.21)

- در «تنظیمات» بخش ساخت صدا با Gemini، **۱۰ خانهٔ کلید** وجود دارد. پر کردن همه لازم نیست؛ هر تعداد که دارید وارد کنید (هر خانه جدا «ذخیره»، «تست» و «حذف» دارد و «تست همهٔ کلیدها» همه را یکجا بررسی می‌کند).
- استودیو اول با کلیدی کار می‌کند که آخرین بار جواب داده (برچسب «در حال استفاده»). وقتی **سهمیهٔ روزانهٔ** آن تمام شود، همان لحظه و در همان اجرا **خودکار سراغ کلید بعدی** می‌رود. کلید تمام‌شده با برچسب «سهمیهٔ امروز تمام» تا نیمه‌شب آمریکا کنار گذاشته می‌شود و اجراهای بعدی وقت روی آن تلف نمی‌کنند.
- اگر کلیدی به محدودیت تعداد درخواست در دقیقه بخورد هم، به جای صبر کردن، فوراً کلید بعدی استفاده می‌شود. کلید نامعتبر تا وقتی عوضش نکنید کنار می‌ماند.
- در پنجرهٔ ساخت صدا نوشته می‌شود با کدام کلید کار می‌کند و اگر جابه‌جا شد («کلید ۱ سهمیه‌اش تمام شد؛ ادامه با کلید ۲»). در پایان هم کلیدهای استفاده‌شده نمایش داده می‌شود.
- «بازنشانی وضعیت» برچسب «تمام‌شده/نامعتبر» یک خانه را پاک می‌کند (مثلاً بعد از فعال کردن پرداخت).
- ⚠️ **سهمیهٔ گوگل برای هر «پروژه» است، نه هر کلید.** چند کلید از یک پروژه سهمیهٔ مشترک دارند و فایده‌ای ندارند؛ هر کلید را در یک پروژهٔ جدا (در AI Studio: Create API key ← Create project) یا حساب گوگل دیگری بسازید.

### کلیدهای نامحدود در دو دسته (از نسخهٔ 1.0.22)

- سقف ۱۰ کلید برداشته شد: **هر تعداد کلید** که بخواهید اضافه کنید. در کادر «افزودن» می‌توانید چند کلید را یک‌جا بچسبانید (هر کدام در یک خط). کلیدها به ترتیب «کلید ۱، کلید ۲، …» شماره می‌خورند و هر کدام «تست» و «حذف» دارد. کلیدهای نسخهٔ قبل خودکار منتقل می‌شوند.
- دو فهرست جدا با وضعیت سهمیهٔ جدا:
  - **کلیدهای صدا (TTS)** در بخش «ساخت صدا با Gemini TTS» — با سطح رایگان کار می‌کنند.
  - **کلیدهای تصویر** در بخش «ساخت تصویر کاور با Gemini» — ⚠️ مدل‌های تصویر Gemini **سطح رایگان ندارند**؛ پروژهٔ گوگلِ کلید باید پرداخت (billing) فعال داشته باشد. اگر گوگل برای کلیدی «limit: 0» برگرداند، استودیو می‌گوید پرداخت فعال نیست و سراغ کلید بعدی می‌رود.
- یک کلید را می‌شود در هر دو فهرست گذاشت.

## ساخت تصویر کاور ReeTalk با Gemini (از نسخهٔ 1.0.22)

۱. در «نمای کلی» مکالمهٔ ReeTalk دکمهٔ **«ساخت تصویر با Gemini»** را بزنید.
۲. **صحنه (Scene):** «نوشتن صحنه از روی گفت‌وگو» را بزنید؛ مدل متنی رایگان (`gemini-3.8-flash`) گفت‌وگو را می‌خواند و به انگلیسی می‌نویسد دو گوینده چه می‌کنند و حالت چهره‌شان چیست. قواعد: مکان فقط وقتی که در گفت‌وگو مشخص است (وگرنه پس‌زمینهٔ خنثی و انتزاعی)، فقط همان دو گوینده (کسی که فقط درباره‌اش حرف زده می‌شود کشیده نمی‌شود)، منو/گوشی/تابلو بدون نوشتهٔ خوانا. متن را می‌توانید ویرایش کنید؛ برای هر مکالمه به خاطر سپرده می‌شود.
۳. «متن کامل درخواست» همان قالب ثابت شماست: سبک ثابت (گواش زاویه‌دار، سل‌شیدینگ، خط جوهری پررنگ، بدون متن) + صحنه + «Cast continuity» (نام و جنسیت دو گوینده) + محدودیت‌ها (۵:۳، بدون کلاژ، حباب گفت‌وگو، حروف، عدد، لوگو). در صورت نیاز «ویرایش دستی متن کامل».
۴. مدل و وضوح: Nano Banana 2.1 (پیشنهادی؛ 1K حدود ۰٫۰۳۴ دلار، 2K حدود ۰٫۰۵ دلار)، Flash-Lite Image (فقط 1K) یا 3 Pro Image (گران‌تر).
۵. «ساخت تصویر»: جمینی تصویر ۱۶:۹ می‌سازد و استودیو آن را دقیقاً به **۵:۳** برش می‌دهد (در 2K: ‏2560×1536، JPEG). تصویر اول نمایش داده می‌شود و **کاور فعلی تا تأیید شما عوض نمی‌شود**. «ساخت یکی دیگر» نسخهٔ تازه می‌سازد و نسخه‌های قبلی هم قابل انتخاب می‌مانند. «استفاده به‌عنوان کاور» تصویر انتخاب‌شده را ثبت می‌کند (صدای مکالمه باید از قبل وجود داشته باشد).

### تصویرها در پوشهٔ پکیج (از نسخهٔ 1.0.23)

هر تصویری که با Gemini ساخته می‌شود مستقیم در **پوشهٔ پکیج همان مکالمه** ذخیره می‌شود؛ همان پوشه‌ای که فایل‌های `.rdpack`، `latest.json` و پوشهٔ `manifests` در آن هستند:

```
<پوشهٔ خروجی>\<زبان>\<dialogueId>\
    v000001-….rdpack
    latest.json
    manifests\
    cover.jpg                  ← کاور فعلی مکالمه
    generated-covers\
        cover-20261125-143205-ab12cd34.jpg
        cover-20261125-143951-9f0e77c1.jpg
```

- همهٔ تصویرهای ساخته‌شده در `generated-covers` می‌مانند و پاک نمی‌شوند (نام فایل: تاریخ و ساعت ساخت). اگر بعداً یکی از نسخه‌های قبلی را خواستید، کافی است آن را از همین پوشه روی کادر کاور بکشید.
- بعد از «جایگزین کاور فعلی» / «استفاده به‌عنوان کاور»، فایل `cover.jpg` در پوشهٔ پکیج به‌روز می‌شود. در هر خروجی گرفتن هم کاورِ داخل پکیج در کنار آن (`cover.jpg|png|webp`) نوشته می‌شود؛ پس نسخهٔ خوانای کاور همیشه کنار پکیج رمزنگاری‌شده است.
- در پنجرهٔ ساخت تصویر، زیر عنوان نتیجه نام فایل ذخیره‌شده و دکمهٔ **«نمایش در پوشه»** دیده می‌شود.

### کاور در بستهٔ ری‌تاک اختیاری است (از نسخهٔ 1.0.24)

- خروجی ری‌تاک دیگر بدون کاور قفل نمی‌شود. بستهٔ بدون کاور فقط `dialogue.json` و صوت دارد و در `dialogue.json` هم بخش `media.cover` نیست.
- اگر کاور انتخاب کرده باشید، مثل قبل داخل بسته می‌رود و `cover.jpg` هم کنار بسته در پوشهٔ پکیج قرار می‌گیرد؛ همان فایلی که بعداً می‌شود لینکش را به اپ داد تا کاربر قبل از دانلود ببیند.
- در «آمادگی خروجی» ردیف کاور حالا «کاور (اختیاری)» است و جلوی خروجی را نمی‌گیرد.
- **سازگاری با اندروید:** اپ از نسخهٔ **0.1.5** بستهٔ بدون کاور را نصب می‌کند و تصویر را از لینک کاتالوگ (`coverUrl`) نشان می‌دهد. نسخهٔ 0.1.4 و قبل‌تر هنوز دقیقاً یک کاور داخل بسته می‌خواهند. مشخصات تغییر اندروید: `docs/prompts/ANDROID_REETALK_OPTIONAL_COVER_PROMPT_FA.md`.

## «مهم‌ها»ی آهنگ (از نسخهٔ 1.0.26)

برای کاربری که انرژی خواندن کل درس را ندارد، هر آهنگ می‌تواند یک فهرست کوتاه و مرتب از **مهم‌ترین** لغت‌ها، گرامرها، اصطلاح‌ها و جمله‌ها داشته باشد.

- **ویرایش:**
  - تب «یادگیری»، زیرتب **«★ مهم‌ها»**: افزودن، جابه‌جایی ↑↓، برداشتن، و نوشتن دلیل فارسی و انگلیسی برای هر مورد.
  - ستارهٔ ☆/★ کنار هر کارت (در تب‌ها و برگهٔ «بر اساس خط») هم مورد را اضافه یا حذف می‌کند.
- **سقف‌ها:** لغت ۱۲، و گرامر، اصطلاح و جمله هر کدام ۵. پیشنهاد: ۵ تا ۱۰ لغت و ۱ تا ۳ گرامر.
- **همگام با کارت‌ها:** اگر شناسهٔ کارتی را عوض کنید، «مهم‌ها» هم به‌روز می‌شود. اگر کارتی را حذف کنید، از «مهم‌ها» هم برداشته می‌شود.
- **انتشار:**
  - **تنظیمات ← خروجی ← «انتشار «مهم‌ها» در بستهٔ آهنگ»**. پیش‌فرض خاموش است.
  - تا وقتی اپ اندروید 0.1.6 منتشر نشده، خاموش بماند؛ نسخهٔ 0.1.5 درسی را که این فیلد دارد نصب نمی‌کند.
  - وقتی خاموش است، «مهم‌ها» در پروژه می‌ماند ولی در `lesson.json` نوشته نمی‌شود.
- **ایجنت محتوا:**
  - با `docs/prompts/CONTENT_HIGHLIGHTS_PROMPT_FA.md` اول اصول انتخاب را می‌نویسد و در ریپوی محتوا کامیت می‌کند، بعد `highlights` را اضافه می‌کند.
  - `validate:draft --strict` نبودِ آن را خطای کیفی می‌داند.
- **قرارداد:** `docs/interop/SONG_HIGHLIGHTS_FA.md`. پرامپت اندروید: `docs/prompts/ANDROID_SONG_HIGHLIGHTS_PROMPT_FA.md`.

## کشیدن و رهاکردن فایل‌ها و پوشهٔ آخر (از نسخهٔ 1.0.19)

- **کشیدن و رهاکردن (Drag & Drop):** لازم نیست هر بار پنجرهٔ انتخاب فایل را باز کنید؛ فایل را از File Explorer روی بخش مربوط بکشید و رها کنید:
  - **صوت آهنگ / صوت مکالمهٔ ReeTalk** (mp3، m4a، wav) ← روی بخش «صوت» در تب «نمای کلی».
  - **کاور** (jpg، png، webp) ← روی خود کادر کاور.
  - **صوت داستان** (mp3، m4a، wav) ← روی کادر «صدای متن داستان» در تب «داستان».
  - **پیش‌نویس** (`.rddraft.json`) ← هر جای صفحهٔ «کتابخانه».
- وقتی فایلی را روی پنجره می‌کشید، همهٔ بخش‌هایی که فایل می‌پذیرند با خط‌چین مشخص می‌شوند و بخشی که زیر ماوس است می‌گوید با رهاکردن چه می‌شود (مثلاً «رها کنید تا صوت جایگزین شود»). نوع فایل نادرست قرمز نشان داده می‌شود و پذیرفته نمی‌شود. اگر چند فایل با هم بکشید، اولین فایلِ مجاز برداشته می‌شود. فایل مثل قبل در پوشهٔ پروژه کپی می‌شود (بدون تغییر کیفیت) و همهٔ بررسی‌های قبلی انجام می‌شود.
- **پوشهٔ آخر در پنجرهٔ انتخاب فایل ذخیره می‌شود:** هر پنجرهٔ انتخاب، دفعهٔ بعد در همان پوشه‌ای باز می‌شود که آخرین فایلِ همان نوع را از آن انتخاب (یا رها) کرده بودید — حتی بعد از بستن و بازکردن برنامه. صوت، کاور و صوت داستان یک پوشهٔ مشترک دارند (معمولاً کنار هم‌اند)، پیش‌نویس‌ها پوشهٔ خودشان را، و پوشهٔ خروجی و ذخیرهٔ آمار هم جدا به خاطر سپرده می‌شوند. اگر آن پوشه پاک یا فلش جدا شده باشد، آخرین پوشهٔ موجود استفاده می‌شود.
- دکمهٔ **«✨ سینک خودکار با هوش مصنوعی»** ظاهر تازه‌ای دارد و وضعیت مدل را روی خودش نشان می‌دهد: «آماده» (نقطهٔ سبز) وقتی مدل دانلود شده، یا حجم دانلود یک‌باره.

## جریان کار

| مرحله | در برنامه | شرط عبور |
| --- | --- | --- |
| ۱. ورود پیش‌نویس | «ورود پیش‌نویس» → فایل `*.rddraft.json` | ساختار و قواعد محتوایی بدون خطا؛ هیچ timing/مدیایی در فایل نباشد |
| ۲. انتخاب صوت | تب «صوت» → انتخاب فایل از سیستم | کپی محلی، هش SHA-256، کدک و مدت اندازه‌گیری شود |
| ۳. سینک لیریک | تب «تایم‌لاین» → دکمهٔ **توزیع یکنواخت** یا ثبت دستی با `M` | هر سطر زمان شروع دارد، زمان‌ها صعودی و داخل مدت صوت‌اند |
| ۴. خروجی | تب «خروجی» → دکمهٔ **دریافت فایل خروجی** | ساخت `.rdpack` (کلید `enc-main`) + `latest.json` امضاشده؛ بدون هیچ رمزی؛ همه‌ی داخلی بسته با حداکثر سطح DEFLATE فشرده می‌شود |

سینک لیریک (از نسخهٔ 1.0.9): محور تایم‌لاین **از چپ به راست** است و waveform دقیقاً با زمان واقعی فایل هم‌تراز است — طول صوت را خودِ دیکدر صوتی اندازه می‌گیرد و اگر با سربرگ فایل (مثلاً MP3های VBR یا دارای کاور بزرگ) بیش از ۲۵۰ میلی‌ثانیه اختلاف داشت، مقدار دیکدر جایگزین می‌شود. فقط یک خط نارنجی (**نوک پخش**) وجود دارد: با گوش دادن پخش کنید و در لحظهٔ درست **ثبت شروع سطر (M)** را بزنید؛ سطر بعدی خودکار انتخاب می‌شود. **ثبت پایان سطر (E)** پایانِ سطرِ در حال پخش را ثبت می‌کند. این دو دکمهٔ بزرگ در «میز ثبت» زیر waveform کنار متن و ترجمهٔ سطر انتخابی قرار دارند. در جدول سطرها هر سطر دو ستون **شروع** و **پایان** دارد: ⏱ همان زمان را از نوک پخش ثبت می‌کند، می‌توانید زمان را تایپ کنید (Enter) و ▶ صدا را به آن نقطه می‌برد. پایانی که ثبت نکرده‌اید کم‌رنگ و ایتالیک نمایش داده می‌شود: این همان مقداری است که در خروجی پر می‌شود (شروع سطر بعدی، و برای آخرین سطر = پایان صوت). مشکلات (بدون شروع، ترتیب اشتباه، بیرون از صوت، هم‌پوشانی در ReeTalk) کنار همان سطر و روی waveform قرمز نشان داده می‌شوند و قبل از ذخیره جلویشان گرفته می‌شود. سرعت پخش 0.5× تا 1× برای سینک دقیق، بزرگ‌نمایی با دکمه‌ها یا `Ctrl` + چرخ ماوس (حول نشانگر ماوس)، و حلقهٔ A/B برای تکرار یک بازه در دسترس است.

**تایم‌لاین کلیپی (از نسخهٔ 1.0.10، مثل CapCut/InShot)** — هم برای آهنگ و هم برای ReeTalk:
- سطرها در ابتدا روی تایم‌لاین نیستند؛ در فهرست سطرها (سمت راست) با خط‌چین و فیلتر «روی تایم‌لاین نیست» دیده می‌شوند. هر سطر را با ماوس بگیرید (⠿) و روی نوار کلیپ زیر waveform رها کنید؛ پیش‌نمایش آبی محل دقیق را نشان می‌دهد و اگر جا نباشد قرمز می‌شود. `Esc` کشیدن را لغو می‌کند.
- سطرِ رهاشده **انتخاب** می‌شود (کلیپ زرد): دستگیرهٔ چپ = شروع، دستگیرهٔ راست = پایان، و کشیدن بدنهٔ کلیپ آن را با همان طول جابه‌جا می‌کند. هنگام کشیدن، زمان دقیق بالای کلیپ نمایش داده می‌شود.
- با رها کردن سطر بعدی، سطر قبلی **قفل** می‌شود (کم‌رنگ، بدون دستگیره)؛ کلیک یا کشیدن روی آن فقط نوک پخش را جابه‌جا می‌کند و زمانش هرگز عوض نمی‌شود. برای ویرایش دوباره، سطر را در فهرست انتخاب کنید.
- کلیپ هیچ‌وقت از روی همسایه‌هایش رد نمی‌شود. لبه‌ها به نوک پخش و لبهٔ کلیپ‌های دیگر می‌چسبند (🧲؛ نگه‌داشتن `Alt` موقتاً برعکسش می‌کند).
- پنل بازرس: ±۱۰ و ±۱۰۰ میلی‌ثانیه برای هر لبه، تایپ زمان، ⏱ از نوک پخش، «برداشتن از تایم‌لاین» (`Delete`). همهٔ تغییرها با `Ctrl+Z` / `Ctrl+Shift+Z` برمی‌گردند.
- بزرگ‌نمایی تا ۴۰۰۰ پیکسل در ثانیه (هر پیکسل ربع میلی‌ثانیه) بدون به‌هم‌ریختگی: فقط بخش دیده‌شده رسم می‌شود. نوار کوچک پایین (نمای کل فایل) برای پرش سریع است.

**ویرایش بعد از ورود و جایگزینی JSON (از نسخهٔ 1.0.11):**
- **آهنگ:** همهٔ بخش‌ها (متن و توکن‌ها، لغات، گرامر، اصطلاح‌ها و جمله‌ها، سؤال‌ها، داستان) بعد از ورود قابل ویرایش‌اند.
- **ReeTalk:** دو زبانهٔ جدید دارد: **گفت‌وگو و نوبت‌ها** (عنوان، هدف، سطح، نام گوینده‌ها، متن و ترجمهٔ هر نوبت، گوینده، توکن‌ها، افزودن/حذف/جابه‌جایی نوبت) و **آموزش و سؤال** (لغات، گرامر با جدول‌ها، اصطلاحات، سؤال‌ها با مرحله، گزینه‌ها، پاسخ درست و نوبت‌های شاهد). خطاهای هر نوبت یا کارت زیر همان مورد نشان داده می‌شود. شناسهٔ مکالمه، زبان و شناسهٔ گوینده‌ها ثابت می‌مانند.
- دکمهٔ **⟳ جایگزینی JSON** بالای پروژه مثل جایگزینی صوت کار می‌کند: یک فایل تازه برای **همان** آهنگ/مکالمه انتخاب کنید (همان songId/dialogueId و همان زبان).
  - صوت و کاور دست‌نخورده می‌مانند و زمانِ سطرهایی که هنوز وجود دارند حفظ می‌شود.
  - سطرهای تغییرکرده دوباره نیاز به بازبینی دارند و سطرهای جدید باید زمان‌گذاری شوند.
  - پنجرهٔ نتیجه تعداد سطرهای جدید/تغییرکرده/حذف‌شده و **شمارهٔ نسخهٔ بعدی** را نشان می‌دهد؛ خروجی بعدی همیشه نسخهٔ جدید (latest + 1) می‌گیرد.

**مترادف و متضاد (از نسخهٔ 1.0.13):** هر کارت لغت در زبانهٔ «آموزش» دو بخش «مترادف‌ها» و «متضادها» دارد.
- هر کارت حداکثر ۸ مورد دارد. هر مورد این‌ها را دارد: واژه، معنی فارسی و انگلیسی، خوانش فارسی، و «تفاوت ظریف» (مثلاً «رسمی‌تر»).
- با انتخاب «کارت همین آهنگ»، مورد به کارت لغت دیگری از همین آهنگ وصل می‌شود و جاهای خالی از روی آن کارت پر می‌شوند. در اپ، با زدن روی آن مورد کارت همان لغت باز می‌شود.
- **خطاها:** واژه‌ای که خود لغت است، مورد تکراری، واژه‌ای که هم مترادف و هم متضاد است، و پیوند به کارتی که وجود ندارد.
- فهرست خالی در پکیج نمی‌رود. در شبیه‌ساز، کارت لغت چیپ‌های مترادف و متضاد و جدول‌های خود لغت (مثل صرف فعل) را نشان می‌دهد.

**برگهٔ «یادگیری این خط» (از نسخهٔ 1.0.14):** مثل اندروید، که با زدن روی هر خط آهنگ گرامر، نکات و لغات همان خط را یکجا نشان می‌دهد.
- **شبیه‌ساز:** روی متن هر خط کلیک کنید تا همان برگهٔ اندروید باز شود: سه زبانهٔ گرامر | نکات | لغات، با پخش «شنیدن در آهنگ». کلمه‌ای که کارت لغت ندارد با کادر خط‌چین نمایش داده می‌شود (در اپ فقط ترجمهٔ توکنش دیده می‌شود).
- **آموزش ← بر اساس خط** (زبانهٔ پیش‌فرض): فهرست همهٔ خط‌ها با شمارندهٔ G/N/W (گرامر، نکات، لغات)، درصد پوشش آهنگ، و فیلتر «فقط خط‌های بدون گرامر و نکته».
  - **گرامر:** کارت موجود را به خط (و همهٔ تکرارهایش) وصل یا جدا کنید، یا «نکتهٔ گرامری جدید برای این خط» بسازید. مثال کارت جدید از خود خط پر می‌شود.
  - **نکات:** اصطلاح یا جملهٔ موجود را به خط منتقل کنید، یا اصطلاح/جملهٔ جدید بسازید.
  - **لغات:** کلمهٔ بدون کارت را به یکی از کارت‌های موجود وصل کنید.
  - همهٔ کارت‌ها همان‌جا قابل ویرایش‌اند.
- قرارداد کامل: `docs/interop/LINE_LEARNING_SHEET_FA.md`.
- ⚠️ پکیجی که مترادف یا متضاد دارد فقط در اندروید **0.1.2 به بعد** نصب می‌شود. آهنگ‌های بدون این بخش مثل قبل در همهٔ نسخه‌ها نصب می‌شوند.
- قرارداد و راهنمای ایجنت‌ها: `docs/interop/SYNONYMS_ANTONYMS_FA.md`.

**سطرهای زبان دیگر (بج زبان):** اگر بخشی از آهنگ به زبانی غیر از زبان اصلی است (مثلاً یک سطر انگلیسی در آهنگ اسپانیایی)، در زبانهٔ «متن و واژه» برای آن سطر **زبان سطر** را انتخاب کنید.
- آن سطر در تایم‌لاین، شبیه‌ساز و اپ اندروید با بج نام زبان نمایش داده می‌شود.
- **آموزش داده نمی‌شود:** توکن‌هایش واژه نمی‌گیرند و هیچ لغت، گرامر، اصطلاح، جمله یا سؤالی نمی‌تواند به آن ارجاع دهد. استودیو این ارجاع‌ها را هنگام انتخاب زبان برمی‌دارد و جلوی اضافه‌کردنشان را می‌گیرد.
- ترجمهٔ جمله و معنی کلمه‌به‌کلمه حفظ می‌شوند.
- در فایل JSON همان فیلد `language` روی سطر است (مثل اندروید).

**پخش قسمت مربوط به هر کارت (▶):** هر کارت لغت، گرامر، اصطلاح، جمله و سؤال یک دکمهٔ ▶ دارد. این دکمه از اولین شروع تا آخرین پایانِ سطرها/نوبت‌های مربوط را پخش می‌کند و دقیقاً همان‌جا می‌ایستد، مثل سؤال‌های ReeTalk.
- از نسخهٔ 1.0.12، سطرهایی که برای کارت گرامر انتخاب می‌کنید با فیلد `grammar[].lineIds` داخل پکیج هم می‌روند. اپ اندروید از نسخهٔ 0.1.1 روی همهٔ کارت‌های آهنگ و ReeTalk دکمهٔ «شنیدن در آهنگ/مکالمه» دارد.
- ⚠️ نسخهٔ 0.1.0 اندروید پکیجی را که این فیلد را دارد رد می‌کند. آهنگ‌هایی که کارت گرامرشان به هیچ سطری وصل نیست، دقیقاً مثل قبل خروجی می‌گیرند.
- **آهنگ:**
  - لغت ← سطرهایی که توکنشان به آن واژه وصل است؛
  - اصطلاح، جمله و سؤال ← `lineId`؛
  - گرامر ← سطرهایی که در کارت انتخاب می‌کنید. از نسخهٔ 1.0.12 در `lesson.json` به‌صورت `grammar[].lineIds` منتشر می‌شوند.
- **ReeTalk:** در هر کارت «نوبت‌های شاهد» را انتخاب کنید (دکمهٔ «پیدا کردن در مکالمه» نوبت‌هایی را که آن کلمه در آن‌ها آمده پیشنهاد می‌دهد). این پیوندها در `dialogue.json` به‌صورت `evidenceTurnIds` می‌روند.
- در شبیه‌ساز، آهنگ صفحهٔ جدید **کارت‌ها** دارد و کارت‌های ReeTalk دکمهٔ «شنیدن در مکالمه» دارند.
- قرارداد دقیق برای اپ اندروید: `docs/interop/CARD_AUDIO_AND_LINE_LANGUAGE.md`.

**کاور:** فایل کاور بدون هیچ تغییر اندازه یا فشرده‌سازی، بایت‌به‌بایت در پکیج قرار می‌گیرد. زیر پیش‌نمایش، ابعاد واقعی (مثلاً 1600×1600)، فرمت و حجم نمایش داده می‌شود؛ اگر تصویر منبع کمتر از ۵۱۲ پیکسل باشد هشدار می‌دهد (۱۰۲۴ پیکسل یا بیشتر پیشنهاد می‌شود). حداکثر ابعاد: آهنگ 8192، ReeTalk 4096 پیکسل در هر ضلع.

## شبیه‌ساز اندروید (پیش از خروجی)

تب **📱 شبیه‌ساز اندروید** (یا دکمهٔ Simulator بالای پروژه) همان صفحه‌ای را که کاربر روی گوشی می‌بیند با همین زمان‌بندی‌ها نشان می‌دهد — زمان‌ها با همان قاعدهٔ خروجی محاسبه می‌شوند، پس آنچه اینجا می‌بینید همان است که در اپ دیده می‌شود:

- **آهنگ:** صفحهٔ پخش با کاور، لیریکِ در حال پخش که خودکار اسکرول و برجسته می‌شود، سه حالت «فقط متن / ترجمهٔ جمله / کلمه‌به‌کلمه»، دکمهٔ ▶ برای پخش دقیق هر سطر و مینی‌پلیر با سرعت و تم تیره.
- **ReeTalk:** صفحهٔ چت با کاور پیش از شروع، پیام‌هایی که دقیقاً در زمانِ شروع هر نوبت ظاهر می‌شوند، آواتار دو گوینده با چهار حالت (صدا و پیام / بی‌صدا / فقط صدا / نقش‌آفرینی)، نمای فهرست یا دو پیام آخر، پنهان‌کردن پیام‌ها، ترجمهٔ جمله یا کلمه‌به‌کلمه، اندازهٔ متن و رنگ کاغذ (Sepia، Blue، Peach، Mint، Lavender)، به‌علاوهٔ صفحات لغات، گرامر، اصطلاحات و سؤالات (با پخش نوبتِ شاهد).

کنار گوشی، وضعیت آمادگی خروجی و فهرست ایرادهای زمان‌بندی با دکمهٔ رفتن به تایم‌لاین نمایش داده می‌شود.

اگر ۴۰ سطر یا بیشتر دارید، از دکمهٔ «توزیع یکنواخت N سطر» (در تایم‌لاین یا در تب خروجی) استفاده کنید: زمان شروع همهٔ سطرها به‌طور یکنواخت روی مدت صوت پخش می‌شود و بعد فقط سطرهایی که دقیق نیستند را اصلاح می‌کنید.

## بخش داستان

هر آهنگ می‌تواند بخش داستان هم داشته باشد. در تب **«داستان»**:

- **نام داستان** و **صفحات** داستان را می‌نویسید؛ صفحات را ↑/↓ جابه‌جا و حذف می‌کنید.
- هر سطر داستان همان چهار بخش لیریک دارد: **متن**، **ترجمهٔ فارسی**، **ترجمهٔ انگلیسی** و **توکن‌های کلمه‌به‌کلمه** (با دکمهٔ «ساخت خودکار از متن»).
- **صدای متن داستان**: یک فایل صوتی از روی کامپیوتر خودتان (**mp3، m4a یا wav**) را هم مثل صوت آهنگ به پروژه اضافه می‌کنید؛ می‌توانید آن را پخش کنید، حذف کنید یا با دکمهٔ «انتخاب صوت دیگر» عوض کنید. این صدا در خروجی به صورت `story.<نوع>` و در `lesson.json` با شناسه و مدت آن ثبت می‌شود.
- دکمهٔ **صدای صفحه / صدایی این سطر** متن را با صدای سیستم می‌خواند، تا روایت را أثناء نویسه‌کشی بررسی کنید (این فقط پیش‌نمایش است؛ صدایی که در بسته می‌رود، همان فایل انتخابی شماست).
- در خروجی، داستان به شکلی که اپ اندروید می‌خواند (`story.title` + `story.pages` با ترجمه هر سطر و کلمه‌به‌کلمه) وارد `lesson.json` می‌شود. داستانی که هیچ سطری ندارد خارج می‌شود. صفحه‌های بلندتر از ۱۲ سطر خودکار به چند صفحهٔ پشت‌سرهم تقسیم می‌شوند (قرارداد بسته حداکثر ۱۲ سطر در هر صفحه می‌پذیرد).

### سینک خط‌به‌خط داستان با صوت روایت (از نسخهٔ 1.0.15)

وقتی صوت داستان را اضافه کنید، بالای صفحات داستان دو نما ظاهر می‌شود: **«متن داستان»** (همان ویرایشگر قبلی) و **«سینک با صوت»** (با شمارندهٔ زمان‌دار/کل).

- **«سینک با صوت»** دقیقاً همان تایم‌لاین آهنگ است (مثل CapCut/InShot)، فقط با صوت روایت و سطرهای داستان: سطر را از فهرست بگیرید و روی تایم‌لاین رها کنید، فقط باکس انتخاب‌شده قابل جابه‌جایی و کشیدن لبه‌هاست و بقیه قفل‌اند، با Ctrl + چرخ ماوس تا میلی‌ثانیه زوم کنید، یا با گوش‌دادن M (شروع) و E (پایان) بزنید. واگرد/ازنو، «پخش همین سطر» و «توزیع یکنواخت» هم هست.
- کنار هر سطر برچسب صفحه‌اش (مثل «ص۲») آمده است. فقط سطرهایی که متن دارند زمان می‌گیرند.
- **سینک اجباری است:** تا وقتی صوت داستان هست و حتی یک سطر داستان زمان ندارد (یا زمان‌ها نامرتب‌اند، از صوت بیرون می‌زنند یا هم‌پوشانی دارند)، دروازهٔ «سطرهای داستان با صوت داستان سینک شده‌اند» بسته است و خروجی گرفته نمی‌شود. داستان بدون صوت مثل قبل بدون زمان خارج می‌شود.
- **عوض‌کردن یا حذف صوت داستان همهٔ زمان‌های داستان را پاک می‌کند**؛ دوباره انتخاب‌کردن همان فایل زمان‌ها را نگه می‌دارد. حذف یک سطر از داستان فقط زمان همان سطر را پاک می‌کند. زمان‌های داستان جزء هش تایم‌لاین‌اند، پس هر تغییرشان تأیید قبلی را باطل می‌کند.
- در خروجی هر سطر داستان `startMs` و `endMs` می‌گیرد (پایانِ ثبت‌نشده = شروع سطر بعد، سطر آخر = پایان صوت داستان). قرارداد: [`docs/interop/STORY_AUDIO_SYNC_FA.md`](interop/STORY_AUDIO_SYNC_FA.md).
- **شبیه‌ساز اندروید:** در صفحهٔ آهنگ دکمهٔ **«داستان»** کتاب‌خوان داستان را باز می‌کند: سطر در حال خواندن برجسته می‌شود، صفحه هنگام پخش خودش ورق می‌خورد، و با زدن روی هر سطر زمان‌دار پخش از همان‌جا ادامه می‌یابد.
- ⚠️ **ترتیب انتشار:** اپ اندرویدِ فعلی فیلد ناشناخته را رد می‌کند؛ پس بستهٔ داستانِ زمان‌دار فقط روی نسخه‌ای از اندروید نصب می‌شود که این قرارداد را پیاده کرده باشد. پرامپت ایجنت اندروید: [`docs/prompts/ANDROID_STORY_SYNC_PROMPT_FA.md`](prompts/ANDROID_STORY_SYNC_PROMPT_FA.md).

### سینک خودکار داستان با هوش مصنوعی (از نسخهٔ 1.0.16)

در نمای **«سینک با صوت»** دکمهٔ **«✨ سینک خودکار با هوش مصنوعی»** همهٔ سطرهای داستان را خودکار سینک می‌کند. کار روی همین کامپیوتر و با **Whisper large-v3** (بهترین مدل Whisper) انجام می‌شود؛ هیچ صدایی به اینترنت فرستاده نمی‌شود و کلید API لازم نیست.

1. **بار اول:** در پنجرهٔ سینک خودکار «دانلود مدل» را بزنید (حدود **۳٫۱ گیگابایت**، فقط یک بار). اگر اینترنت قطع شد یا «توقف دانلود» را زدید، دفعهٔ بعد از همان‌جا ادامه می‌دهد. فایل بعد از دانلود با SHA-256 رسمی چک می‌شود و در پوشهٔ دادهٔ استودیو (`studio/whisper/models`) می‌ماند.
2. **«شروع سینک خودکار»:** Whisper صدای راوی را گوش می‌دهد، متن سطرهای داستان را با آن جور می‌کند (اشتباه‌شنیدن چند کلمه، جاافتادن یا اضافه‌شدن کلمه مشکلی ایجاد نمی‌کند) و بعد مرز هر سطر را روی **مکث واقعی** موج صدا می‌گذارد؛ شروع هر سطر کمی (۸۰ میلی‌ثانیه) قبل از شروع صدای آن است تا اولین حرف بریده نشود. اگر مکث بین دو سطر کوتاه باشد (تا ۱٫۵ ثانیه)، سطر قبلی تا شروع سطر بعد برجسته می‌ماند تا هایلایت در اندروید چشمک نزند.
3. **نتیجه:** تعداد سطرهای مطمئن و سطرهای «برای بازبینی» نشان داده می‌شود. **«اعمال روی تایم‌لاین»** همهٔ زمان‌ها را یک‌جا می‌گذارد (با Ctrl+Z برمی‌گردد). سطرهای نامطمئن روی تایم‌لاین و در فهرست **زرد** می‌شوند و فیلتر «بازبینی» و دکمهٔ **«سطر بعدیِ بازبینی»** شما را مستقیم به آن‌ها می‌برد. سطر زرد را گوش کنید؛ اگر درست بود «✓ درست است» را بزنید، اگر نه باکس را جابه‌جا کنید (با جابه‌جاکردن، زردی خودش برداشته می‌شود).
4. دروازهٔ خروجی همان قبلی است؛ نتیجهٔ سینک خودکار همیشه با قواعد `story-timed` سازگار است.

- **زبان‌ها:** انگلیسی، ترکی استانبولی، اسپانیایی، آلمانی، روسی، فرانسوی و کره‌ای (و بقیهٔ زبان‌های Whisper). زبان از خود پروژه برداشته می‌شود. حروف ترکی (I/ı، İ/i)، ß آلمانی، ё روسی، آپاستروف فرانسوی و علائم اسپانیایی درست مقایسه می‌شوند؛ کره‌ای هجابه‌هجا جور می‌شود تا فاصله‌گذاری متفاوت Whisper مهم نباشد.
- **سرعت:** مدل روی پردازنده اجرا می‌شود. برای داستان ۲ دقیقه‌ای بسته به CPU چند دقیقه طول می‌کشد. نتیجهٔ تشخیص گفتار برای همان فایل صوتی ذخیره می‌شود، پس اگر بعداً متن داستان را اصلاح کنید و دوباره سینک خودکار بزنید، فوری است («اجرای دوباره» تشخیص را از اول انجام می‌دهد). مدل **large-v3-turbo** (۱٫۶ گیگابایت، حدود ۴ برابر سریع‌تر، کیفیت کمی پایین‌تر) هم در همان پنجره قابل انتخاب است.
- مدل را هر وقت خواستید از پایین همان پنجره («پاک‌کردن این مدل از دیسک») پاک کنید.

### سینک خودکار مکالمهٔ ReeTalk با هوش مصنوعی (از نسخهٔ 1.0.18)

همان دکمهٔ **«✨ سینک خودکار با هوش مصنوعی»** حالا در **تایم‌لاین ReeTalk** هم هست و همهٔ نوبت‌های مکالمه را با صوت اصلی مکالمه سینک می‌کند — همان مدل Whisper large-v3، روی همین کامپیوتر، بدون اینترنت (اگر مدل را برای داستان دانلود کرده‌اید، دوباره دانلود نمی‌شود).

- **پایان هر نوبت = جایی که همان گوینده ساکت می‌شود** (به‌علاوهٔ ۲۲۰ میلی‌ثانیه برای محوشدن هجای آخر)، نه شروع جواب طرف مقابل؛ پس ▶ پخش یک نوبت (و نوبت‌های شاهد کارت‌ها و سؤال‌ها) هیچ‌وقت صدای گویندهٔ دیگر را پخش نمی‌کند. شروع هر نوبت ۸۰ میلی‌ثانیه قبل از شروع صدای گوینده است.
- نوبت‌های خیلی کوتاه («Yes.»، «Okay!»، «No.») هم درست پیدا می‌شوند و با نفس یا صدای اضافه اشتباه گرفته نمی‌شوند.
- **اعمال روی تایم‌لاین** همهٔ نوبت‌ها را یک‌جا می‌گذارد و با **Ctrl+Z** برمی‌گردد. نوبت‌های نامطمئن **زرد** می‌شوند؛ فیلتر «بازبینی» و دکمهٔ **«نوبت بعدیِ بازبینی»** شما را به آن‌ها می‌برد. «✓ درست است» یا جابه‌جاکردن کلیپ زردی را برمی‌دارد.
- دلیل جدید زرد شدن: **«برش با کلمه‌های شنیده‌شده جور نیست»** — اگر مرز روی مکث اشتباه بنشیند (مثلاً جواب خیلی آرام زیر نویز)، استودیو خودش آن را زرد می‌کند تا بی‌صدا غلط نماند.
- قواعد خروجی ReeTalk (ترتیب، بدون هم‌پوشانی، داخل صوت) همیشه رعایت می‌شود.

**دقت (آزمون واقعی ویندوز با خود whisper.cpp و large-v3):** مکالمهٔ ۳۰ نوبتی (۱ دقیقه و ۴۱ ثانیه) با **دو صدای SAPI زن و مرد** و جواب‌های یک‌کلمه‌ای: **۳۰ از ۳۰ نوبت** شروعشان کمتر از ۱۰۰ میلی‌ثانیه با شروع واقعی صدا فاصله دارد (میانه ۵، بیشینه ۳۵ میلی‌ثانیه) و پایانشان هم ۳۰ از ۳۰ (میانه ۱۱، بیشینه ۱۷ میلی‌ثانیه)؛ هیچ نوبتی وارد صدای جواب نمی‌شود. زمان‌های خامِ Whisper به‌تنهایی میانهٔ ۱٫۲ ثانیه خطا داشتند (Whisper شروع کلمه را از پایان کلمهٔ قبل می‌گیرد و مکث را می‌بلعد)؛ موج صدا این را درست می‌کند. زمان پردازش روی CPU چهارهسته‌ای CI حدود ۱۴۰ ثانیه برای همین ۱۰۱ ثانیه صوت (turbo حدود ۹۰ ثانیه، با همان دقت).

کلید رمزنگاری بسته‌ها یک کلید توزیع ثابت (`enc-main`) است که اپ اندروید هم دارد؛ کلید امضا خودکار ساخته می‌شود. بازبینی/تأیید انسانی و چک‌لیست حقوق از جریان کار حذف شده است. فقط سه چیز خروجی را قفل می‌کند: نبودِ صوت، مدت نامشخص، و سطرهای بدون زمان یا زمان‌های نامرتب.

اگر صوت را عوض کنید، همهٔ زمان‌ها پاک می‌شوند و باید دوباره سینک کنید؛ این رفتار عمدی است.
ظاهر برنامه از دکمهٔ ☾/☀ بالای صفحه بین تیره، روشن و «مطابق سیستم» جابه‌جا می‌شود.

## رمز؟ هیچ رمزی وجود ندارد

فایل خروجی را که گرفتید، همان را به اپ اندروید بدهید؛ اپ خودش بازش می‌کند. نه رمزی ساخته می‌شود، نه پرسیده می‌شود، نه جایی کپی می‌کنید.

«تنظیمات → کلید رمزنگاری فایل‌ها» فقط می‌گوید بسته‌ها با کدام کلید رمز می‌شوند: شناسهٔ `enc-main`، منبع کلید و یک اثر انگشت کوتاه (هیچ بایتی از کلید نمایش داده نمی‌شود).

- اگر بج **کلید تستی** را دیدید، یعنی کلید واقعی هنوز نصب نشده و خروجی‌ها فقط برای آزمایش‌اند. فایل کلید را از مالک پروژه بگیرید و با دکمهٔ «وارد کردن فایل کلید» بارگذاری کنید؛ از آن به بعد بج **کلید نصب‌شده** می‌شود و همهٔ خروجی‌ها با کلید انتشار رمز می‌شوند.
- لازم نیست چیزی را در اندروید وارد کنید؛ کلید از قبل داخل خود اپ اندروید است.
- این رمزنگاری جلوی دستکاری و پخش بی‌قاعده را می‌گیرد، ولی DRM نیست: هر دستگاهی که کلید را داشته باشد می‌تواند فایل را باز کند.

جزئیات فنی (قالب بایت‌به‌بایت، منبع کلید، مسیر اندروید) در `docs/CRYPTO.md`.

## انتشار

تب «کتابخانه» هر نسخه، حجم، هش، وضعیت (`ساخته‌شده`/`تأییدشده`/`منتشرشده`/`ناموفق`) و فایل‌های گم‌شده را نشان می‌دهد. «بازبینی آرشیو» فایل‌ها را دوباره اسکن می‌کند. انتشار، `latest.json` میزبانی‌شده روی HTTPS را با امضای محلی مقایسه می‌کند.

## آمار

آمار به تفکیک `targetLanguage` است و واژگان را با `DISTINCT(normalizedKey)` می‌شمارد؛ «جمله» با «سطر لیریک» و «کارت گرامر» با «مفهوم گرامری» یکی نیست. خروجی CSV/JSON از همان صفحه ذخیره می‌شود.

## میان‌برهای تایم‌لاین

`Space` پخش/توقف · `M` گذاشتن **شروع** سطر انتخابی روی نوک پخش و رفتن به سطر بعد · `E` ثبت زمان **پایان** · `P` پخش همان سطر · `Delete` برداشتن سطر از تایم‌لاین · `Ctrl+Z` / `Ctrl+Shift+Z` واگرد/ازنو · `+` / `-` بزرگ‌نمایی، `\` نمایش کل فایل · `←/→` جابه‌جایی نوک پخش ۱۰۰ میلی‌ثانیه (با `Shift` یک ثانیه) · `J/K` یا `↑/↓` سطر قبل/بعد · `Ctrl` + چرخ ماوس برای بزرگ‌نمایی حول ماوس، چرخ ساده برای حرکت افقی.

---

# Reedance Studio — user guide (English)

Install `Reedance-Studio-Setup-1.0.25-x64.exe`, accept the SmartScreen warning (**More info → Run anyway**) because the build is not code-signed, and launch *Reedance Studio*.

The pipeline is deliberately linear: import a content-only `.rddraft.json`, pick the audio from your machine, mark every lyric line on the waveform, then press **Get the output file**. Keys are generated and protected by the app; there is no key picker and no approval ceremony. Export is only blocked by a missing audio file, an unmeasured duration or untimed lines. Replacing the audio clears the marks so stale timings can never be exported. Every byte inside the pack (lesson.json, song audio, cover, story audio) is written with maximum-level DEFLATE, so the `.rdpack` is tighter than a standard ZIP of the same content. Theme: ☾/☀ in the top bar (dark, light, system).

There is no password to create or copy: the studio seals packs with the fixed `enc-main` distribution key that the Android app also carries. Until a real key is provisioned the studio uses the published test key, and those exports are permanently marked as test and must not be published.

Supported target languages are en, es, ko, tr, de, fr and ru (1.0.17). German,
French and Russian work end to end in the studio, but Android 0.1.3 only installs
en/es/ko/tr packs: de/fr/ru projects carry a warning until the Android update
(`docs/prompts/ANDROID_DE_FR_RU_PROMPT_FA.md`) ships. lexemeIds stay ASCII slugs
(Russian transliterated, e.g. `ru:lyubov`). Drafts without a `level` need one
chosen in the overview tab before export unlocks.

Long songs: use **Distribute N lines** (timeline or export tab) to lay a starting grid over the audio, then nudge only the lines that need it. The export error now lists only the technical reasons (audio, duration, timings, content), never review or approval.

No password at all: packs are sealed with the fixed `enc-main` key and the Android app already holds it, so the file opens itself on the phone. `Settings → File encryption key` only shows the key id, its source and a short fingerprint. If the badge says **test key**, load the real key file once with the import button; from then on every export uses the publishing key. See `docs/CRYPTO.md`.

Keyboard: `Space` play/pause, `M` capture the selected line's start and advance, `E` capture the end of the line being played, `P` play the selected line, `←/→` ±100 ms (`Shift` ±1 s), `J/K` or `↑/↓` previous/next line, `Ctrl` + wheel zoom.

**Lyric sync (1.0.9).** The axis runs **left to right** and the waveform is mapped to the real audio time: the decoder measures the duration and replaces the container value when they differ by more than 250 ms (VBR MP3s, big embedded cover art). There is a single orange **playhead**: listen, and press **Capture line start (M)** at the right moment — the next line is selected automatically. **Capture line end (E)** stamps the end of the line being played. Both big buttons live in the capture dock under the waveform next to the selected line's text. Each table row has **Start** and **End** cells: ⏱ stamps from the playhead, typing a time + Enter sets it, ▶ seeks there. An end you did not record is shown faded/italic — that is exactly what the export fills in (next start; last line: audio end). Problems (missing start, out of order, outside the audio, ReeTalk overlap) are flagged on the row and on the waveform and blocked before saving. Use 0.5×–1× speed for precise syncing, zoom with the buttons or `Ctrl` + wheel (anchored on the cursor), and the A/B loop to repeat a span.

**Clip timeline (1.0.10, CapCut/InShot style)** — songs and ReeTalk alike. Lines start *off* the timeline (dashed in the line list, filter "not on timeline"). Grab a line (⠿) and drop it on the clip track under the waveform; a blue ghost previews the exact spot and turns red when there is no room (`Esc` cancels). The dropped line becomes the **selected** clip (yellow): left handle = start, right handle = end, drag the body to move it with the same length, with a live time readout. Dropping the next line **locks** the previous one (faded, no handles): clicking or dragging over it only moves the playhead, never its timing — reselect it in the list to edit it again. Clips never cross their neighbours; edges snap to the playhead and other clip edges (🧲, hold `Alt` to invert). The inspector offers ±10/±100 ms nudges per edge, typed times, ⏱ from the playhead and *Remove from timeline* (`Delete`); everything is undoable (`Ctrl+Z` / `Ctrl+Shift+Z`). Zoom goes to 4000 px/s (0.25 ms per pixel) without breaking — only the visible span is drawn — and the mini-map under the track jumps anywhere in the file.

**Editing after import and Replace JSON (1.0.11).**
- **Songs:** every section stays editable after import.
- **ReeTalk:** two new tabs.
  - **Dialogue & turns:** title, objective, level, speaker names, and each turn's text, translation, speaker and tokens. Turns can be added, removed and reordered.
  - **Learning & questions:** words, grammar with tables, phrases, and questions with stage, options, correct answer and evidence turns.
  - Errors show under the turn or card they belong to.
- **⟳ Replace JSON** works like replacing the audio. Pick an updated file for the *same* song or dialogue (same id and language).
  - Audio, cover and the timings of surviving lines are kept.
  - Changed lines need review again, and new lines need timing.
  - A summary shows the counts and the **next version number**. The next export always gets latest + 1.

**Lines in another language.** In *Lyrics*, set **line language** on a line that is not in the song language.
- The line gets a language badge in the timeline, the simulator and on Android.
- It is **not taught**:
  - its tokens get no lexeme;
  - no word, grammar, phrase, sentence or question may point to it;
  - the studio removes such links when you pick the language and blocks new ones.
- The sentence translation and word-by-word glosses stay.

**▶ on every card.** Words, grammar, phrases, sentences and questions play from the earliest start to the latest end of their linked lines or turns, the same way ReeTalk question evidence plays.
- **Song words** use the lines whose tokens carry the lexeme.
- **Song phrases, sentences and questions** use `lineId`.
- **Song grammar** uses lines you pick. Since 1.0.12 they are exported as `grammar[].lineIds`, which needs Android 0.1.1 or later.
- **ReeTalk cards** use evidence turns, exported as `evidenceTurnIds`.
- In the simulator, songs have a new **Cards** page.
- Android contract: `docs/interop/CARD_AUDIO_AND_LINE_LANGUAGE.md`.

**Synonyms and antonyms (1.0.13).** Every word card has *Synonyms* and *Antonyms* sections.
- Each has up to 8 entries. An entry holds the word, the FA/EN meaning, a Persian reading and an optional nuance note.
- An entry can link to another card of the same song.
- Validation blocks the word itself, duplicates, a word in both lists and unknown links.
- Empty lists are not exported.

**"Learn this line" sheet (1.0.14).** Mirrors Android, where tapping a lyric line shows that line's grammar, notes and words together.
- In the simulator, click a line's text to open the same bottom sheet: Grammar | Notes | Words.
- *Learning → By line* (the default tab) lists every line with G/N/W counts and the song's coverage. For the selected line you can:
  - link a grammar card to the line and all its repeats, or create a new one;
  - move an idiom or sentence onto the line;
  - link a card-less token to an existing word card.
- Contract: `docs/interop/LINE_LEARNING_SHEET_FA.md`.
- Packs that carry these fields need Android 0.1.2 or later.
- Contract and agent guide: `docs/interop/SYNONYMS_ANTONYMS_FA.md`.

**Cover.** The cover file is shipped byte-for-byte — no resize, no recompression. The preview shows its real resolution, format and size, and warns when the source is under 512 px (1024 px or more recommended). Maximum side: 8192 px for songs, 4096 px for ReeTalk (the Android installer limits).

**Android simulator.** The **📱 Android simulator** tab replays the project the way the phone shows it, using the exact export timings: the song player (cover, auto-scrolling active lyric, original / sentence / word-by-word modes, per-line ▶) or the ReeTalk chat (cover before playback, bubbles revealed at each turn start, speaker modes both / mute / listen / role-play, list or last-two view, hide-all, translations, text size and paper colours, plus the words / grammar / phrases / questions pages). A side panel lists export readiness and timing problems with a jump to the timeline.

**Story section.** Every song can also carry a story. In the **Story** tab you write the story title and pages; each page holds lines with the same four fields a lyric line has — text, FA translation, EN translation and word-by-word tokens (use *Rebuild from text*). **Story narration audio**: add an audio file from your own computer (**mp3, m4a or wav**) exactly like the song audio — play, remove or replace it with *Choose another audio*. At export it ships in the pack as `story.<ext>` and is referenced from `lesson.json` with its hash and duration. The **Speak page / Speak line** buttons read the text with the system voice so you can check the narration while authoring (that is only a preview — the audio that ships is the file you selected). At export the story enters `lesson.json` in the shape the Android app reads (`story.title` + `story.pages` with per-line and per-word translations); a story with no lines is left out, and draft pages longer than 12 lines are split into consecutive pages (the pack contract allows 12 per page).

**Story narration sync (1.0.15).** Once a story audio is added, the Story tab gains two views: *Story text* (the editor) and *Sync with audio* (with a timed/total counter). *Sync with audio* is the same CapCut-style timeline as the song — drag a line from the list onto the timeline, only the selected clip is editable, Ctrl + wheel zooms to milliseconds, M/E capture by ear, undo/redo, *Play this line* and *Distribute*. Each line shows its page badge (p2…); only lines with text are timed. **Sync is mandatory:** while a story audio exists, the `story-timed` gate blocks the export until every story line is timed, in order, inside the narration and without overlaps. Replacing or removing the story audio clears all story timings (re-selecting the same file keeps them); deleting a story line drops only its timing; story timings are part of the approval hash. Every exported story line carries `startMs`/`endMs` (missing end = next line's start, last line = end of the narration) — contract: [`docs/interop/STORY_AUDIO_SYNC_FA.md`](interop/STORY_AUDIO_SYNC_FA.md). The simulator's **Story** page highlights the line being read, turns the page by itself while playing and seeks when a timed line is clicked. ⚠️ Current Android rejects unknown fields, so a timed story pack installs only on an Android build that implements the contract — agent prompt: [`docs/prompts/ANDROID_STORY_SYNC_PROMPT_FA.md`](prompts/ANDROID_STORY_SYNC_PROMPT_FA.md).

**Automatic story sync with AI (1.0.16).** *Sync with audio* has a **✨ Auto-sync with AI** button. It runs **Whisper large-v3** (whisper.cpp, shipped with the installer) on this computer — no audio leaves the machine, no API key. First use downloads the model once (3.1 GB, resumable, SHA-256 verified, stored in `studio/whisper/models`). Whisper recognises the narration, the known story text is aligned to it (tolerant to misheard, skipped, merged/split and hallucinated words; Korean per syllable; Turkish I/ı/İ/i, German ß, Russian ё, French apostrophes and Spanish accents normalised), and every boundary is snapped to the real pause in the waveform (start = voice onset − 80 ms; pauses up to 1.5 s keep the previous line highlighted). *Apply to the timeline* sets every line as one undoable edit; doubtful lines turn **yellow** (filter *Review*, *Next to review*, ✓ *OK* or move the clip to clear). The recognition is cached per narration + model, so re-aligning after text edits is instant; *Run again* re-recognises. **large-v3-turbo** (1.6 GB, ~4× faster) can be chosen in the same dialog. The output always satisfies the `story-timed` gate.

**Automatic ReeTalk dialogue sync with AI (1.0.18).** The ReeTalk timeline has the same **✨ Auto-sync with AI** button: Whisper large-v3 (same local model, no re-download) aligns every turn to the dialogue audio. In dialogue mode **a turn ends where its own speaker stops** (voice offset + 220 ms tail), not where the reply starts, so ▶ on a turn (and the evidence turns of cards/questions) never plays the other speaker; starts are the voice onset − 80 ms. One-word turns ("Yes.", "Okay!") are never mistaken for a breath. *Apply* is one undoable edit; doubtful turns turn yellow (*Review* filter, *Next turn to review*). New flag reason **off-voice**: a cut that does not contain the words Whisper heard (the waveform snapped to the wrong pause) is always shown yellow. Real-engine check (Windows CI, whisper.cpp + large-v3): a 30-turn, 1 min 41 s dialogue with **two SAPI voices (female/male)** and short replies — **30/30 turn starts within 100 ms** of the true voice onset (median 5 ms, max 35 ms), **30/30 turn ends within 100 ms** of the speaker's offset + tail (median 11 ms, max 17 ms), no turn reaching into the reply (Whisper alone: median 1.2 s off). ~140 s on a 4-thread runner; turbo ~90 s with the same accuracy.

**Gemini voice generation (1.0.20).** Settings → *Gemini voice generation (TTS)*: paste your Google AI Studio API key (stored encrypted with Windows DPAPI, only ever sent to Google), press **Test connection** (lists the models, spends no quota) and choose *Gemini 3.8 Flash TTS* or *Flash-Lite*. The ReeTalk *Overview* and the song *Story* tab get a **Generate voice with Gemini** button. Voices are cast automatically from three male (Puck, Charon, Achird) and three female (Kore, Aoede, Sulafat) voices by speaker gender, stable per project and never shared by both speakers; you can override them. *All at once* sends one multi-speaker request (then run Auto-sync); *Line by line* generates each turn/line and writes exact timings at once. The result is always a 128 kbps MP3 imported into the project. Finished clips are cached locally, so rate limits are waited out automatically and a re-run after an exhausted daily quota costs nothing for what was already made. *Convert WAV to MP3* re-encodes existing WAV audio and keeps the timings.

**Ten API keys with automatic switching (1.0.21).** Settings has ten optional key slots (each with Save / Test / Remove, plus *Test all keys*). The key that worked last is used first; when its daily quota runs out the next filled slot takes over within the same run, and the used-up key is marked *quota used up* until midnight Pacific. Per-minute rate limits also switch keys instead of waiting; rejected keys are skipped until replaced; *Reset state* clears a slot's mark. Google quotas are per Cloud project, so create each key in a separate project.

**Unlimited keys in two lists, and Gemini cover images (1.0.22).** Each key list now holds any number of keys (paste several at once, one per line; numbered by position; 1.0.21 keys carry over). Speech keys and image keys are separate lists with separate quota state. ReeTalk *Overview* → **Generate cover with Gemini**: *Write the scene from the dialogue* (free `gemini-3.8-flash`; only the two speakers, a venue only when established, people merely discussed never drawn; editable and remembered per dialogue), then *Generate image* sends the fixed house-style prompt (angular gouache / cel-shading, no text, landscape 5:3) to Nano Banana 2.1 (or Flash-Lite Image / 3 Pro Image). The 16:9 result is cut to an exact 5:3 JPEG and previewed; the current cover is kept until *Use as cover*. Image models have no free tier — the image key's project needs billing (~$0.034 per 1K, ~$0.050 per 2K image). **Since 1.0.23** every generated image is saved in the dialogue's package folder (`<archive>/<lang>/<dialogueId>/generated-covers/cover-YYYYMMDD-HHMMSS-<id>.jpg`, kept, never pruned), and a readable `cover.jpg` sits next to the `.rdpack` files and `latest.json` — updated when a cover is applied and on every export. *Show in folder* in the dialog opens it. **Since 1.0.24 the cover is optional in ReeTalk packs:** without one the pack is `dialogue.json + audio` (no `media.cover`), the *Cover (optional)* readiness row never blocks the export, and a selected cover still ships inside the pack. Android 0.1.5 and later install cover-less ReeTalk packs and show the catalog `coverUrl`; 0.1.4 and older still require the cover (`docs/prompts/ANDROID_REETALK_OPTIONAL_COVER_PROMPT_FA.md`).

**Drag & drop and remembered folders (1.0.19).** Files can be dragged from Explorer straight onto their zone instead of using the file dialog: song / ReeTalk audio onto the *Audio* section of *Overview*, the cover onto the cover box, the story audio onto the *Story narration audio* box, and a `.rddraft.json` anywhere on the *Library* page. While dragging, every zone is outlined and the one under the pointer says what the drop will do; wrong file types are shown red and refused; with several files the first allowed one is used. The import is exactly the same as from the dialog (byte-for-byte copy, same checks). Every file dialog now **opens in the folder you last picked (or dropped) that kind of file from**, across restarts: audio, cover and story audio share one folder, drafts, output folders and saved reports each remember their own; a folder that no longer exists falls back to the last one that does. The **✨ Auto-sync with AI** button was redesigned and shows the model state (green *Ready*, or the one-time download size).

**Song highlights (1.0.26).** Each song can carry a short, ordered list of its most useful items: words (max 12), and grammar, idioms and sentences (max 5 each). A learner with little energy can study just those.
- **Editing:** use *Learning → ★ Highlights* to add, reorder, remove, and give each entry an optional Persian and English reason. The ☆/★ star on every card does the same.
- **Sync with cards:** if you rename a card's id, its highlight follows. If you delete a card, its highlight is removed too.
- **Publishing:** highlights reach `lesson.json` only when *Settings → Output → Publish highlights* is on. It is off by default. Leave it off until Android 0.1.6 ships, because 0.1.5 rejects lessons that contain the key.
- **Content agent:** `docs/prompts/CONTENT_HIGHLIGHTS_PROMPT_FA.md` has it first commit its own selection-principles doc, then add highlights.
- **Docs:** the contract is `docs/interop/SONG_HIGHLIGHTS_FA.md`, and the Android spec is `docs/prompts/ANDROID_SONG_HIGHLIGHTS_PROMPT_FA.md`.
