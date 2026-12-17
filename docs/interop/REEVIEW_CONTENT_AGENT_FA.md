# راهنمای عامل محتوا — ReeView (یادگیری زبان با فیلم و انیمیشن)

> **نسخهٔ راهنما:** ۱
> **با کدام نسخه هماهنگ است:** استودیو ۱.۰.۵۱ به بعد و قرارداد `urn:reedance:reeview:v1`.
> **مرجع فنی:** اسکیما `contracts/reeview.schema.json` و قوانین `src/shared/reeview.ts` در ریپوی `khodehydro/reedance-desktop`.
> **اولین کار:** «Iyanu: The War of Twin Princes». بخش ۱۱ همهٔ نکته‌های اختصاصی این انیمیشن را دارد.

این راهنما همهٔ چیزی است که برای ساختن جیسون ReeView لازم داری. آن را از اول تا آخر بخوان و دقیقاً اجرا کن. هر عدد و هر قانون این‌جا همان چیزی است که استودیو و اعتبارسنج بررسی می‌کنند. جیسونی که خطا داشته باشد، اصلاً وارد استودیو نمی‌شود.

---

## ۰. خلاصه در یک نگاه

| موضوع | قانون |
| --- | --- |
| ورودی تو | فایل زیرنویس زبان اصلی (`.srt`) در پوشهٔ همان انیمیشن |
| خروجی تو | **دقیقاً یک فایل JSON** کنار همان زیرنویس، در **همان پوشه** |
| نام فایل | نام زیرنویس + `.reeview.json` (مثلاً `Iyanu The War of Twin Princes.reeview.json`) |
| پوشهٔ جدید | **ممنوع.** هیچ پوشه یا فایل دیگری نساز و زیرنویس را تغییر نده |
| تعداد کارت | **۵ تا ۳۵**، بسته به مدت فیلم: `round(دقیقه ÷ ۲٫۵)` در بازهٔ ۵ تا ۳۵ (بخش ۳) |
| هر کارت | یک **بازهٔ پیوسته** از ویدئو که **۲ تا ۵ جمله** دارد |
| زمان‌ها | میلی‌ثانیهٔ مطلق از اول فیلم، **مستقیم از زیرنویس** (بخش ۵) |
| محتوای هر کارت | ترجمهٔ جمله‌به‌جمله، کلمه‌به‌کلمه (tokens)، واژگان، گرامر، جمله‌ها و اصطلاحات (`sentences`)، نکته‌ها، تمرین |
| زبان توضیح‌ها | فارسی (کاربر فارسی‌زبان است)؛ انگلیسی ساده به‌عنوان دوم |
| پیش از تحویل | `npm run validate:draft -- "<فایل>" --strict` باید بدون هیچ ERROR و QUALITY رد شود (بخش ۱۳) |

**بعداً با این جیسون چه می‌شود؟** اپراتور جیسون و فیلم کامل را در استودیو وارد می‌کند. اگر زمان‌ها کمی جابه‌جا باشند، روی تایم‌لاین درستشان می‌کند و با یک کلیک همهٔ کارت‌ها را از فیلم می‌بُرد. در اپ اندروید، کاربر کارت را می‌بیند و روی هر جمله می‌زند. **فقط صدای همان جمله** از خود فیلم پخش می‌شود، بدون تصویر. پس دقت زمان جمله‌ها از همه چیز مهم‌تر است.

---

## ۱. فایل‌ها و محل‌ها

```
reedance-doc/
└── reeview/
    └── Iyanu The War of Twin Princes/                  ← پوشهٔ انیمیشن (کاربر ساخته)
        ├── Iyanu The War of Twin Princes.srt           ← ورودی (دست نزن)
        └── Iyanu The War of Twin Princes.reeview.json  ← خروجی تو (همین یک فایل)
```

- **مسیر:** جیسون را **فقط** در پوشهٔ خود انیمیشن، کنار فایل `.srt` بگذار. **هیچ پوشهٔ جدیدی نساز**، نه `json/`، نه `out/`، نه چیز دیگر.
- **نام فایل:** نام فایل زیرنویس بدون `.srt` و بعد `.reeview.json`. فاصله‌ها و حروف بزرگ نام همان‌طور می‌مانند.
- **فایل‌های کمکی:** اسکریپت کمکی (پیوست الف)، کلون ریپوی استودیو و هر فایل موقت دیگر را **بیرون از ریپو** بگذار (مثلاً `/tmp`) و کامیت نکن.
- **انیمیشن‌های بعدی:** هر انیمیشن پوشهٔ خودش را دارد و همین الگو تکرار می‌شود. اگر در یک پوشه چند زیرنویس بود، زیرنویس **زبان اصلی** فیلم را بردار. اگر معلوم نبود، بپرس.
- **فرمت فایل:** UTF-8 **بدون BOM**، فرورفتگی ۲ فاصله و پایان خط LF. این‌ها را رعایت کن، حتی اگر خود زیرنویس BOM و CRLF داشته باشد (زیرنویس Iyanu هر دو را دارد).
- **کامیت:** بعد از عبور از اعتبارسنج، فقط همین یک فایل را کامیت و پوش کن.

---

## ۲. مراحل کار، به ترتیب

1. **خواندن زیرنویس.** زیرنویس را کامل بخوان و داستان، شخصیت‌ها و صحنه‌ها را بفهم.
2. **اجرای اسکریپت کمکی.** اسکریپت پیوست الف را در `/tmp` ذخیره و اجرا کن:
   - `python3 /tmp/srt_tool.py "<film>.srt"` همهٔ cueها را با میلی‌ثانیه و فاصله‌ها چاپ می‌کند.
   - `python3 /tmp/srt_tool.py "<film>.srt" blocks` «بلوک‌های گفتار» بین مکث‌های واقعی را چاپ می‌کند. این بلوک‌ها نامزدهای طبیعی کارت‌اند.
3. **تعداد کارت.** تعداد هدف را از مدت فیلم حساب کن (بخش ۳).
4. **انتخاب صحنه‌ها.** صحنه‌ها را با معیارهای بخش ۶ انتخاب کن و در کل فیلم پخش کن. ممنوعه‌ها را کنار بگذار.
5. **ساختن جمله‌ها.** برای هر کارت، جمله‌ها (lines) را از cueها بساز (بخش ۴). زمان جمله‌ها و کارت را دقیق بگذار؛ برای مرز کارت از `srt_tool.py <film>.srt <cueاول> <cueآخر>` استفاده کن (بخش ۵).
6. **متن و ترجمه.** متن واقعی، ترجمهٔ فارسی و انگلیسی و tokenها را بنویس (بخش ۷ و ۸).
7. **محتوای آموزشی.** واژگان، گرامر، جمله‌ها و اصطلاحات، نکته‌ها و تمرین هر کارت را بنویس (بخش ۸).
8. **بخش‌های سطح بالا.** فیلدهای سطح بالا، گوینده‌ها و بلوک `subtitle` را پر کن (بخش ۹).
9. **اعتبارسنجی.** `validate:draft --strict` را اجرا کن و همهٔ خطاها و هشدارها را برطرف کن (بخش ۱۳).
10. **تحویل.** فایل را کامیت و پوش کن و گزارش پایانی را بده (بخش ۱۳).

---

## ۳. تعداد کارت: بسته به مدت فیلم

مدت فیلم = `lastCueEndMs` زیرنویس، یعنی پایان آخرین cue.

```
هدف = round(مدت به دقیقه ÷ 2.5)، و اگر کمتر از 5 شد 5، اگر بیشتر از 35 شد 35
```

| مدت فیلم | هدف | محدودهٔ قابل قبول (بدون هشدار W1) |
| --- | --- | --- |
| تا ۱۲ دقیقه | ۵ | ۵ تا ۷ |
| ۲۲ دقیقه (یک قسمت سریال) | ۹ | ۷ تا ۱۱ |
| ۴۵ دقیقه | ۱۸ | ۱۴ تا ۲۲ |
| **۶۱ دقیقه (Iyanu)** | **۲۴** | **۱۹ تا ۲۹** |
| ۷۵ دقیقه | ۳۰ | ۲۴ تا ۳۵ |
| ۸۸ دقیقه و بیشتر | ۳۵ | ۲۸ تا ۳۵ |

- **محدودهٔ قابل قبول:** هدف ± بیشترِ ۲ و ۲۰٪ هدف. بیرون از آن هشدار **W1** می‌گیری.
- **حد سخت:** بیرون از **۵ تا ۳۵** خطای **R17** است و استودیو فایل را قبول نمی‌کند.
- **کمتر از هدف:** اگر صحنهٔ مناسب کم است (مثلاً فیلم پر از اکشن بی‌دیالوگ است)، تا مرز پایین محدوده کم کن. کیفیت مهم‌تر از تعداد است، ولی از محدوده بیرون نرو.

---

## ۴. کارت و جمله دقیقاً یعنی چه

### کارت

