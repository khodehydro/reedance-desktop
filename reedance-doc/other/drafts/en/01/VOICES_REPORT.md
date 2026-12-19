# ویس‌های مدرس — ۱۶ پیش‌نویس `reedance/en/01`

این گزارش طبق `docs/interop/SONG_VOICES_FA.md` (بخش ۱۱٫۴) نوشته شده است. به هر ۱۶ فایل فقط کلید `voices` اضافه شد (نسخهٔ ۱)؛ هیچ بخش، متن، ترجمه یا شناسه‌ای تغییر نکرد و `class` دست نخورد. مدرس همهٔ آهنگ‌ها `{"nameFa": «سارا»، "gender": "woman"}` است، چون کاربر جنسیت و نام دیگری تعیین نکرد. هیچ `audio`، زمان یا مدیایی در پیش‌نویس‌ها نیست.

## روش و اعتبارسنجی

هر فایل با استودیوی ۱٫۰٫۴۸ (شاخهٔ `arena/0bd4efcc-reedance-desktop`) و دستور زیر سنجیده شد:

```bash
npm run validate:draft -- "<draft>" --strict --require-voices --baseline "<original before the change>"
```

در همهٔ ۱۶ فایل، قواعد ویس‌ها (V1–V12 و W1–W8) **صفر خطا و صفر هشدار** دارند و آمار `voices=` در خروجی ظاهر می‌شود؛ `changedLines=0` هم نشان می‌دهد هیچ سطری از `lyrics` عوض نشده است. طول هر باکس بین ۱۱۷۰ تا ۱۵۳۰ حرف است (یعنی ۹۰ تا ۱۱۸ ثانیه با ۱۳ حرف در ثانیه، درست داخلِ بازهٔ هدفِ ۱۱۷۰ تا ۲۳۴۰ حرف و ۹۰ تا ۱۸۰ ثانیه) و کلِ هر آهنگ بین ۶:۰۱ و ۹:۲۲ می‌ماند، زیر سقفِ ۱۵ دقیقه. هر باکس ۲ سؤال دارد (در `Rare` باکس دوم ۳ سؤال)، هر سؤال فقط از همان `scriptFa` جواب‌پذیر است، و هیچ‌کدام صورتِ سؤال، جملهٔ مرتب‌کردنی یا جملهٔ جای خالیِ تب آزمون را کپی نمی‌کند (W6).

## جمع‌بندی

| آهنگ | باکس | مدت برآوردی | حروف `scriptFa` | سؤال |
|---|---|---|---|---|
| A Year Without Rain | 4 | 6:58 | 5431 | 8 |
| Come & Get It | 4 | 6:59 | 5445 | 8 |
| It Ain't Me (with Selena Gomez) | 4 | 6:42 | 5226 | 8 |
| Kill Em With Kindness | 4 | 6:54 | 5378 | 8 |
| Let Me Get Me | 4 | 6:52 | 5352 | 8 |
| Look At Her Now | 4 | 6:21 | 4948 | 8 |
| Lose You To Love Me | 4 | 6:35 | 5131 | 8 |
| My Mind & Me | 4 | 6:42 | 5229 | 8 |
| Naturally | 4 | 6:43 | 5244 | 8 |
| People You Know | 4 | 6:31 | 5088 | 8 |
| Rare | 5 | 8:58 | 6999 | 11 |
| Round & Round | 4 | 6:20 | 4939 | 8 |
| Selfish Love (with Selena Gomez) | 4 | 6:47 | 5286 | 8 |
| Single Soon | 5 | 9:22 | 7309 | 10 |
| Who Says | 4 | 6:29 | 5051 | 8 |
| Younger And Hotter Than Me | 4 | 6:36 | 5145 | 8 |
| **مجموع** | **66** | **111:48** | **87201** | **133** |

## آهنگ به آهنگ

### A Year Without Rain

