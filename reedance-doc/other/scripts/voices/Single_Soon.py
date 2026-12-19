# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Single Soon (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "I'ma … — تصمیمِ خودی، نه آیندهٔ دور",
            "focus": "colloquial",
            "lineIds": ["line-15", "line-16", "line-17"],
            "noteFa": "I'ma شکل گفتاریِ I'm gonna است و بعدش فعل بدون to می‌آید. اینجا سه بار پشت سر هم می‌آید تا لحنِ «هر کاری خودم بخواهم» را بسازد؛ در گفت‌وگو هم تصمیمِ نزدیک و شخصی را با همین می‌گویند.",
            "examples": [
                {"text": "I'ma call her right now.", "meaningFa": "همین حالا بهش زنگ می‌زنم."},
                {"text": "I'ma head out, see you tomorrow.", "meaningFa": "من راه می‌افتم، فردا می‌بینمت."},
            ],
            "links": {"lexemeIds": ["en:want", "en:go", "en:see"], "grammarIds": ["future-going-to", "relative-who-what"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "I'ma در نثرِ معیار چه می‌شود؟",
                    "explainFa": "I'ma = I'm gonna = I am going to؛ بعدش فعل ساده می‌آید.",
                    "options": [
                        {"id": "o-1", "text": "I am going to"},
                        {"id": "o-2", "text": "I have to"},
                        {"id": "o-3", "text": "I used to"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین لحنِ گفتاری کامل کن.",
                    "explainFa": "I'ma + فعل ساده؛ to بعدش نمی‌آید.",
                    "text": "I'ma ___ you tonight.",
                    "answers": ["call"],
                    "options": ["call", "to call", "calling"],
                },
            ],
            "scriptFa": (
                "این سه خط رو با هم بشنو. I'ma date who I wanna. Stay out late if I wanna. I'ma do what I wanna do. "
                "اولین بار که می‌بینیش، شاید فکر کنی یه غلط تایپیِ عجیبه. ولی نه، I'ma یه شکل کاملاً رایج در زبان گفتاریه. "
                "یعنی I'm gonna، و اون هم یعنی I am going to. "
                "پس I'ma date who I wanna یعنی می‌خوام با هر کسی که خودم بخوام قرار بذارم. "
                "دقت کن بعد از I'ma فعل بدون to می‌آد. نمی‌گیم I'ma to date. "
                "چرا خواننده این شکل رو انتخاب کرده؟ چون I'ma خودمونی‌تر و سریع‌تره. "
                "انگار تصمیم رو همین حالا گرفته و داره اعلامش می‌کنه، نه اینکه دربارهٔ آیندهٔ دور حرف بزنه. "
                "سه بار پشت سر هم آوردنش هم تصادفی نیست. تکرار، حسِ آزادی و لجبازیِ شیرین رو بیشتر می‌کنه. "
                "مثال‌های تازه: I'ma call her right now یعنی همین حالا بهش زنگ می‌زنم. "
                "یا I'ma head out, see you tomorrow یعنی من راه می‌افتم، فردا می‌بینمت. "
                "حتی موقع خداحافظی هم می‌شنوی: I'ma go, bye. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که I'ma رو با I am یکی می‌گیرن و بعد فعل ing اضافه می‌کنن. "
                "مثلاً I'ma going، که غلطه. I'ma خودش already شامل going to هست. "
                "یه نکتهٔ ریز دیگه: wanna هم شکل گفتاری want to است. "
                "پس جمله دو تا کوتاه‌شده داره: I'ma و wanna. اگه بخوایم کاملش کنیم می‌شه I am going to date who I want to date. "
                "و اون who I wanna در واقع who I want to date هست؛ فعل آخر حذف شده چون از قبل معلومه. "
                "پس خط رو این‌طور بخون: با هر کسی که خودم بخوام قرار می‌ذارم، اگه بخوام تا دیروقت بیرون می‌مونم، هر کاری که بخوام می‌کنم. "
                "جمع‌بندی: I'ma شکل گفتاریِ I'm gonna است و بعدش فعل ساده می‌آد، بدون to."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "high-maintenance — لقبی که با احتیاط به کار می‌رود",
            "focus": "usage",
            "lineIds": ["line-22", "line-23"],
            "noteFa": "high-maintenance یعنی کسی که نگه‌داشتنش انرژی و توجه زیادی می‌خواهد؛ در فارسی «پرتوقع» نزدیک است. خواننده خودش را این‌طور توصیف می‌کند و بلافاصله می‌گوید ارزشِ امتحان کردن را دارد، پس لحنش نیمه‌شوخی است.",
            "examples": [
                {"text": "My car is high-maintenance, but I love it.", "meaningFa": "ماشینم پرخرج و پرتوقع است، ولی دوستش دارم."},
                {"text": "Don't call her high-maintenance to her face.", "meaningFa": "جلوی خودش به او نگو پرتوقع."},
            ],
            "links": {"lexemeIds": ["en:high", "en:worth", "en:try-noun"], "grammarIds": ["high-maintenance", "worth-try"]},
            "checks": [
                {
                    "type": "truefalse",
                    "questionFa": "در این خط، لقب توهین است یا شوخی؟",
                    "explainFa": "بلافاصله بعدش می‌گوید worth a try؛ پس لحن نیمه‌شوخی و خودمانی است.",
                    "statement": "خواننده high-maintenance را با لحنی کاملاً جدی و توهین‌آمیز دربارهٔ خودش می‌گوید.",
                    "answer": False,
                },
                {
                    "type": "match",
                    "questionFa": "هر عبارت را به معنی نزدیکش وصل کن.",
                    "explainFa": "high-maintenance پرتوقع است و worth a try یعنی ارزش امتحان کردن را دارد.",
                    "pairs": [
                        {"id": "p-1", "left": "high-maintenance", "right": "پرتوقع و پرهزینه"},
                        {"id": "p-2", "left": "worth a try", "right": "ارزش امتحان کردن دارد"},
                        {"id": "p-3", "left": "a mess", "right": "داغون و به‌هم‌ریخته"},
                    ],
                },
            ],
            "scriptFa": (
                "خط رو ببین. I know I'm a little high maintenance, but I'm worth a try. "
                "اول یه نکتهٔ ظاهری: توی فایل، Maintenance توی خط بعدی نوشته شده، ولی این یه کلمهٔ مرکبه. "
                "high-maintenance با خط تیره یه صفت واحده و معنی‌اش اینه: کسی که نگه‌داشتنش انرژی، توجه یا هزینهٔ زیادی می‌خواد. "
                "در فارسی نزدیک‌ترین معنی «پرتوقع» یا «سخت‌پسند» هست، ولی دقت کن بارِ منفی داره. "
                "پس چرا خواننده این رو دربارهٔ خودش می‌گه؟ چون بلافاصله اضافه می‌کنه but I'm worth a try. "
                "یعنی می‌دونم سخت‌پسندم، ولی ارزشش رو داره که یه بار امتحانم کنی. "
                "این ترکیب، لحن رو کاملاً عوض می‌کنه: نه لاف می‌زنه، نه خودش رو تحقیر می‌کنه؛ داره با یه لبخند واقعیت رو می‌گه. "
                "پس high-maintenance هم برای آدم به کار می‌ره، هم برای چیز. "
                "مثلاً My car is high-maintenance, but I love it یعنی ماشینم پرخرج و پرتوقعه، ولی دوستش دارم. "
                "یا This old house is high-maintenance یعنی این خونهٔ قدیمی نگه‌داریِ زیادی می‌خواد. "
                "در مقابلش low-maintenance هست: کسی یا چیزی که راحت راه می‌آد و دردسر نداره. "
                "یه هشدار مهم: این کلمه توهین‌آمیزه. اگه به کسی بگی you're high-maintenance، معمولاً خوشش نمی‌آد. "
                "پس فقط وقتی به کارش ببر که طرف مقابلت خودش این شوخی رو شروع کرده، یا داری مثل این آهنگ دربارهٔ خودت حرف می‌زنی. "
                "عبارت worth a try هم خودش یه نکته داره. worth بعدش اسم یا ing می‌گیره، نه to. "
                "می‌گیم It's worth a try یا It's worth trying، نه It's worth to try. "
                "این یکی از رایج‌ترین غلط‌های فارسی‌زبان‌هاست. "
                "پس خط رو این‌طور بخون: می‌دونم یه‌کم سخت‌پسندم، ولی ارزش یه بار امتحان کردن رو دارم. "
                "جمع‌بندی: high-maintenance یعنی پرتوقع و پرهزینه، و اینجا با but I'm worth a try لحن شوخ و با اعتمادبه‌نفس می‌گیره."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "break the news — خبر را شکستن یا رساندن؟",
            "focus": "meaning",
            "lineIds": ["line-11", "line-12", "line-13"],
            "noteFa": "break the news یعنی خبرِ مهم، معمولاً ناخوشایند، را به کسی رساندن؛ نه «شکستنِ خبر». اینجا خبر همان جدایی است و خواننده می‌داند که او داغان می‌شود، ولی خودش خوشحال است.",
            "examples": [
                {"text": "Who's going to break the news to him?", "meaningFa": "چه کسی می‌خواهد این خبر را به او بگوید؟"},
                {"text": "She broke the news gently.", "meaningFa": "خبر را آرام و با ملاحظه گفت."},
            ],
            "links": {"lexemeIds": ["en:break", "en:news", "en:mess"], "idiomIds": ["break-news", "be-mess"], "grammarIds": ["be-and-future", "present-simple"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "break the news یعنی چه؟",
                    "explainFa": "break اینجا به معنی شکستن نیست؛ یعنی خبر را به کسی رساندن.",
                    "options": [
                        {"id": "o-1", "text": "خبر را به کسی گفتن"},
                        {"id": "o-2", "text": "خبر را پاره کردن"},
                        {"id": "o-3", "text": "خبر را پنهان کردن"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "حرف اضافهٔ درست را بگذار.",
                    "explainFa": "break the news to someone؛ خبر را به کسی می‌گوییم.",
                    "text": "He broke the news ___ his parents.",
                    "answers": ["to"],
                    "options": ["to", "for", "with"],
                },
            ],
            "scriptFa": (
                "این خط رو بشنو. I know he'll be a mess when I break the news. "
                "اگه break the news رو کلمه به کلمه ترجمه کنی، می‌شه «خبر رو بشکنم» و بعد هیچی از جمله فهمیده نمی‌شه. "
                "این یه اصطلاحه و معنی‌اش اینه: خبرِ مهم، معمولاً خبر بد، رو به کسی رسوندن. "
                "پس when I break the news یعنی وقتی بهش می‌گم که تمومه. "
                "خبر اینجا همون جداییه. خواننده هنوز نگفته، ولی داره خودش رو آماده می‌کنه. "
                "و I know he'll be a mess یعنی می‌دونم داغون می‌شه. a mess یعنی به‌هم‌ریخته و آشفته؛ برای آدم هم به کار می‌ره. "
                "دقت کن آیندهٔ will اینجا اطمینان رو می‌رسونه، نه پیش‌بینیِ نامطمئن. انگار خواننده مطمئنه چه اتفاقی می‌افته. "
                "مثال‌های تازه: Who's going to break the news to him? یعنی کی می‌خواد این خبر رو بهش بگه؟ "
                "یا She broke the news gently یعنی خبر رو آروم و با ملاحظه گفت. "
                "همون‌طور که می‌بینی، حرف اضافه‌اش to هست. خبر رو به کسی می‌گیم، نه for کسی. "
                "اشتباه رایج فارسی‌زبان‌ها دو تاست. اول، فکر می‌کنن break the news یعنی خبر رو مخفی کردن یا لو دادن؛ نه، رسوندنِ خبره. "
                "دوم، in the news رو با این قاطی می‌کنن. in the news یعنی توی خبرها و رسانه‌ها بود. "
                "پس اگه بگی I saw it in the news یعنی توی اخبار دیدمش. یه چیز کاملاً متفاوت. "
                "یه نکتهٔ ظریف هم توی خودِ آهنگ هست. جمله می‌گه I know he'll be a mess, but I'll be single soon. "
                "ولی به جای but، یه سکوت کوچیک هم هست. انگار خواننده حتی حرفِ دلدارانه هم نداره. "
                "پس خط رو این‌طور بخون: می‌دونم وقتی خبر رو بهش بدم داغون می‌شه، ولی من به‌زودی مجرد می‌شم. "
                "جمع‌بندی: break the news یعنی خبر را به کسی گفتن، با to، و اینجا خبر همون جداییه."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "Should I …? — پرسشِ تصمیم با خودت",
            "focus": "usage",
            "lineIds": ["line-1", "line-2", "line-4"],
            "noteFa": "Should I …? یعنی «آیا باید…؟» و برای تصمیم‌گیری با خودت یا مشورت با دیگری است. در انگلیسی، should قبل از فاعل می‌آید و فعل بعدش ساده می‌ماند؛ همین ساختار در سه سطر اول تکرار می‌شود.",
            "examples": [
                {"text": "Should I text him or wait?", "meaningFa": "بهش پیام بدهم یا صبر کنم؟"},
                {"text": "Should I bring anything?", "meaningFa": "چیزی بیاورم؟"},
            ],
            "links": {"lexemeIds": ["en:should", "en:phone", "en:note"], "grammarIds": ["should-questions", "note-line-continuation"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام ساختار پرسشِ درست با should است؟",
                    "explainFa": "should قبل از فاعل می‌آید و فعل بعدی ساده است.",
                    "options": [
                        {"id": "o-1", "text": "Should I call her?"},
                        {"id": "o-2", "text": "Do I should call her?"},
                        {"id": "o-3", "text": "I should to call her?"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "بعد از should فعل to می‌گیرد؟",
                    "explainFa": "بعد از should فعل ساده می‌آید: should call، not should to call.",
                    "statement": "در انگلیسی معیار می‌گوییم I should to go.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "سه سطر اول آهنگ رو با هم ببین. Should I do it on the phone? Should I leave a little note in the pocket of his coat? Maybe I'll just disappear. "
                "کلِ این بند یه گفت‌وگوی درونیه. خواننده داره با خودش فکر می‌کنه که جدایی رو چطور بگه. "
                "و ساختاری که این فکر کردن رو نشون می‌ده، Should I هست. "
                "یعنی آیا باید؟ آیا درسته که؟ "
                "دقت کن ترتیبش چیه: should اول می‌آد، بعد I، بعد فعل ساده. "
                "Should I do it on the phone یعنی آیا با تلفن بگمش؟ و بعدش یه پیشنهاد دیگه: یه یادداشت کوچیک توی جیب کتش بذارم؟ "
                "این پرسش‌ها بی‌جواب می‌مونن، و همین نکته‌ست: خواننده هنوز تصمیم نگرفته. "
                "should برای تصمیم، مشورت و نصیحت به کار می‌ره. "
                "مثلاً Should I text him or wait یعنی بهش پیام بدم یا صبر کنم؟ "
                "یا وقتی مهمون داری و می‌خوای کمک کنی: Should I bring anything یعنی چیزی بیارم؟ "
                "این سؤال‌ها همیشه یه تصمیمِ نزدیک رو نشون می‌دن، نه یه قانون کلی. "
                "اشتباه رایج فارسی‌زبان‌ها دو تاست. اول، do رو اضافه می‌کنن: Do I should call her. این غلطه، چون should خودش فعل کمکی‌ست. "
                "دوم، to بعد از should می‌ذارن: I should to go. درستش I should go است. "
                "یه نکته هم دربارهٔ خط دوم: leave a little note in the pocket of his coat. "
                "leave اینجا یعنی گذاشتن و جا گذاشتن، نه ترک کردن. "
                "پس leave a note یعنی یه یادداشت بذارم. "
                "و on the phone یعنی از طریق تلفن؛ for the phone یا with the phone نه. "
                "پس این سه خط رو این‌طور بخون: با تلفن بگم؟ یه یادداشت توی جیب کتش بذارم؟ شاید اصلاً غیب بشم. "
                "جمع‌بندی: Should I …? پرسشِ تصمیم است، با should در اول جمله و فعلِ ساده بعدش."
            ),
        },
        {
            "id": "v-5",
            "titleFa": "pick out و try on — دو فعلِ جدا شدنی در خرید",
            "focus": "sound",
            "lineIds": ["line-7", "line-8"],
            "noteFa": "pick out یعنی انتخاب کردن و try on یعنی تن کردن؛ هر دو فعلِ عبارتیِ جدا شدنی‌اند: می‌توانی بگویی pick this dress out یا pick out this dress، ولی با ضمیر فقط pick it out. در آهنگ tryin' on بدون g شنیده می‌شود.",
            "examples": [
                {"text": "I picked out a dress for the party.", "meaningFa": "برای مهمانی یک لباس انتخاب کردم."},
                {"text": "Can I try these shoes on?", "meaningFa": "می‌توانم این کفش‌ها را تن کنم؟"},
            ],
            "links": {"lexemeIds": ["en:pick", "en:dress", "en:shoe"], "grammarIds": ["phrasal-particles", "present-continuous"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "با ضمیر، کدام شکل درست است؟",
                    "explainFa": "با ضمیر، ذره بعد از ضمیر می‌آید: try it on.",
                    "options": [
                        {"id": "o-1", "text": "try it on"},
                        {"id": "o-2", "text": "try on it"},
                        {"id": "o-3", "text": "on try it"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "listen",
                    "questionFa": "در آهنگ، shoe چه شکلی شنیده می‌شود؟",
                    "explainFa": "خواننده shoes را کوتاه می‌گوید و g پایان tryin' هم حذف می‌شود.",
                    "lineId": "line-8",
                    "options": [
                        {"id": "o-1", "text": "shoes با صدای /z/ در پایان"},
                        {"id": "o-2", "text": "shoe بدون صدای جمع"},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "این دو خط رو با هم بشنو. I'm pickin' out this dress. Tryin' on these shoes. "
                "هر دو فعلِ عبارتی هستن و هر دو یه ذره دارن: out و on. "
                "pick out یعنی از بین چند چیز انتخاب کردن. "
                "try on یعنی لباس رو تن کردن تا ببینی اندازه‌ست یا نه. "
                "نکتهٔ اصلی اینه که این دو فعل جدا شدنی‌ان. "
                "یعنی می‌تونی بگی pick out this dress یا pick this dress out؛ هر دو درسته. "
                "ولی با ضمیر فقط یه راه داری: pick it out. نمی‌گیم pick out it. "
                "همین برای try on هم هست: try on these shoes یا try these shoes on، ولی try them on. "
                "چند مثال تازه: I picked out a dress for the party یعنی برای مهمونی یه لباس انتخاب کردم. "
                "یا Can I try these shoes on یعنی می‌تونم این کفش‌ها رو تن کنم؟ "
                "و اگه کفش رو دوست نداشتی: I tried them on, but they were too small. "
                "حالا یه نکتهٔ شنیدنی. توی آهنگ، this dress و these shoes رو با هم می‌شنوی و این دو تا از نظر صدا خیلی نزدیکن. "
                "dress با صدای /s/ تموم می‌شه و shoes با /z/. "
                "این تفاوت کوچیکه، ولی همون چیزیه که معلوم می‌کنه داره دربارهٔ یه لباس حرف می‌زنه یا کفش‌ها. "
                "یه چیز دیگه هم هست: خواننده tryin' رو بدون g می‌گه. "
                "این حذفِ g در آهنگ و گفتار خودمونی خیلی رایجه. pickin', tryin', goin' همه همین‌طورن. "
                "پس اگه توی متن دیدی pickin'، بدون که همون picking هست و فقط تلفظش خودمونی شده. "
                "اشتباه رایج: خیلی‌ها می‌گن try on it یا pick out it. این دو تا در انگلیسی غلط‌ان، حتی اگه معنی‌اشون رو بشه حدس زد. "
                "ضمیر همیشه بین فعل و ذره می‌آد. "
                "پس این دو خط رو این‌طور بخون: دارم این لباس رو انتخاب می‌کنم و این کفش‌ها رو تن می‌کنم. یه آماده‌شدنِ شاد برای یه تصمیم. "
                "جمع‌بندی: pick out انتخاب کردن است و try on تن کردن، و با ضمیر ذره بعد از ضمیر می‌آد."
            ),
        },
    ],
}