یک **بازهٔ پیوسته** از ویدئو است که **۲ تا ۵ جمله** دارد (خطای **R18** اگر کمتر یا بیشتر باشد).
- **طول هدف:** ۶ تا ۳۵ ثانیه (هشدار W2). حد سخت ۳ تا ۶۰ ثانیه است (خطای R4).
- **مستقل بودن:** کاربر کارت را جدا می‌بیند، پس صحنه باید با `contextFa` بدون دیدن بقیهٔ فیلم فهمیده شود.
- **همهٔ گفتار داخل کارت:** هر گفتاری که داخل بازهٔ کارت شنیده می‌شود **باید** یکی از جمله‌های کارت باشد. دو استثنا دارد:
  - برچسب‌های صدا مثل `(SIGHS)` و `(LAUGHTER)`.
  - صوت‌های تنها و بی‌معنا مثل `Huh?`، `Um...`، `Ah!`، `Ooh.`، `Whoa!`.

  یعنی کارت نمی‌تواند وسط یک گفت‌وگو شروع یا تمام شود. مرزهایش باید در **سکوت واقعی** باشد (بخش ۵).

### جمله (line)

- **تعریف:** هر line **یک جمله از یک گوینده** است.
- **چند cue، یک جمله:** اگر یک جمله در چند cue پخش شده، همه را **یک** line کن. مثلاً cue 12 و 13 زیرنویس Iyanu با هم یک جمله‌اند: `I took your advice, and I've spent the last few weeks trying to make amends with all the settlements of Yorubaland.`
- **یک cue، دو جمله:** دو جملهٔ **کوتاه** پشت‌سرهم از **یک گوینده** می‌توانند یک line باشند (مثل `Wrong. The Deep does.`)، اما **حداکثر دو جمله** (هشدار W3). جملهٔ سوم line جدا می‌شود.
- **دو گوینده در یک cue:** cueهایی که با خط تیره شروع می‌شوند (`-It's good to see you, brother. / -You too, brother.`) دو گوینده دارند و **همیشه دو line** می‌شوند. تقسیم زمان در بخش ۵ آمده است.
- **هرگز** یک line را بین دو گوینده تقسیم یا مشترک نکن.
- **طول هر line:** ۰٫۳ تا ۲۰ ثانیه (خطای R8). جملهٔ خیلی بلند را در مرز طبیعی (ویرگول یا «and») به دو line بشکن.
- **جمله‌های کوتاه:** جملهٔ کوتاه ولی واقعی (`What?`، `Perhaps.`، `Fine.`، `Mercy.`) یک line است و در شمار ۲ تا ۵ حساب می‌شود.
- **شماره‌گذاری:** idها `c-<شمارهٔ کارت>-l-<شماره>` هستند و در هر کارت از ۱ شروع می‌شوند (`c-3-l-1`، `c-3-l-2`، …).

---

## ۵. زمان‌ها (مهم‌ترین بخش)

همهٔ زمان‌ها **عدد صحیح میلی‌ثانیه، مطلق از ابتدای فیلم** هستند و از زیرنویس خوانده می‌شوند: `00:14:16,003` ← `856003`. **حدس نزن، گرد نکن و زمان نساز.** اسکریپت پیوست الف تبدیل را بی‌خطا انجام می‌دهد.

### زمان هر جمله

| حالت | `startMs` | `endMs` |
| --- | --- | --- |
| یک cue | شروع cue | پایان cue |
| چند cue (یک جمله) | شروع اولین cue | پایان آخرین cue |
| دو جمله در یک cue (یک گوینده) | شروع cue | پایان cue |
| cue دوگوینده (خط تیره) | جملهٔ اول: شروع cue | جملهٔ اول: `مرز − 50` |
|  | جملهٔ دوم: `مرز + 50` | جملهٔ دوم: پایان cue |

در cue دوگوینده: `مرز = شروع + round(طول cue × حروف جملهٔ اول ÷ حروف هر دو جمله)`. حروف را بدون خط تیره و فاصله‌های اول و آخر بشمار.

- **ترتیب:** جمله‌های هر کارت به ترتیب زمان باشند (R10).
- **هم‌پوشانی کوچک:** هم‌پوشانی چند میلی‌ثانیه‌ای بین cueهای پشت‌سرهم اشکالی ندارد؛ زمان‌ها را عیناً نگه دار.

### مرز کارت: فقط در سکوت واقعی

در خیلی از زیرنویس‌ها، از جمله Iyanu، cueها **«زنجیره‌ای»** هستند: پایان یک cue فقط ۴ میلی‌ثانیه قبل از شروع cue بعدی است. در زیرنویس Iyanu فاصلهٔ بین cueها یا حدود ۴ میلی‌ثانیه است (۵۵۲ مورد) یا یک ثانیه و بیشتر (۲۱۸ مورد)، و چیزی بین این دو نیست. پایان یک cue زنجیره‌ای پایان واقعی گفتار **نیست**. پس:

- **قانون:** مرز کارت فقط جایی باشد که **دست‌کم ۰٫۵ ثانیه** بین پایان cue قبلی و شروع اولین cue کارت فاصله باشد. در انتهای کارت هم همین‌طور.
- **بلوک‌ها:** حالت `blocks` اسکریپت دقیقاً همین بلوک‌های بین سکوت‌ها را نشان می‌دهد. یک کارت = یک بلوک، یا چند بلوک کوچکِ پشت‌سرهم که روی هم ۲ تا ۵ جمله می‌شوند.
- **فرمول مرز کارت** (اسکریپت حساب می‌کند):
  - `card.startMs = max(پایان cue قبلی + 100, شروع اولین جمله − 700)`
  - `card.endMs = min(شروع cue بعدی − 100, پایان آخرین جمله + 700)`

  یعنی حدود ۰٫۷ ثانیه حاشیه، بدون اینکه به گفتار قبلی یا بعدی برسد.
- **استثنا (فقط اگر چاره نداری):** اگر یک بلوک بیش از ۵ جمله دارد و صحنه‌اش خیلی ارزشمند است، می‌توانی مرز را روی یک اتصال زنجیره‌ای بگذاری. شرطش این است که مرز **پایان جمله و تغییر گوینده** باشد.
  - **مرز در ابتدا:** `card.startMs = شروع اولین جمله − 200`.
  - **مرز در انتها:** `endMs` آخرین جمله = `شروع cue بعدی − 250` و `card.endMs = شروع cue بعدی − 150`.

  اسکریپت این حالت را با `NOTE` نشان می‌دهد. در کل فیلم حداکثر ۳ کارت این‌طور باشند.
- **حاشیه‌ها:**
  - حاشیهٔ اول و آخر کارت **بیشتر از ۳ ثانیه** نباشد (W6).
  - کارت درست روی اولین کلمه شروع نشود: حاشیه‌اش کمتر از ۰٫۲ ثانیه نباشد (W6).
  - داخل کارت بین دو جمله **بیش از ۵ ثانیه** سکوت نباشد (W6). اگر هست، آن را دو کارت کن یا بلوک دیگری انتخاب کن.
- **ترتیب کارت‌ها:** کارت‌ها به ترتیب زمان فیلم باشند (R16)، روی هم نیفتند (W7) و idهایشان `c-1`، `c-2`، … به همان ترتیب باشد (R3).

**مثال از زیرنویس Iyanu:**

```
$ python3 /tmp/srt_tool.py "Iyanu The War of Twin Princes.srt" 217 223
card startMs=855303 endMs=879623 (0:14:15.303 – 0:14:39.623, 24.3s); last line endMs=878923
```

- قبل از cue 217، ۱٫۶۴ ثانیه سکوت است و بعد از cue 223، ۱٫۵۲ ثانیه. پس هر دو مرز واقعی‌اند.
- cueهای 217 و 218 یک جمله‌اند و یک line می‌شوند (`856003` تا `863443`).
- همین کارت در بخش ۱۰ کامل آمده است.

---

## ۶. انتخاب صحنه‌ها

### معیارهای یک کارت خوب

1. **گفتار واضح:** یک یا دو (حداکثر سه) گوینده، بدون فریاد، شلوغی یا موسیقی بلند. از روی متن پیداست: جمله‌های کامل و آرام، نه `Stop! Stop!`.
2. **ارزش آموزشی:**
   - ساختارهای پرکاربرد گفتاری: سؤال، درخواست، مخالفت، دلداری، شوخی، پیشنهاد، تعارف و عذرخواهی.
   - عبارت‌ها و اصطلاحات رایج.
   - نکتهٔ شنیداری (وصل شدن یا حذف صداها).
3. **مستقل بودن:** با یک یا دو جمله `contextFa` فهمیده شود.
4. **تنوع:** موقعیت‌ها، گوینده‌ها و موضوع‌های دستوری کارت‌ها تکراری نباشند. همهٔ کارت‌ها دعوای دو شخصیت نباشند.
5. **پخش در کل فیلم:** در هیچ ربعی از فیلم بیش از ۴۵٪ کارت‌ها نباشد (W5).
6. **روایت محدود:** کارت‌هایی که فقط روایت (narrator) دارند حداکثر ۲ تا باشند. دیالوگ ارزش بیشتری دارد.

### ممنوعه‌ها