`voices=` در اعتبارسنج: **4 باکس، ~6:58** (مجموع 5431 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | Can't help it — «کمک» اینجا معنی نمی‌دهد | `mistake` | 1372 | choice، blank | تب اصطلاح‌ها فقط معنیِ «دستِ خودم نیست» را می‌دهد؛ باکس سه ساختار (it، ing و but) و ترجمهٔ غلطِ «نمی‌توانم کمک کنم» را اضافه می‌کند. |
| v-2 | no matter what — بدونِ that و بدونِ جابه‌جایی | `usage` | 1363 | choice، truefalse | گرامر الگوی no matter what I do را در یک خط نام می‌برد؛ باکس کلِ الگو با who/where/how، حذفِ do و اشتباهِ no matter about را می‌آورد. |
| v-3 | like + اسم یا like + جمله — دو تشبیه، دو ساختار | `usage` | 1370 | choice، blank | گرامر simile-like فقط وجود تشبیه را می‌گوید؛ باکس like + اسم را از like + جمله جدا می‌کند و تفاوتش با as … as را نشان می‌دهد. |
| v-4 | gonna و حذف g — چیزی که در آهنگ می‌شنوی | `colloquial` | 1326 | listen، blank | گرامر gonna-existential و informal-forms را جدا و کوتاه آورده؛ باکس قاعدهٔ صوتی را صریح می‌کند (gonna بدون to، حذف g) و با یک سؤال شنیدنی می‌سنجد. |

### Come & Get It

`voices=` در اعتبارسنج: **4 باکس، ~6:59** (مجموع 5445 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | come and get it — دعوتی که در خانه هم می‌شنوی | `usage` | 1348 | choice، blank | تب اصطلاح‌ها معنیِ عاشقانهٔ come and get it را دارد؛ باکس کاربردِ روزمرهٔ آن در خانه و تلفظِ چسبیدهٔ and را اضافه می‌کند. |
| v-2 | ain't gotta — نفیِ باید، در زبان گفتاری | `colloquial` | 1393 | choice، truefalse | گرامر فقط می‌گوید ain't شکلِ گفتاریِ am not/isn't است؛ باکس gotta را اضافه می‌کند، فرقِ ain't gotta با mustn't را می‌گوید و نفیِ دوبلِ همان آهنگ را توضیح می‌دهد. |
| v-3 | once I get it — once با زمان حال، معنیِ آینده | `usage` | 1348 | choice، blank | گرامر بندِ زمان را کلی توضیح می‌دهد؛ باکس قاعدهٔ حالِ ساده بعد از once و تفاوتِ آن با when را روشن می‌کند. |
| v-4 | too shy to show — «آن‌قدر خجالتی که نمی‌شود» | `mistake` | 1356 | choice، blank | گرامر too-infinitives را نام می‌برد؛ باکس معنای «آن‌قدر … که نمی‌شود»، نقشِ not و تفاوت با very را می‌آموزد. |

### It Ain't Me (with Selena Gomez)

`voices=` در اعتبارسنج: **4 باکس، ~6:42** (مجموع 5226 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | Who's gonna …? — پرسشِ بلند با gonna | `usage` | 1276 | choice، blank | گرامر auxiliaries فقط who's gonna را فهرست می‌کند؛ باکس gonna + فعل ساده و گذرِ پرسش سوم به حال استمراری را توضیح می‌دهد. |
| v-2 | the dark side of the morning — صبحی که طرفِ تاریک دارد | `meaning` | 1447 | choice، truefalse | تب اصطلاح‌ها ترجمهٔ dark side of the morning را دارد؛ باکس می‌گوید چرا صبح اینجا نشانهٔ شروعِ خوب نیست و چه ساعتی از شبانه‌روز است. |
| v-3 | I've had enough یا I had enough؟ | `mistake` | 1310 | choice، truefalse | تب اصطلاح‌ها «به ستوه آمدن» را می‌دهد؛ باکس I had enough (روایتِ گذشته) را از I've had enough (عصبانیتِ الان) جدا می‌کند. |
| v-4 | whiskey neat و on the rocks — دو اصطلاح بار | `usage` | 1193 | match، choice | گرامر neat را فقط «ویسکیِ خالی» ترجمه می‌کند؛ باکس on the rocks و straight up را اضافه می‌کند و کاربردِ سفارش در بار را می‌آموزد. |

### Kill Em With Kindness

`voices=` در اعتبارسنج: **4 باکس، ~6:54** (مجموع 5378 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | Kill 'em with kindness — kindness سلاح است | `meaning` | 1405 | choice، truefalse | تب اصطلاح‌ها معنیِ اصطلاح را می‌دهد؛ باکس استعاره را باز می‌کند، می‌گوید 'em به چه کسی برمی‌گردد و چرا خشونتی در کار نیست. |
| v-2 | put down و put out — یک فعل، دو ذره، دو معنی | `usage` | 1450 | match، choice | گرامر phrasal-particles هر دو فعل را فقط نام می‌برد؛ باکس ذره‌ها را با put on می‌سنجد و غلطِ put down the fire را نشان می‌دهد. |
| v-3 | everyday یا every day؟ — فاصله‌ای که معنی را عوض می‌کند | `mistake` | 1256 | blank، choice | گرامر everyday-spacing قاعده را در یک خط می‌گوید؛ باکس آزمونِ صفت/قید را با مثال‌های تازه و کاربرد در ایمیل تمرین می‌کند. |
| v-4 | running out of time — «وقت تمام شدن» با of | `usage` | 1267 | choice، blank | تب اصطلاح‌ها «وقت کم آوردن» را دارد؛ باکس دو ساختارِ run out of X و time is running out را از هم جدا می‌کند و of را تثبیت می‌کند. |

### Let Me Get Me

`voices=` در اعتبارسنج: **4 باکس، ~6:52** (مجموع 5352 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | I won't let me get me — سه بار «من» در یک جمله | `meaning` | 1340 | choice، truefalse | گرامر self-reference ساختار را فقط نام می‌برد؛ باکس نقشِ دو me و معنای get me (آسیب زدن) را روشن می‌کند. |
| v-2 | let my mind rest — let با مفعول و فعل ساده | `usage` | 1282 | blank، choice | گرامر let-rest را فهرست می‌کند؛ باکس let + مفعول + فعل ساده را با allow … to مقایسه می‌کند و کاربردِ روزمره می‌دهد. |
| v-3 | for once — «برای یک بار هم که شده» | `usage` | 1324 | choice، truefalse | تب اصطلاح‌ها for once را ترجمه می‌کند؛ باکس بارِ عاطفیِ آن را از one time جدا می‌کند و just this once را اضافه می‌کند. |
| v-4 | turn it inside-out — «از درون دگرگون کردن» | `meaning` | 1406 | choice، truefalse | تب اصطلاح‌ها heart را فقط ترجمه می‌کند؛ باکس کاربردِ تحت‌اللفظی (پلیور) و استعاری (زندگی) را با هم نشان می‌دهد و قاعدهٔ خط تیره را می‌گوید. |

### Look At Her Now

`voices=` در اعتبارسنج: **4 باکس، ~6:21** (مجموع 4948 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | dodge a bullet — جاخالی دادن از یک بلای بزرگ | `meaning` | 1303 | choice، truefalse | تب اصطلاح‌ها dodge a bullet را ترجمه می‌کند؛ باکس استعاره را باز می‌کند و جفتِ sad/glad را در همان جمله توضیح می‌دهد. |
| v-2 | Shiny 'til it wasn't — حذفِ هوشمندانه در پایان جمله | `colloquial` | 1261 | choice، blank | گرامر until-ellipsis این حذف را نام می‌برد؛ باکس قاعده را صریح می‌کند و هم‌خوانیِ فعل کمکی (wasn't/doesn't) را می‌آموزد. |
| v-3 | soak up the tears — مایع و عاطفه در یک فعل | `usage` | 1214 | choice، blank | تب اصطلاح‌ها soak up the tears را ترجمه می‌کند؛ باکس معنای تحت‌اللفظی (حوله، آفتاب، اطلاعات) را اضافه می‌کند. |
| v-4 | on the up — رو به بالا، در گفتار | `colloquial` | 1170 | choice، truefalse | تب اصطلاح‌ها on the up را «رو به بهبود» می‌دهد؛ باکس ثبتِ گفتاریِ آن و تفاوتش با on top را روشن می‌کند. |

### Lose You To Love Me

`voices=` در اعتبارسنج: **4 باکس، ~6:35** (مجموع 5131 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | I needed to lose you to find me — هدف با to | `usage` | 1201 | choice، blank | گرامر need-purpose ساختار را در یک خط دارد؛ باکس نقشِ دو to (یکی مالِ need، یکی هدف) را از هم جدا می‌کند. |
| v-2 | rose-colored glasses — عینکی که خوبی‌ها را بزرگ می‌کند | `meaning` | 1426 | choice، truefalse | تب اصطلاح‌ها خوش‌بینیِ غیرواقعی را می‌دهد؛ باکس all distorted و ساختارِ through را اضافه می‌کند. |
| v-3 | let it burn — let با مفعول و فعل ساده | `colloquial` | 1332 | choice، truefalse | گرامر let-bare فقط حذفِ to را می‌گوید؛ باکس تقابلِ you let it burn با I let it burn و اثرِ آن بر داستان را توضیح می‌دهد. |
| v-4 | in the thick of — وسطِ گرفتاری | `usage` | 1172 | choice، blank | تب اصطلاح‌ها in the thick of healing را ترجمه می‌کند؛ باکس ساختارِ of + اسم، of it و تفاوتِ thick با hard را می‌آموزد. |

### My Mind & Me

`voices=` در اعتبارسنج: **4 باکس، ~6:42** (مجموع 5229 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | feel heard — احساسِ شنیده شدن، با اسم مفعول | `usage` | 1264 | choice، blank | گرامر feel-heard ساختار را نام می‌برد؛ باکس feel seen/understood/respect و تفاوتِ hear me با feel heard را اضافه می‌کند. |
| v-2 | sweep it under the table — زیرِ فرش نکردن، زیرِ میز کردن | `meaning` | 1345 | choice، truefalse | تب اصطلاح‌ها معنیِ پنهان کردن را می‌دهد؛ باکس می‌گوید انگلیسی «میز» می‌گوید نه «فرش» و جفتش با hide in the glory را نشان می‌دهد. |
| v-3 | feel like a burden — بارِ دیگران بودن | `usage` | 1286 | blank، choice | تب اصطلاح‌ها burden را ترجمه می‌کند؛ باکس قاعدهٔ a burden و زنجیرهٔ آن با add to concern را روشن می‌کند. |
| v-4 | it gets hard to breathe — get + صفت برای تغییر | `usage` | 1334 | choice، blank | گرامر get-hard-infinitive را فهرست می‌کند؛ باکس get + صفت را از get along جدا می‌کند و تغییرِ تدریجی را توضیح می‌دهد. |

### Naturally

`voices=` در اعتبارسنج: **4 باکس، ~6:43** (مجموع 5244 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | naturally و natural — قید و صفت در یک خط | `mistake` | 1365 | blank، choice | گرامر adverb-adjective تفاوت را کلی می‌گوید؛ باکس جای هر کدام را با مثال تازه تثبیت می‌کند و intuitive را (که قیدِ رایج ندارد) اضافه می‌کند. |
| v-2 | You are the thunder and I am the lightning — دو نیمهٔ یک نیرو | `meaning` | 1275 | choice، truefalse | تب اصطلاح‌ها هر دو واژه را ترجمه می‌کند؛ باکس غیرقابل‌شمارش بودنشان و پیوندشان با sparks fly و force of nature را نشان می‌دهد. |
| v-3 | don't have to try — لازم نیست، نه ممنوع است | `mistake` | 1327 | choice، blank | گرامر no-obligation فقط ساختار را دارد؛ باکس تفاوتِ don't have to با mustn't و don't need to را می‌آموزد. |
| v-4 | it's meant to be — تقدیر در یک عبارت | `meaning` | 1277 | choice، blank | گرامر be-meant-to-be را فهرست می‌کند؛ باکس meant to + فعل («قرار است») و معنای «قسمت بوده» را از هم جدا می‌کند. |

### People You Know

`voices=` در اعتبارسنج: **4 باکس، ~6:31** (مجموع 5088 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | people you know to people you don't — اسم جمع با فعل جمع | `mistake` | 1256 | choice، truefalse | گرامر countability فقط people را نام می‌برد؛ باکس جمع بودنِ آن و حذفِ فعل در people you don't را با هم توضیح می‌دهد. |
| v-2 | we were on fire — آتش به جای شور | `meaning` | 1301 | choice، truefalse | تب اصطلاح‌ها on fire را ترجمه می‌کند؛ باکس قوسِ آتش تا خاکستر (ashes and dust) و کاربردِ آن برای تیم و اجرا را اضافه می‌کند. |
| v-3 | wish I could — آرزو دربارهٔ گذشتهٔ نزدیک | `usage` | 1201 | choice، blank | گرامر wish-could را فهرست می‌کند؛ باکس wish I had را برای پشیمانیِ گذشته اضافه می‌کند و تفاوتشان را روشن می‌کند. |
| v-4 | what hurts the most — ساختارِ تأکیدی با what | `usage` | 1330 | choice، blank | گرامر what-cleft ساختار را نام می‌برد؛ باکس نقشِ the most و کاربردِ تأکیدیِ آن در مکالمه را می‌آموزد. |

### Rare

`voices=` در اعتبارسنج: **5 باکس، ~8:58** (مجموع 6999 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | I'm not claiming to — فعلِ حذف‌شده بعد از to | `usage` | 1474 | blank، truefalse | گرامر have-it-all فقط پیوندِ دو خط را می‌گوید؛ باکس حذفِ فعل بعد از to را با سه مثال تازه (I'd love to، I'm not planning to) جا می‌اندازد. |
| v-2 | Burnin' toast in the toaster — تصویرِ یک زندگیِ مشترک | `meaning` | 1482 | choice، truefalse، order | تب اصطلاح‌ها burn toast را ترجمه می‌کند؛ باکس تضادِ آن با آرزوهای بلند و نگاهِ بیرونیِ saw را توضیح می‌دهد. |
| v-3 | too high یا very high — «بیش از حد» با بارِ منفی | `mistake` | 1371 | choice، blank | گرامر comparative-too فقط too + صفت را می‌گوید؛ باکس جفت‌های کمینهٔ too/very و ساختارِ too … to را می‌آموزد. |
| v-4 | call you baby — صدا زدن با یک اسم | `usage` | 1269 | blank، truefalse | تب اصطلاح‌ها call you baby را ترجمه می‌کند؛ باکس قاعدهٔ بدونِ as بودنِ call + مفعول + اسم و تفاوتش با call به معنیِ تلفن زدن را می‌دهد. |
| v-5 | make و let — اجبار و اجازه، بدون to | `mistake` | 1403 | choice، match | گرامر count-reasons و future-nested دو ساختار را جدا دارند؛ باکس make در برابر let، فعلِ بدون to و این نکته که در make me cry چه کسی گریه می‌کند را یک‌جا می‌آورد. |

### Round & Round

`voices=` در اعتبارسنج: **4 باکس، ~6:20** (مجموع 4939 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | get me dizzy و got my heart racin' — get با دو ساختار | `usage` | 1316 | choice، blank | گرامر got-object-ing و get-adjective را جدا فهرست کرده؛ باکس دو ساختارِ get را کنار هم می‌گذارد و تفاوتشان با make را نشان می‌دهد. |
| v-2 | act like you don't know me — وانمود کردن با like | `usage` | 1217 | choice، blank | گرامر act-like فقط ساختار را نام می‌برد؛ باکس ترتیبِ عادیِ جمله بعد از like و خانوادهٔ feel/look/sound like را اضافه می‌کند. |
| v-3 | love me, love me not — حذفِ do در عبارتِ بازی | `colloquial` | 1207 | choice، truefalse | گرامر love-formula این عبارت را فهرست می‌کند؛ باکس ریشهٔ بازیِ گلبرگ‌چینی و حذفِ do you را توضیح می‌دهد. |
| v-4 | push my feelings to the side — کنار زدن، با to the side | `usage` | 1199 | blank، choice | تب اصطلاح‌ها push aside را ترجمه می‌کند؛ باکس حرف اضافهٔ to، تفاوتش با put و تقابلش با bring 'em back را می‌آموزد. |

### Selfish Love (with Selena Gomez)

`voices=` در اعتبارسنج: **4 باکس، ~6:47** (مجموع 5286 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | got me thinking — get + مفعول + ing در گفتار | `usage` | 1243 | choice، blank | تب اصطلاح‌ها got me thinking را «به فکر انداختن» ترجمه می‌کند؛ باکس ساختارِ get + مفعول + ing، تفاوتش با make و فرقِ آن با have got را می‌دهد. |
| v-2 | you be gettin' me thinking — be برای عادت | `colloquial` | 1259 | choice، truefalse | گرامر habitual-be این be را فقط نام می‌برد؛ باکس می‌گوید در نثر معیار با always یا keep + ing گفته می‌شود و در نامهٔ رسمی جایی ندارد. |
| v-3 | Does somebody else care? — پرسش با does و فعل ساده | `mistake` | 1469 | choice، blank | گرامر questions فقط پرسش با does را فهرست می‌کند؛ باکس حذفِ s را با مثال تازه تثبیت می‌کند و می‌گوید کِی اصلاً do لازم نیست. |
| v-4 | all this time — مدتِ طولانی با this | `usage` | 1315 | choice، blank | گرامر time-place این عبارت را در فهرست دارد؛ with this/that و جفت‌شدنش با still را باکس روشن می‌کند. |

### Single Soon

`voices=` در اعتبارسنج: **5 باکس، ~9:22** (مجموع 7309 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | I'ma … — تصمیمِ خودی، نه آیندهٔ دور | `colloquial` | 1413 | choice، blank | گرامر future-going-to فقط I'ma را فهرست می‌کند؛ باکس I'ma = I'm gonna، نبودِ to و اثرِ تکرارِ سه‌باره را توضیح می‌دهد. |
| v-2 | high-maintenance — لقبی که با احتیاط به کار می‌رود | `usage` | 1530 | truefalse، match | گرامر high-maintenance واژه را نام می‌برد؛ باکس هشدارِ توهین‌آمیز بودنش، worth a try بدونِ to و low-maintenance را اضافه می‌کند. |
| v-3 | break the news — خبر را شکستن یا رساندن؟ | `meaning` | 1438 | choice، blank | تب اصطلاح‌ها break the news را ترجمه می‌کند؛ باکس حرف اضافهٔ to و تفاوتش با in the news را می‌آموزد. |
| v-4 | Should I …? — پرسشِ تصمیم با خودت | `usage` | 1403 | choice، truefalse | گرامر should-questions ساختار را دارد؛ باکس نبودِ do و to، و کاربردِ تصمیم‌گیریِ Should I را تمرین می‌کند. |
| v-5 | pick out و try on — دو فعلِ جدا شدنی در خرید | `sound` | 1525 | choice، listen | گرامر phrasal-particles دو فعل را فقط نام می‌برد؛ باکس قاعدهٔ جدا شدنی با ضمیر (try it on) و تفاوتِ صوتیِ dress/shoes را می‌آموزد. |

### Who Says

`voices=` در اعتبارسنج: **4 باکس، ~6:29** (مجموع 5051 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | Who says? — پرسشی که جواب می‌خواهد، نه اطلاعات | `usage` | 1241 | choice، blank | گرامر subject-questions فقط ساختار پرسش از فاعل را دارد؛ باکس نقشِ ردِ ادعا، نبودِ do و تفاوتِ who says با who said را نشان می‌دهد. |
| v-2 | I'm no beauty queen و I'm not a beauty queen | `mistake` | 1213 | choice، blank | گرامر such-no-only به no + اسم اشاره دارد؛ باکس تفاوتِ آن با not a را با سه جملهٔ تازه و قاطعیتش را روشن می‌کند. |
| v-3 | keep whitin' out the truth — keep + ing برای تکرار | `usage` | 1265 | choice، blank | گرامر keep-ing را فهرست می‌کند؛ باکس white out (اصلاحِ کاغذ و استعارهٔ محوِ حقیقت)، املای whitin' و تفاوتش با wipe out را می‌دهد. |
| v-4 | a diamond in the rough — ارزشی که هنوز صیقل نخورده | `meaning` | 1332 | choice، truefalse | تب اصطلاح‌ها استعدادِ خام را ترجمه می‌کند؛ باکس نقشِ آن به‌عنوان جوابِ تحقیر، who are you to judge و گونهٔ rough diamond را اضافه می‌کند. |

### Younger And Hotter Than Me

`voices=` در اعتبارسنج: **4 باکس، ~6:36** (مجموع 5145 حرف).

| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |
|---|---|---|---|---|---|
| v-1 | not getting any younger — یک ساختارِ کامل برای سن | `usage` | 1280 | choice، truefalse | تب اصطلاح‌ها not getting any younger را ترجمه می‌کند؛ باکس get + مقایسه‌ای و حذفِ فعل پس از seem to را توضیح می‌دهد. |
| v-2 | Wish I never loved you — wish با گذشتهٔ ساده | `usage` | 1399 | choice، blank | گرامر wish فقط الگو را نام می‌برد؛ باکس گذشته بعد از wish، تفاوتِ never با didn't و wish I had را می‌آموزد. |
| v-3 | Is it all in my head? — پرسشی که جواب ندارد | `meaning` | 1211 | choice، truefalse | تب اصطلاح‌ها in my head را ترجمه می‌کند؛ باکس تفاوتش با on my mind و should have moved on را روشن می‌کند. |
| v-4 | someone else — «یک نفرِ دیگر»، با else | `usage` | 1255 | choice، blank | گرامر pronouns/question به else اشاره‌ای ندارد؛ باکس جای else بعد از someone/nothing/what و زنجیرهٔ سه‌بارهٔ آهنگ را می‌آموزد. |

## هشدارهای باقی‌مانده

**هشدارهای ویس‌ها: صفر** در هر ۱۶ فایل. موارد زیر از تب‌های دیگر می‌آیند، پیش از این کار هم بودند و طبق بخش ۱۱٫۱ (فقط `voices` اضافه می‌شود) دست نخوردند:

- `A Year Without Rain`: کلاسِ همین فایل (کارِ پیشینِ همین شاخه، نه این وظیفه) ۱۷ مورد کیفیت می‌گیرد: Q2 طولِ ۶٫۸ دقیقه در برابر بازهٔ قدیمیِ استودیو، و چند Q4 (فاصلهٔ کمِ سؤال‌ها)، Q5 (۱۳ مکث) و Q8 (نبودِ گامِ بازنویسی). در `origin/arena/e0836162-reedance-doc` پیش از دست‌زدنِ من هم دقیقاً همین ۱۷ مورد بود و فقط با قواعد کلاسِ نسخهٔ ۱٫۰٫۴۸ سنجیده می‌شود؛ `voices` این فایل تمیز است و بخش ۱۱٫۱ هر تغییری در `class` را ممنوع کرده است. برای رفعِ ریشه‌ای، پچِ `other/docs/patches/studio-class-v2.patch` (که این‌ها را با کلاسِ کوتاه هم‌خوان می‌کند) باید در استودیو اعمال شود.
- `My Mind & Me`: یک واژهٔ داستان (`like` در صفحهٔ چهارم، خط هفتم) `lexemeId` ندارد و بولد نمی‌شود؛ همین هشدار در نسخهٔ اصلی هم هست.
- `Single Soon`: یک واژهٔ داستان (`tear` در صفحهٔ دوم) `lexemeId` ندارد؛ همین هشدار در نسخهٔ اصلی هم هست.

این سه مورد بیرون از `voices` هستند و بخش ۱۱٫۱ هر تغییری بیرون از `voices` را ممنوع کرده، پس دست نخوردند. رفعِ ریشه‌ای‌شان دو کار جدا می‌خواهد: افزودن `lexemeId` به همان دو توکنِ داستان در `My Mind & Me` و `Single Soon`، و اعمالِ پچِ `other/docs/patches/studio-class-v2.patch` در استودیو تا کلاسِ کوتاهِ `A Year Without Rain` با قاعده‌های تازه سنجیده شود.