- **صحنه‌های نامناسب:**
  - مرگ، کشته شدن، خون یا شکنجه.
  - خشونت شدید.
  - صحنهٔ جنسی.
  - فحاشی یا توهین قومی و مذهبی.
  - تمسخر معلولیت.
- **صحنه‌های پرتنش جنگی** که جمله‌هایشان فریاد و فرمان کوتاه است.
- **اسپویل:**
  - پایان فیلم (تقریباً ۱۰٪ آخر).
  - افشاگری‌های اصلی داستان (این‌که کسی در واقع چه کسی است، یا مرگ شخصیت‌ها).
  - `contextFa` و `summaryFa` هم نباید چیزی بعد از همان صحنه را لو بدهند.
- **صحنه‌های پر از نام خاص** که بدون دانستن کل داستان فهمیده نمی‌شوند.
- **آواز، شعر، زمزمه** یا صحنه‌هایی که گفتارشان معلوم نیست.
- **پوشش نامناسب یا هر چیز خلاف قانون ایران.** اگر بخش کوچکی از یک صحنهٔ خوب این مشکل را دارد، کل صحنه را کنار بگذار و صحنهٔ دیگری بردار. سانسور را **تو انجام نمی‌دهی**: صاحب استودیو در تب «سانسور» کارت، جمله یا بخشی از صحنه را حذف یا تار می‌کند (از 1.0.56) و استودیو همهٔ وابسته‌ها را خودش پاک می‌کند. ولی هرچه کمتر لازم شود، بهتر.

---

## ۷. متن و ترجمه

### `text`: چیزی که واقعاً گفته می‌شود

- **پاک‌سازی:** این‌ها را از متن حذف کن:
  - برچسب‌های صدا (`(SIGHS)`، `(MUMBLES)`، `[door slams]`).
  - خط تیرهٔ اول cueهای دوگوینده.
  - تگ‌های `<i>`.
  - نُت `♪`.
  - `/` بین دو خط cue. دو خط را با یک فاصله به هم وصل کن.
- **بقیهٔ متن:** همان زیرنویس است، با همان املا. زیرنویس Iyanu بریتانیایی است (`realised`، `honour`، `favourite`، `Tranquillity`)؛ املا را آمریکایی نکن.
- **اشتباه آشکار زیرنویس:** وقتی زیرنویس **آشکارا** اشتباه شنیده شده، `text` را درست کن و متن اصلی را در `subtitleText` بگذار. بخش ۱۱ اشتباه‌های Iyanu را دارد.
  - اگر مطمئن نیستی درست چیست، آن cue را انتخاب نکن.
  - اگر `text` و `subtitleText` یکی‌اند، `subtitleText` را ننویس (W9).
- **سه‌نقطه:** سه‌نقطه‌های گفتار (`What... What's this?`) را نگه دار؛ نشانهٔ مکث و تکرار است.

### `translationFa`

- **سبک:** فارسی **روان و محاوره‌ای نوشتاری**، همان‌طور که یک دوبلور خوب می‌گوید. لفظ‌به‌لفظ ننویس.
  - مثال: `Why can't it be both?` ← «چرا نمی‌تونه هر دوش باشه؟»
- **نام‌ها:** نام‌های خاص را فارسی بنویس (Laja ← لاجا). جدول نام‌ها در بخش ۱۱ است.
- **املای فارسی:**
  - نیم‌فاصله درست باشد: «می‌خواهم»، «کتاب‌ها»، «خانهٔ».
  - «ی» و «ک» فارسی باشند، نه «ي» و «ك» عربی.
- **بقیهٔ متن‌های فارسی:** توضیح‌ها (`bodyFa`، `explanationFa`، `contextFa`) **فارسی معیار و ساده** باشند.

### `translationEn`

بازنویسی سادهٔ انگلیسی همان جمله، برای کاربری که انگلیسی را بهتر از زبان فیلم می‌فهمد. در فیلم انگلیسی، معنی را با کلمه‌های ساده‌تر بنویس، نه تکرار عین جمله.

### گوینده‌ها (`speakerId`)

- **تعریف:** هر line یک گوینده دارد که در `speakers` تعریف شده (R7). هر گوینده‌ای که تعریف می‌کنی دست‌کم یک line داشته باشد (W11).
- **شناختن گوینده:** زیرنویس نام گوینده ندارد، پس گوینده را از متن بفهم:
  - خطاب‌ها (`Laja, …`، `Son`، `Father`، `Oba`، `brother`).
  - نوبت گفت‌وگو و محتوا.
- **اگر مطمئن نیستی:** کارتی را انتخاب کن که گوینده‌هایش از متن روشن‌اند. اپراتور در استودیو می‌تواند اصلاح کند، ولی از اول درست باشد بهتر است.
- **روایت:** برای روایت از `"narrator"` استفاده کن (name: `Narrator`، nameFa: `راوی`).
- **جنسیت:** `gender` را فقط وقتی مطمئنی بنویس (`male`/`female`)؛ وگرنه `"unknown"`.

---

## ۸. محتوای آموزشی هر کارت

| بخش | تعداد پیشنهادی | حد سخت |
| --- | --- | --- |
| `vocabulary` | ۲ تا ۵ | ۱۵ |
| `grammar` | ۰ تا ۲ | ۶ |
| `sentences` (جمله‌ها و اصطلاحات) | ۰ تا ۳ | ۱۰ |
| `notes` | ۱ تا ۳ | ۸ |
| `questions` | ۲ تا ۳ | ۶ |

- **حداقل‌ها:**
  - هر کارت **دست‌کم یک واژه** (W4) و **دست‌کم یکی از گرامر، جمله/اصطلاح یا نکته** (W4) دارد.
  - هر کارت **دست‌کم یک سؤال** دارد (W8).
- **idها:** idهای grammar، sentences، notes و questions داخل یک کارت **یکتا** باشند (R14). الگو: `c-3-g-1`، `c-3-s-1`، `c-3-n-1`، `c-3-q-1`.
- **ارجاع به جمله:** `lineIds` و `lineId` فقط به جمله‌های **همان کارت** اشاره می‌کنند (R13).

### tokens (کلمه‌به‌کلمه)

- **پوشش و ترتیب:** tokenها **همهٔ** متن جمله را **به ترتیب** پوشش دهند. هر `surface` باید **عیناً** در `text` باشد و ترتیبشان همان ترتیب متن باشد (R11).
  - نشانه‌های نگارشی token نمی‌شوند.
  - آپاستروف صاف (') و خمیده (’) یکی حساب می‌شوند.
- **یک token یا چند؟**
  - شکل‌های کوتاه یک token‌اند: `can't`، `I'm`، `You'll`.
  - **عبارت‌های چندکلمه‌ای** یک token‌اند: `get used to`، `made it`، `did nothing wrong`، `to be exact`.
- **ترجمه‌ها:**
  - `translationFa` معنای **همین token در همین جمله** است، نه معنای کلی‌اش.
  - `translationEn` یک معادل کوتاه است.
- **`lexemeId`:**
  - فقط برای کلمه‌ها و عبارت‌های آموزشی بگذار، به شکل `en:<slug>`: حروف کوچک لاتین، عدد و خط تیره (R12). مثل `en:get-used-to`، `en:seek`.
  - یک lemma در کل فیلم همیشه یک lexemeId دارد.
  - هر واژه‌ای که در `vocabulary` می‌آید، در tokenهای همان کارت هم با همان lexemeId بیاید.

### vocabulary

- **فیلدهای لازم:**
  - `lexemeId`، `lemma`.
  - `normalizedKey`: lemma با حروف کوچک و بدون نشانه.
  - `translationFa`، `translationEn`.
  - `example`، شامل `text`، `translationFa` و `translationEn`.
- **فیلدهای اختیاری و مفید:**
  - `ipa`، `faReading` (تلفظ با حروف فارسی).
  - `partFa` و `partEn` (نوع کلمه).
  - `synonyms` و `antonyms` (هر کدام آرایه‌ای از `{ text, translationFa, translationEn, faReading?, noteFa?, lexemeId? }`، اختیاری).
- **مثال:** `example` **جملهٔ تازه** است، نه همان جملهٔ فیلم. کوتاه و روزمره باشد.
- **یکتایی:** **هر واژه فقط در یک کارت** در `vocabulary` بیاید. در کارت‌های بعدی فقط در tokenها lexemeId بگیرد.
- **انتخاب واژه:**
  - کلمه‌های پرکاربرد سطح فیلم (برای Iyanu B1 تا B2) و عبارت‌های گفتاری.
  - نام‌های خاص و کلمه‌های خیلی ساده (`the`، `go`، `you`) واژه نیستند.

### grammar

- **فیلدهای لازم:** `id`، `tagFa`، `tagEn`، `titleFa`، `titleEn`، `bodyFa`، `bodyEn`، `example`.
- **فیلدهای پیشنهادی:** `lineIds`. اختیاری‌ها: `takeawayFa` و `takeawayEn` و `tables`.
- **محتوا:** دربارهٔ ساختاری که **در همین جمله‌ها** هست و مفید است، مثل شرطی، قیدهای زمان، must/have to، سؤال منفی یا حذف فاعل در گفتار.
  - `bodyFa` توضیح بدهد **چرا این‌جا این شکل آمده**.
  - تعریف کتابی کلی ننویس.

### sentences (جمله‌ها و اصطلاحات)

از Studio 1.0.74 کلید `idioms` در کارت **وجود ندارد**؛ اصطلاح‌ها و جمله‌های کاربردی صحنه یک فهرست‌اند. (این `sentences` با `lines`، یعنی جمله‌های گفته‌شدهٔ صحنه، فرق دارد.)

- **فیلدهای لازم:** `id`، `kind`، `text`، `translationFa`، `translationEn`.
- **`kind`:** `sentence` (جملهٔ کامل پرکاربرد)، `idiom` (معنای کل با جمع کلمه‌ها فرق دارد)، `expression` (عبارت ثابت یا هم‌آیند)، `phrasalVerb` (فعل + حرف اضافه/قید) یا `slang` (عامیانه، بدون فحش).
- **فیلدهای اختیاری:** `literalFa`/`literalEn` (معنای کلمه‌به‌کلمه، وقتی با معنای واقعی فرق دارد)، `contextFa`/`contextEn` (کی گفته می‌شود)، `lineId` (جملهٔ همین کارت)، `tone`.

### notes

ساختارش این است: `{ id, kind, titleFa, titleEn?, bodyFa, bodyEn?, lineIds? }` (همان شکل نکتهٔ آهنگ). `titleEn` و `bodyEn` را بنویس. `lineIds` اختیاری است: نکتهٔ بی‌`lineIds` دربارهٔ کل صحنه است. **گرامر هرگز در نکته‌ها نمی‌رود.** `kind` یکی از این‌هاست:

| kind | برای |
| --- | --- |
| `colloquial` | محاوره، شکل‌های گفتاری، حذف‌ها |
| `pronunciation` | تلفظ کلمه |
| `listening` | نکتهٔ شنیداری: وصل شدن و حذف صداها، چیزی که کاربر سخت می‌شنود |
| `culture` | فرهنگِ به‌کاربردن زبان: احوال‌پرسی، تعارف، شیوهٔ خطاب، ادب، و معنای واژهٔ فرهنگی‌ای که در جمله آمده (مثلاً jollof rice) |
| `background` | **استفاده نکن.** فقط در قرارداد مانده تا بسته‌های قدیمی باز شوند. اعتبارسنج سخت‌گیر ردش می‌کند |
| `humor` | شوخی یا طعنهٔ صحنه |
| `usage` | کاربرد درست یک کلمه یا ساختار |
| `mistake` | اشتباه رایج فارسی‌زبان‌ها |

نکته کوتاه و کاربردی باشد (۱ تا ۳ جمله). محتوای واژگان یا گرامر همان کارت را تکرار نکند.

**نکته فقط آموزشی و فقط مطمئن است** (قانون کامل: بخش ۴ [`CONTENT_SENTENCES_NOTES_PROMPT_FA.md`](../prompts/CONTENT_SENTENCES_NOTES_PROMPT_FA.md)):
- دربارهٔ داستان فیلم، شخصیت‌ها، بازیگرها، کارگردان، پشت صحنه، تاریخ، آمار یا ریشه‌شناسی نکته ننویس. پیش‌زمینهٔ صحنه فقط در `contextFa` کارت می‌آید.
- فرق منطقه‌ای را فقط با دامنهٔ دقیق و قطعی بنویس (مثلاً «در انگلیسی بریتانیایی»).
- هر چیزی که برایش به «شاید» یا «گفته می‌شود» نیاز داری، ننویس.
- `validate:draft --strict` نوع `background`، کلمه‌هایی مثل «کارگردان» و «بازیگر نقش»، هر سال و هر درصد را در نکته‌ها رد می‌کند.

### questions

هر کارت ۲ تا ۳ سؤال دارد. سؤال‌ها فهم و شنیدن **همین صحنه** را بسنجند. بهتر است `lineId` داشته باشند تا اپ دکمهٔ «شنیدن جمله» بدهد.

**فیلدهای مشترک همه:** `id`، `type`، `skillFa`، `skillEn`، `promptFa`، `promptEn`، `explanationFa`، `explanationEn` و ترجیحاً `lineId`.

| type | فیلدهای خاص | قانون |
| --- | --- | --- |
| `choice` | `options` (۲ تا ۶، هر کدام `{id, fa, en}`) و `correctId` | `correctId` یکی از optionها باشد (R15). ۳ گزینه بهترین است. گزینه‌های غلط باورپذیر باشند. |
| `match` | `pairs` (۲ تا ۶، هر کدام `{id, text, fa, en, lexemeId}`) و `meaningOrder` اختیاری (ترتیب درهم idها برای ستون معنی) | جفت کردن کلمه‌های کارت با معنی؛ همهٔ `lexemeId`ها در tokenهای کارت باشند |
| `order` | `chunks` (۲ تا ۱۲، هر کدام `{id, text}`) **به ترتیب درست** و `presentationOrder` (ترتیب درهم idها) | `presentationOrder` با ترتیب درست یکی نباشد |
| `typing` | `context` (جمله با `___`) و `accepted` (۱ تا ۸ پاسخ درست) | همهٔ شکل‌های درست را در `accepted` بگذار |

در کل فیلم نوع سؤال‌ها را متنوع کن. هر کارت دست‌کم یک سؤال فهم معنی دارد.

---

## ۹. مرجع کامل فیلدها

همهٔ idها (به‌جز `c-N` و `c-N-l-M`) حروف کوچک لاتین، عدد و خط تیره‌اند. متن‌ها خالی نباشند. اسکیما **بسته** است: هر فیلد اضافه خطاست.

### سطح بالا

| فیلد | لازم؟ | مقدار |
| --- | --- | --- |
| `draftSchemaVersion` | ✓ | `1` |
| `contentType` | ✓ | `"reeview"` |
| `movieId` | ✓ | `<زبان>-<slug>`، مثل `en-iyanu-the-war-of-twin-princes` (R1) |
| `targetLanguage` | ✓ | `en`، `es`، `ko`، `tr`، `de`، `fr` یا `ru` |
| `locale` | ✓ | مثل `en-GB` (Iyanu املای بریتانیایی دارد) |
| `level` | ✓ | `A1` تا `C2` |
| `title` | ✓ | `{ "fa": "…", "en": "…" }` |
| `work` | ✓ | `{ kind: "movie" \| "animation" \| "series", originalTitle, year?, season?, episode?, studio? }`. سال و استودیو را فقط اگر مطمئنی بنویس. |
| `summaryFa` | ✓ | ۱ تا ۳ جمله، بدون اسپویل |
| `summaryEn` | | اختیاری |
| `subtitle` | ✓ | `{ fileName, cueCount, firstCueStartMs, lastCueEndMs, frameRate?, kind }`. `kind` یکی از این‌هاست: `sdh` (برچسب صدا دارد)، `regular` یا `transcript`. |
| `speakers` | ✓ | `[{ id, name, nameFa?, gender? }]` با ۱ تا ۴۰ گوینده |
| `cards` | ✓ | ۵ تا ۳۵ کارت (R17) |
| `createdAt` | | زمان ISO، مثل `"2026-11-26T09:00:00Z"` |
| `generator` | | مثل `"reedance-content-agent"` |
| `censorLog` | ✗ | **ننویس.** گزارش سانسورِ استودیوست (از 1.0.56). |

### کارت

| فیلد | لازم؟ | توضیح |
| --- | --- | --- |
| `id` | ✓ | `c-1`، `c-2`، … به ترتیب (R3) |
| `titleFa` و `titleEn` | ✓ | عنوان کوتاه صحنه |
| `contextFa` | ✓ | کی، کجا، قبلش چه شد (۱ تا ۲ جمله، بدون اسپویل) |
| `contextEn` | | اختیاری |
| `startMs` و `endMs` | ✓ | بخش ۵ |
| `lines` | ✓ | ۲ تا ۵ جمله (R18) |
| `vocabulary`، `grammar`، `sentences`، `notes`، `questions` | ✓ | آرایه؛ اگر چیزی ندارد `[]` بگذار |
| `censor` | ✗ | **ننویس.** بخش‌های سانسورشده را فقط استودیو می‌نویسد (از 1.0.56). قاعده‌های R19 و W12 تا W14 هم فقط دربارهٔ همین سانسورند و به کار تو ربطی ندارند. |

### جمله

| فیلد | لازم؟ | توضیح |
| --- | --- | --- |
| `id` | ✓ | `c-N-l-M` (R6) |
| `speakerId` | ✓ | از `speakers` (R7) |
| `startMs` و `endMs` | ✓ | بخش ۵. هر جمله داخل بازهٔ کارتش باشد (R9). |
| `text` | ✓ | آنچه گفته می‌شود |
| `subtitleText` | | فقط اگر با `text` فرق دارد |
| `translationFa` و `translationEn` | ✓ | بخش ۷ |
| `tokens` | ✓ | بخش ۸ |
| `noteFa` | | یک نکتهٔ خیلی کوتاه زیر جمله (اختیاری) |

---

## ۱۰. نمونهٔ کامل یک کارت (از خود زیرنویس Iyanu)

cueهای 217 تا 223 (14:16 تا 14:39). اسکریپت مرزها را حساب کرده و این کارت از اعتبارسنج بدون خطا رد می‌شود. شمارهٔ کارت (`c-7`) به جایش در فیلم بستگی دارد.

```json
{
  "id": "c-7",
  "titleFa": "«تو کار اشتباهی نکردی»",
  "titleEn": "\"You did nothing wrong\"",
  "contextFa": "لاجا به پدرش، اوبا آدِدِجی، گفته که از حق جانشینی کنار می‌کشد. پدر می‌پرسد واقعاً برای مردم این کار را می‌کند یا به خاطر احساس گناه دربارهٔ تبعید مادرش.",
  "contextEn": "Laja has told his father, Oba Adedeji, that he will give up his right to the throne. His father asks whether it is really for the people or out of guilt about his mother's exile.",
  "startMs": 855303,
  "endMs": 879623,
  "lines": [
    {
      "id": "c-7-l-1",
      "speakerId": "oba-adedeji",
      "startMs": 856003,
      "endMs": 863443,
      "text": "Son, is this really about helping our people, or are you seeking absolution for what happened to your mother?",
      "translationFa": "پسرم، این واقعاً برای کمک به مردممونه، یا دنبال اینی که خودت رو بابت اتفاقی که برای مادرت افتاد ببخشی؟",
      "translationEn": "Son, is this really about helping our people, or do you want to stop feeling guilty about what happened to your mother?",
      "tokens": [
        { "surface": "Son", "translationFa": "پسرم", "translationEn": "son" },
        { "surface": "is this really about", "translationFa": "آیا این واقعاً به خاطرِ ... است", "translationEn": "is this really for", "lexemeId": "en:be-about" },
        { "surface": "helping", "translationFa": "کمک کردن به", "translationEn": "helping" },
        { "surface": "our people", "translationFa": "مردممان", "translationEn": "our people" },
        { "surface": "or", "translationFa": "یا", "translationEn": "or" },
        { "surface": "are you seeking", "translationFa": "آیا دنبالِ ... هستی", "translationEn": "are you looking for", "lexemeId": "en:seek" },
        { "surface": "absolution", "translationFa": "بخشوده شدن / رهایی از گناه", "translationEn": "forgiveness for a wrong", "lexemeId": "en:absolution" },
        { "surface": "for what happened to", "translationFa": "برای اتفاقی که برای ... افتاد", "translationEn": "for what happened to" },
        { "surface": "your mother", "translationFa": "مادرت", "translationEn": "your mother" }
      ]
    },
    {
      "id": "c-7-l-2",
      "speakerId": "laja",
      "startMs": 865923,
      "endMs": 868079,
      "text": "Why can't it be both?",
      "translationFa": "چرا نمی‌تونه هر دوش باشه؟",
      "translationEn": "Why can't it be both things?",
      "tokens": [
        { "surface": "Why can't", "translationFa": "چرا نمی‌تواند", "translationEn": "why can't" },
        { "surface": "it", "translationFa": "این", "translationEn": "it" },
        { "surface": "be both", "translationFa": "هر دو باشد", "translationEn": "be both", "lexemeId": "en:both" }
      ],
      "noteFa": "Why can't it be both? جواب رایجی است وقتی کسی می‌گوید «این یا آن؟» و تو می‌گویی «هر دو»."
    },
    {
      "id": "c-7-l-3",
      "speakerId": "oba-adedeji",
      "startMs": 868083,
      "endMs": 871999,
      "text": "Laja, you did nothing wrong.",
      "translationFa": "لاجا، تو هیچ کار اشتباهی نکردی.",
      "translationEn": "Laja, you did not do anything wrong.",
      "tokens": [
        { "surface": "Laja", "translationFa": "لاجا", "translationEn": "Laja" },
        { "surface": "you", "translationFa": "تو", "translationEn": "you" },
        { "surface": "did nothing wrong", "translationFa": "هیچ کار اشتباهی نکردی", "translationEn": "did not do anything wrong", "lexemeId": "en:do-nothing-wrong" }
      ]
    },
    {
      "id": "c-7-l-4",
      "speakerId": "oba-adedeji",
      "startMs": 872003,
      "endMs": 875399,
      "text": "Never forget that. Do you understand me?",
      "translationFa": "هیچ‌وقت اینو یادت نره. فهمیدی چی گفتم؟",
      "translationEn": "Always remember that. Do you understand me?",
      "tokens": [
        { "surface": "Never forget", "translationFa": "هرگز فراموش نکن", "translationEn": "always remember", "lexemeId": "en:never-forget" },
        { "surface": "that", "translationFa": "این را", "translationEn": "that" },
        { "surface": "Do you understand me", "translationFa": "فهمیدی چه گفتم", "translationEn": "do you understand me", "lexemeId": "en:understand" }
      ]
    },
    {
      "id": "c-7-l-5",
      "speakerId": "laja",
      "startMs": 875403,
      "endMs": 878923,
      "text": "If I did nothing wrong, then why do I feel this way?",
      "translationFa": "اگه کار اشتباهی نکردم، پس چرا این حس رو دارم؟",
      "translationEn": "If I didn't do anything wrong, then why do I feel like this?",
      "tokens": [
        { "surface": "If", "translationFa": "اگر", "translationEn": "if" },
        { "surface": "I did nothing wrong", "translationFa": "کار اشتباهی نکردم", "translationEn": "I didn't do anything wrong", "lexemeId": "en:do-nothing-wrong" },
        { "surface": "then", "translationFa": "پس", "translationEn": "then" },
        { "surface": "why do I feel", "translationFa": "چرا احساس می‌کنم", "translationEn": "why do I feel" },
        { "surface": "this way", "translationFa": "این‌طور", "translationEn": "like this", "lexemeId": "en:this-way" }
      ]
    }
  ],
  "vocabulary": [
    {
      "lexemeId": "en:seek",
      "lemma": "seek",
      "normalizedKey": "seek",
      "translationFa": "دنبال چیزی بودن، جستجو کردن (رسمی‌تر از look for)",
      "translationEn": "try to get or find something (more formal than look for)",
      "ipa": "/siːk/",
      "faReading": "سیک",
      "partFa": "فعل (بی‌قاعده: sought)",
      "partEn": "verb (irregular: sought)",
      "example": { "text": "Many young people leave home to seek work in the city.", "translationFa": "خیلی از جوان‌ها برای پیدا کردن کار خانه را ترک می‌کنند و به شهر می‌روند.", "translationEn": "Many young people leave home to find work in the city." }
    },
    {
      "lexemeId": "en:absolution",
      "lemma": "absolution",
      "normalizedKey": "absolution",
      "translationFa": "بخشوده شدن، رها شدن از احساس گناه",
      "translationEn": "being forgiven, freedom from guilt",
      "ipa": "/ˌæbsəˈluːʃən/",
      "faReading": "اَبسِلوشِن",
      "partFa": "اسم",
      "partEn": "noun",
      "example": { "text": "He told the truth because he wanted absolution, not praise.", "translationFa": "حقیقت را گفت چون می‌خواست بخشیده شود، نه اینکه تحسینش کنند.", "translationEn": "He told the truth because he wanted to be forgiven, not praised." }
    },
    {
      "lexemeId": "en:do-nothing-wrong",
      "lemma": "do nothing wrong",
      "normalizedKey": "do nothing wrong",
      "translationFa": "هیچ کار اشتباهی نکردن، تقصیری نداشتن",
      "translationEn": "not be guilty of anything",
      "partFa": "عبارت",
      "partEn": "phrase",
      "example": { "text": "Don't apologise. You did nothing wrong.", "translationFa": "عذرخواهی نکن. تو تقصیری نداری.", "translationEn": "Don't say sorry. It is not your fault." }
    },
    {
      "lexemeId": "en:this-way",
      "lemma": "feel this way",
      "normalizedKey": "feel this way",
      "translationFa": "این حس را داشتن، این‌طور احساس کردن",
      "translationEn": "have this feeling",
      "partFa": "عبارت",
      "partEn": "phrase",
      "example": { "text": "I don't know why I feel this way about him.", "translationFa": "نمی‌دانم چرا درباره‌اش این حس را دارم.", "translationEn": "I don't know why I have this feeling about him." }
    }
  ],
  "grammar": [
    {
      "id": "c-7-g-1",
      "lineIds": ["c-7-l-5"],
      "tagFa": "شرطی",
      "tagEn": "Conditionals",
      "titleFa": "If … , then … ? برای واقعیت گذشته",
      "titleEn": "If …, then …? about a real past",
      "bodyFa": "If I did nothing wrong شرطی خیالی نیست؛ لاجا حرف پدرش را فرض می‌گیرد: «اگر (همان‌طور که می‌گویی) کار اشتباهی نکردم…». برای همین فعل گذشتهٔ ساده (did) می‌آید و جملهٔ دوم زمان حال است (why do I feel). then اختیاری است و نتیجه را پررنگ می‌کند.",
      "bodyEn": "If I did nothing wrong is not an unreal conditional: Laja takes his father's words as true. So the past simple (did) is used, and the second part is in the present (why do I feel). then is optional and stresses the result.",
      "example": { "text": "If you studied all week, then why are you so worried?", "translationFa": "اگر تمام هفته درس خواندی، پس چرا این‌قدر نگرانی؟", "translationEn": "You studied all week, so why are you so worried?" }
    }
  ],
  "sentences": [
    {
      "id": "c-7-s-1",
      "kind": "expression",
      "lineId": "c-7-l-2",
      "text": "Why can't it be both?",
      "translationFa": "چرا نمی‌شه هر دوش باشه؟",
      "translationEn": "Why not both?",
      "contextFa": "وقتی کسی بین دو دلیل یا دو چیز حق انتخاب می‌دهد و تو هر دو را قبول داری."
    }
  ],
  "notes": [
    {
      "id": "c-7-n-1",
      "kind": "listening",
      "titleFa": "did nothing wrong سریع گفته می‌شود",
      "titleEn": "“did nothing wrong” is said fast",
      "bodyFa": "سه کلمه به هم می‌چسبند و d آخر did تقریباً شنیده نمی‌شود: «دی‌ناتینگ‌رانگ». w در wrong خوانده نمی‌شود: /rɒŋ/.",
      "bodyEn": "The three words run together and the final d of did is almost silent. The w of wrong is not pronounced: /rɒŋ/.",
      "lineIds": ["c-7-l-3", "c-7-l-5"]
    },
    {
      "id": "c-7-n-2",
      "kind": "culture",
      "titleFa": "Oba یعنی پادشاه",
      "titleEn": "Oba means king",
      "bodyFa": "Oba در زبان یوروبا (نیجریه) یعنی پادشاه. در این انیمیشن به جای King زیاد شنیده می‌شود و ترجمه نمی‌شود.",
      "bodyEn": "Oba is the Yoruba (Nigeria) word for king. The film often uses it instead of King, untranslated.",
      "lineIds": ["c-7-l-1"]
    }
  ],
  "questions": [
    {
      "id": "c-7-q-1",
      "type": "choice",
      "lineId": "c-7-l-1",
      "skillFa": "فهم",
      "skillEn": "Meaning",
      "promptFa": "پدر فکر می‌کند لاجا شاید به چه دلیل از تاج و تخت کنار می‌کشد؟",
      "promptEn": "Why does the father think Laja might be giving up the throne?",
      "explanationFa": "seeking absolution یعنی دنبال رها شدن از احساس گناه بودن؛ دربارهٔ اتفاقی که برای مادرش افتاد.",
      "explanationEn": "seeking absolution = wanting to be free of guilt, about what happened to his mother.",
      "options": [
        { "id": "a", "fa": "به خاطر احساس گناه دربارهٔ مادرش", "en": "Because he feels guilty about his mother" },
        { "id": "b", "fa": "چون از برادرش می‌ترسد", "en": "Because he is afraid of his brother" },
        { "id": "c", "fa": "چون می‌خواهد سفر کند", "en": "Because he wants to travel" }
      ],
      "correctId": "a"
    },
    {
      "id": "c-7-q-2",
      "type": "order",
      "lineId": "c-7-l-5",
      "skillFa": "ساختار جمله",
      "skillEn": "Word order",
      "promptFa": "جملهٔ لاجا را مرتب کنید.",
      "promptEn": "Put Laja's sentence in order.",
      "explanationFa": "اول شرط (If …)، بعد then و سؤال با do.",
      "explanationEn": "First the condition (If …), then then and the question with do.",
      "chunks": [
        { "id": "a", "text": "If I did nothing wrong," },
        { "id": "b", "text": "then" },
        { "id": "c", "text": "why do I" },
        { "id": "d", "text": "feel this way?" }
      ],
      "presentationOrder": ["c", "a", "d", "b"]
    },
    {
      "id": "c-7-q-3",
      "type": "typing",
      "lineId": "c-7-l-3",
      "skillFa": "شنیدن",
      "skillEn": "Listening",
      "promptFa": "بشنوید و جای خالی را پر کنید.",
      "promptEn": "Listen and fill in the gap.",
      "context": "Laja, you did ___ wrong.",
      "accepted": ["nothing"],
      "explanationFa": "did nothing wrong = هیچ کار اشتباهی نکردی.",
      "explanationEn": "did nothing wrong = you are not guilty."
    }
  ]
}
```

**چرا این کارت درست است:**
- مرزها در سکوت واقعی‌اند (۱٫۶۴ و ۱٫۵۲ ثانیه) و حاشیه‌ها ۰٫۷ ثانیه‌اند.
- ۵ جمله دارد و هیچ گفتاری داخل بازه بیرون از جمله‌ها نمانده.
- cueهای 217 و 218 یک جمله‌اند و یک line شده‌اند.
- cueهای 221 و 222 دو جملهٔ کوتاه یک گوینده‌اند و در یک line آمده‌اند (حداکثر دو جمله).
- tokenها کل متن را به ترتیب پوشش داده‌اند.
- واژه‌های vocabulary در tokenها هم lexemeId دارند.
- سه نوع سؤال متفاوت دارد.

---

## ۱۱. نکته‌های اختصاصی «Iyanu: The War of Twin Princes»

### مشخصات زیرنویس و فیلم

| مورد | مقدار |
| --- | --- |
| فایل | `reeview/Iyanu The War of Twin Princes/Iyanu The War of Twin Princes.srt` |
| خروجی | `reeview/Iyanu The War of Twin Princes/Iyanu The War of Twin Princes.reeview.json` |
| cueها | ۷۷۱ (UTF-8 با BOM و CRLF؛ اسکریپت هر دو را می‌خواند) |
| اولین cue | `firstCueStartMs: 10083` (00:00:10,083) |
| آخرین cue | `lastCueEndMs: 3654642` (01:00:54,642)، یعنی حدود ۶۱ دقیقه |
| **تعداد کارت** | **هدف ۲۴** (قابل قبول ۱۹ تا ۲۹؛ حد سخت ۵ تا ۳۵) |
| `subtitle.kind` | `"sdh"` (۷ برچسب صدا دارد، مثل `(SIGHS)` و `(CHEERING)`) |
| `frameRate` | معلوم نیست؛ ننویس |
| ویژگی‌ها | نام گوینده ندارد، تگ `<i>` و ♪ ندارد. ۱۶ cue دوگوینده با خط تیره دارد. cueها زنجیره‌ای‌اند (بخش ۵). ۲۱۹ بلوک گفتار بین سکوت‌های ۱ ثانیه و بیشتر دارد و ۹۶ تایش ۲ تا ۵ cue دارند. |
| `movieId` | `en-iyanu-the-war-of-twin-princes` |
| `targetLanguage` و `locale` | `en` و `en-GB` (املای بریتانیایی) |
| `level` | `B1` (جمله‌های روشن، ولی گاهی واژهٔ رسمی و ادبی مثل absolution، usurper، whence) |
| `title` | `{ "fa": "ایانو: جنگ شاهزاده‌های دوقلو", "en": "Iyanu: The War of Twin Princes" }` |
| `work` | `{ "kind": "animation", "originalTitle": "Iyanu: The War of Twin Princes" }`. سال و استودیو را فقط اگر مطمئنی اضافه کن. |

### ساختار داستان (برای `contextFa` و انتخاب صحنه)

- **قاب امروز** (00:10 تا 03:45 و 58:42 تا 60:55): Iyanu، که «Chosen» (برگزیده) صدایش می‌کنند، و Adura با هم شوخی می‌کنند. Adura دفترچهٔ خاطرات Boju را آورده و داستان «جنگ شاهزاده‌های دوقلو» را می‌خواند. وسط روایت هم چند بار به قاب برمی‌گردد (05:46 تا 06:11 و 20:56 تا 21:21).
- **فلاش‌بک** (03:45 تا 58:40): صد سال پیش در شهر Elu، دوقلوها، شاهزاده Debo و شاهزاده Laja، پسران Oba Adedeji هستند. اختلاف بر سر جانشینی و میراث مادرشان (ملکهٔ تبعیدشده) به جنگ می‌کشد.

### شخصیت‌ها (برای `speakers`)

| id پیشنهادی | name | nameFa | gender | چطور شناخته می‌شود |
| --- | --- | --- | --- | --- |
| `iyanu` | Iyanu | ایانو | `female` | «Chosen» صدایش می‌کنند؛ قاب امروز |
| `adura` | Adura | آدورا | اگر مطمئن نیستی `unknown` | دفترچه را می‌خواند؛ «my people» یعنی مردم Deep |
| `debo` | Prince Debo | شاهزاده دبو | `male` | «brother»، «Debo»؛ تند و جاه‌طلب |
| `laja` | Prince Laja | شاهزاده لاجا | `male` | «Laja»؛ آرام و مردد |
| `oba-adedeji` | Oba Adedeji | اوبا آدِدِجی | `male` | «Father»، «My King»، «Oba» در نیمهٔ اول |
| `queen-mother` | The Queen | ملکه (مادر دوقلوها) | `female` | فقط در خاطره‌ها و خیال لاجا (16:44، 18:53، 23:16) |
| `simi` | Chancellor Simi | صدراعظم سیمی | `female` | «Chancellor Simi» |
| `oloye` | Oloye | اولویه | `female` | سرکردهٔ Agoni («my priestesses») |
| `akin` | General Akin | ژنرال آکین | `unknown` | «Akin»، «General» |
| `tunde` | Tunde | توندِ | `unknown` | جنگجوی Isha |
| `eletan` | Eletan | الِتان | `male` | مسافر سرگردان (از 25:12) |
| `narrator` | Narrator | راوی | `unknown` | جمله‌های روایی (مثلاً 20:44، 23:54، 35:38) |

فقط گوینده‌هایی را تعریف کن که در کارت‌هایت جمله دارند (W11). اگر در یک صحنه گوینده را نمی‌شناسی، آن صحنه را انتخاب نکن.

### واژه‌های جهان داستان

این‌ها را در `text` دست نزن. در ترجمهٔ فارسی آوانویسی کن و دفعهٔ اول یک نکتهٔ `culture` برایشان بنویس:

| واژه | توضیح فارسی |
| --- | --- |
| Oba | پادشاه (یوروبا) |
| Olori | ملکه |
| Oloye | عنوان سرکردهٔ Agoni |
| Elu | شهر اصلی داستان |
| the Deep | سرزمین مردم Adura و نوادگان Debo |
| Yorubaland | سرزمین یوروبا |
| the Agoni | فرقهٔ کاهنان و نگهبانان |
| the Isha | جنگجویان |
| Eleda | آفریدگار |
| jollof rice | غذای برنجی معروف غرب آفریقا، با رب گوجه و ادویه |
| false wonders | «معجزه‌های دروغین» (جادوی ممنوع) |
| the corrupt | جانوران فاسدشده |
| Way of the Golden Leaf / Way of the Tortoise | دو مکتب مبارزه |

### اشتباه‌های زیرنویس

| cue | زیرنویس | درست (در `text`) | چه کنی |
| --- | --- | --- | --- |
| 159 | `I know the Isha don't teach such dish on our able tactics.` | `I know the Isha don't teach such dishonourable tactics.` | `subtitleText` = متن زیرنویس |
| 281 | `"A free mind attracts many, but the many comes great strength.` | احتمالاً `… but from the many comes great strength.` | مطمئن نیستی، پس انتخاب نکن |
| 388 | `Of a the Great One.` | احتمالاً نام مادر است، با املای نامعلوم | انتخاب نکن |

### بازه‌های ممنوع (کارت از این‌ها انتخاب نکن)

| بازه | cueها | دلیل |
| --- | --- | --- |
| 19:43 تا 20:56 | 304 تا 316 | مرگ پادشاه در معبد |
| 32:46 تا 35:50 | 493 تا 514 | نبرد و مرگ صدراعظم سیمی |
| 45:48 تا 55:43 | 610 تا 673 | نبرد پایانی، فریاد، توهین |
| 55:44 تا آخر فیلم | 674 تا 771 | پایان داستان و افشاگری‌های اصلی (اسپویل) |

یعنی کارت‌ها از **00:00 تا 45:47** انتخاب می‌شوند، **به‌جز** دو بازهٔ ممنوع وسطش. صحنه‌های پرتنش مجاز (مثلاً 31:17 تا 31:46) را فقط اگر جمله‌ها آرام و آموزنده‌اند انتخاب کن. `contextFa` آن‌ها هم چیزی از بعد را لو ندهد.

### پخش پیشنهادی ۲۴ کارت

| بازه | تعداد پیشنهادی |
| --- | --- |
| 00:00 تا 15:15 | ۹ |
| 15:15 تا 30:30 | ۸ |
| 30:30 تا 45:47 (بدون بازهٔ ممنوع) | ۷ |

با این پخش هیچ ربعی بیش از ۴۵٪ کارت‌ها را ندارد (W5).

### چند بلوک خوب برای شروع (اختیاری)

این‌ها فقط نمونه‌اند. خودت هم بلوک‌ها را با `blocks` بگرد و انتخاب کن. هر کدام را با `srt_tool.py` بررسی کن.

| بازه | cueها | چرا خوب است |
| --- | --- | --- |
| 14:16 تا 14:39 | 217 تا 223 | پدر و پسر، احساس گناه (همان نمونهٔ بخش ۱۰) |
| 10:50 تا 11:01 | 162 تا 165 | شوخی برادرانه بعد از مسابقه (`Sore loser.`). cue 162 دوگوینده است. |
| 15:03 تا 15:29 | 228 تا 235 | دلداری برادر، `I love you, brother`. ۸ cue است، پس شاید باید زیرمجموعه بسازی. |
| 27:37 تا 27:46 | 426 تا 429 | نگرانی و دلگرمی: `I don't like it, it's too dangerous.` / `I will be fine. Trust me.` / `Alright.` (۳ جمله؛ cueهای 427 و 428 یک line می‌شوند) |
| 43:42 تا 44:00 | 587 تا 591 | `as we know it`، `now more than ever`، `I wonder if…`، `for all we know` (۵ جمله) |

---

## ۱۲. قوانین (همان‌هایی که استودیو و اعتبارسنج اجرا می‌کنند)

| کد | خطا (فایل وارد استودیو نمی‌شود) |
| --- | --- |
| R1 | `movieId` با `<targetLanguage>-` شروع نشده است |
| R2 | id گوینده تکراری است |
| R3 | id کارت‌ها به ترتیب `c-1`، `c-2`، … نیست |
| R4 | پایان کارت قبل از شروعش است، یا طول کارت بیرون از ۳ تا ۶۰ ثانیه است |
| R5 | کارت بعد از پایان ویدئو تمام می‌شود (استودیو با ویدئوی واقعی بررسی می‌کند) |
| R6 | id جمله `c-N-l-M` و به ترتیب نیست |
| R7 | گویندهٔ جمله در `speakers` نیست |
| R8 | طول جمله بیرون از ۰٫۳ تا ۲۰ ثانیه است |
| R9 | جمله بیرون از بازهٔ کارتش است |
| R10 | جمله‌ها به ترتیب زمان نیستند |
| R11 | tokenها عیناً و به ترتیب در متن نیامده‌اند |
| R12 | `lexemeId` به زبان فیلم نیست (`en:` برای انگلیسی) |
| R13 | ارجاع به جمله‌ای که در همین کارت نیست |
| R14 | id تکراری داخل یک کارت |
| R15 | `correctId` جزو گزینه‌ها نیست |
| R16 | کارت‌ها به ترتیب زمان فیلم نیستند |
| **R17** | **تعداد کارت بیرون از ۵ تا ۳۵ است** |
| **R18** | **کارت کمتر از ۲ یا بیشتر از ۵ جمله دارد** |

| کد | هشدار کیفیت (با `--strict` مانع تحویل است) |
| --- | --- |
| W1 | تعداد کارت با مدت فیلم نمی‌خواند (بخش ۳) |
| W2 | طول کارت بیرون از ۶ تا ۳۵ ثانیه است |
| W3 | یک line بیش از دو جمله دارد |
| W4 | کارت واژه ندارد، یا گرامر، جمله/اصطلاح و نکته هیچ‌کدام را ندارد |
| W5 | بیش از ۴۵٪ کارت‌ها در یک ربع فیلم‌اند |
| W6 | حاشیهٔ بیش از ۳ ثانیه، حاشیهٔ کمتر از ۰٫۲ ثانیه، یا بیش از ۵ ثانیه سکوت بین دو جمله |
| W7 | کارت روی کارت قبلی افتاده است |
| W8 | کارت سؤال ندارد |
| W9 | `subtitleText` با `text` یکی است |
| W10 | کارت بیش از یک دقیقه بعد از آخرین cue زیرنویس تمام می‌شود |
| W11 | گوینده‌ای تعریف شده که هیچ جمله‌ای ندارد |

اعتبارسنج اسکیما را هم بررسی می‌کند: فیلد اضافه یا جاافتاده، نوع اشتباه و رشتهٔ خالی خطا هستند.

---

## ۱۳. بررسی پیش از تحویل

### اعتبارسنج

ریپوی استودیو را **بیرون از ریپوی محتوا** کلون کن و اجرا کن:

```bash
git clone --depth 1 --branch arena/0bd4efcc-reedance-desktop https://github.com/khodehydro/reedance-desktop.git /tmp/reedance-desktop
cd /tmp/reedance-desktop && ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
npm run validate:draft -- "/path/to/reedance-doc/reeview/Iyanu The War of Twin Princes/Iyanu The War of Twin Princes.reeview.json" --strict
```

خروجی درست این شکلی است، با `✓` و بدون هیچ خط `ERROR` یا `QUALITY`:

```
✓ …/Iyanu The War of Twin Princes.reeview.json  contentType=reeview cards=24 lines=… clipTime=… estPack=~… MB span=…
1/1 draft(s) pass (strict).
```

اگر واقعاً نمی‌توانی اعتبارسنج را اجرا کنی، این را در گزارش صریح بگو و چک‌لیست زیر را **یک‌به‌یک** خودت بررسی کن.

### چک‌لیست

- [ ] **فایل:** فقط یک فایل `.reeview.json` کنار زیرنویس ساخته شده؛ پوشه و فایل دیگری ساخته نشده. UTF-8 بدون BOM است.
- [ ] **تعداد کارت:** در محدودهٔ بخش ۳ است (Iyanu: ۱۹ تا ۲۹، هدف ۲۴).
- [ ] **جمله‌ها:** هر کارت ۲ تا ۵ جمله دارد و هر جمله یک جمله است (یا حداکثر دو جملهٔ کوتاه یک گوینده).
- [ ] **زمان‌ها:**
  - همه از زیرنویس آمده‌اند.
  - مرز کارت‌ها در سکوت ۰٫۵ ثانیه یا بیشتر است و هیچ گفتاری داخل کارت بیرون از جمله‌ها نمانده.
- [ ] **ترتیب و شماره‌گذاری:** کارت‌ها به ترتیب زمان‌اند، روی هم نمی‌افتند و `c-1` تا `c-N` شماره دارند.
- [ ] **بازه‌های ممنوع:** هیچ کارتی در بازه‌های ممنوع بخش ۱۱ نیست. `contextFa` و `summaryFa` اسپویل ندارند.
- [ ] **tokenها:** کل متن را به ترتیب پوشش می‌دهند.
- [ ] **lexemeId:** همه `en:` هستند و هر واژهٔ vocabulary فقط در یک کارت آمده.
- [ ] **محتوای هر کارت:** دست‌کم یک واژه، دست‌کم یکی از گرامر، جمله/اصطلاح یا نکته، و ۲ تا ۳ سؤال دارد. هیچ کلید `idioms`ی نیست.
- [ ] **سؤال‌ها:** `correctId`ها درست‌اند و `presentationOrder` با ترتیب درست فرق دارد.
- [ ] **گوینده‌ها:** همه جمله دارند و `subtitleText` فقط جایی آمده که متن فرق دارد.
- [ ] **فارسی:** نیم‌فاصله‌ها درست‌اند و «ی» و «ک» فارسی‌اند.

### گزارش پایانی (در پیام تحویل)

1. **لینک فایل** پوش‌شده.
2. **خروجی کامل** `validate:draft --strict`.
3. **جدول کارت‌ها:**

   | کارت | بازه | cueها | عنوان فارسی | تعداد جمله | گوینده‌ها |
   | --- | --- | --- | --- | --- | --- |

4. **موارد مشکوک:**
   - هر جا گوینده را حدس زدی یا `subtitleText` گذاشتی.
   - هر جا مرز کارت زنجیره‌ای است (استثنای بخش ۵).

   اپراتور این‌ها را در استودیو با ویدئو بررسی می‌کند.

---

## پیوست الف: اسکریپت کمکی `srt_tool.py`

این اسکریپت را در `/tmp/srt_tool.py` ذخیره کن، نه در ریپو. فقط به Python 3 نیاز دارد.

```python
"""ReeView helper: python3 srt_tool.py <film.srt> [blocks | <firstCue> <lastCue>]"""
import re, sys

REAL_GAP = 500  # ms; a shorter gap means the cues are chained (end = next start), not a real pause

def ms(t):
    h, m, s, f = map(int, re.split(r"[:,.]", t))
    return ((h * 60 + m) * 60 + s) * 1000 + f

def clock(v):
    return f"{v // 3600000}:{v // 60000 % 60:02d}:{v // 1000 % 60:02d}.{v % 1000:03d}"

def load(path):
    text = open(path, encoding="utf-8-sig").read().replace("\r", "")
    cues = []
    for block in re.split(r"\n\s*\n", text.strip()):
        lines = block.split("\n")
        m = re.match(r"(\S+)\s*-->\s*(\S+)", lines[1])
        cues.append({"n": int(lines[0]), "start": ms(m[1]), "end": ms(m[2]), "text": " / ".join(lines[2:])})
    return cues

def card_bounds(cues, first, last):
    i = next(k for k, c in enumerate(cues) if c["n"] == first)
    j = next(k for k, c in enumerate(cues) if c["n"] == last)
    prev_end = cues[i - 1]["end"] if i > 0 else 0
    next_start = cues[j + 1]["start"] if j + 1 < len(cues) else cues[j]["end"] + 2000
    before, after = cues[i]["start"] - prev_end, next_start - cues[j]["end"]
    notes = []
    if before >= REAL_GAP:
        start = max(prev_end + 100, cues[i]["start"] - 700)
    else:
        start = cues[i]["start"] - 200
        notes.append(f"start edge is chained to cue {cues[i - 1]['n']}: card starts 0.2 s before the first line (avoid if you can)")
    last_line_end = cues[j]["end"]
    if after >= REAL_GAP:
        end = min(next_start - 100, last_line_end + 700)
    else:
        last_line_end = next_start - 250
        end = next_start - 150
        notes.append(f"end edge is chained to cue {cues[j + 1]['n']}: set the last line endMs={last_line_end} (avoid if you can)")
    return start, end, last_line_end, notes

if __name__ == "__main__":
    cues = load(sys.argv[1])
    mode = sys.argv[2] if len(sys.argv) > 2 else "cues"
    if mode == "blocks":  # speech blocks between real pauses: the natural card candidates
        block = [cues[0]]
        def show(b):
            print(f"\n[{clock(b[0]['start'])} – {clock(b[-1]['end'])}] cues {b[0]['n']}–{b[-1]['n']} ({len(b)} cues, {(b[-1]['end'] - b[0]['start']) / 1000:.1f}s)")
            for c in b:
                print(f"   {c['n']:>4} {c['start']:>8} {c['end']:>8}  {c['text']}")
        for c in cues[1:]:
            if c["start"] - block[-1]["end"] >= REAL_GAP:
                show(block); block = []
            block.append(c)
        show(block)
    elif len(sys.argv) == 4:
        s, e, line_end, notes = card_bounds(cues, int(sys.argv[2]), int(sys.argv[3]))
        print(f"card startMs={s} endMs={e} ({clock(s)} – {clock(e)}, {(e - s) / 1000:.1f}s); last line endMs={line_end}")
        for note in notes:
            print("NOTE:", note)
    else:
        print(f"cues={len(cues)} firstCueStartMs={cues[0]['start']} lastCueEndMs={cues[-1]['end']}")
        prev = 0
        for c in cues:
            flag = "TAG " if re.search(r"[\[(]", c["text"]) else ("DASH" if c["text"].startswith("-") else "    ")
            print(f"{c['n']:>5} {c['start']:>8} {c['end']:>8} gap={(c['start'] - prev) / 1000:5.2f} {flag} {c['text']}")
            prev = c["end"]
```

**استفاده:**

```bash
python3 /tmp/srt_tool.py "Iyanu The War of Twin Princes.srt"            # همهٔ cueها با میلی‌ثانیه و فاصله
python3 /tmp/srt_tool.py "Iyanu The War of Twin Princes.srt" blocks     # بلوک‌های گفتار بین سکوت‌ها
python3 /tmp/srt_tool.py "Iyanu The War of Twin Princes.srt" 217 223    # مرز کارتِ cue 217 تا 223
```

## پیوست ب: اسکلت سطح بالا برای Iyanu

```json
{
  "draftSchemaVersion": 1,
  "contentType": "reeview",
  "movieId": "en-iyanu-the-war-of-twin-princes",
  "targetLanguage": "en",
  "locale": "en-GB",
  "level": "B1",
  "title": { "fa": "ایانو: جنگ شاهزاده‌های دوقلو", "en": "Iyanu: The War of Twin Princes" },
  "work": { "kind": "animation", "originalTitle": "Iyanu: The War of Twin Princes" },
  "summaryFa": "… (۱ تا ۳ جمله: Adura با دفترچهٔ Boju داستان دوقلوهای Elu را برای Iyanu می‌خواند؛ بدون لو دادن پایان)",
  "summaryEn": "…",
  "subtitle": {
    "fileName": "Iyanu The War of Twin Princes.srt",
    "cueCount": 771,
    "firstCueStartMs": 10083,
    "lastCueEndMs": 3654642,
    "kind": "sdh"
  },
  "createdAt": "…",
  "generator": "reedance-content-agent",
  "speakers": [
    { "id": "oba-adedeji", "name": "Oba Adedeji", "nameFa": "اوبا آدِدِجی", "gender": "male" },
    { "id": "laja", "name": "Prince Laja", "nameFa": "شاهزاده لاجا", "gender": "male" }
  ],
  "cards": []
}
```

`speakers` را با همهٔ گوینده‌های کارت‌هایت کامل کن و `cards` را با ۱۹ تا ۲۹ کارت (هدف ۲۴) پر کن.
