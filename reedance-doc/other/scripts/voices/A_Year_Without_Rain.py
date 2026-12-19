# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای A Year Without Rain (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "Can't help it — «کمک» اینجا معنی نمی‌دهد",
            "focus": "mistake",
            "lineIds": ["line-10", "line-27"],
            "noteFa": "can't help it یعنی «دستِ خودم نیست»، نه «نمی‌توانم کمک کنم». help بعد از can't معنای کنترل دارد و بعدش یا it می‌آید یا فعل ing. با but هم می‌شود: I can't help but smile.",
            "examples": [
                {"text": "I can't help laughing when he dances.", "meaningFa": "وقتی می‌رقصد نمی‌توانم جلوی خنده‌ام را بگیرم."},
                {"text": "I can't help but worry.", "meaningFa": "نمی‌توانم نگران نشوم."},
            ],
            "links": {"lexemeIds": ["en:can", "en:help"], "idiomIds": ["cant-help-it"], "grammarIds": ["can-and-negation"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "Can't help it چه معنایی دارد؟",
                    "explainFa": "help اینجا کنترل است؛ یعنی نمی‌توانم جلوی خودم را بگیرم.",
                    "options": [
                        {"id": "o-1", "text": "دستِ خودم نیست"},
                        {"id": "o-2", "text": "نمی‌توانم کمک کنم"},
                        {"id": "o-3", "text": "کمک لازم ندارم"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختار کامل کن.",
                    "explainFa": "can't help + فعل ing: نمی‌توانم جلوی خنده‌ام را بگیرم.",
                    "text": "I can't help ___ at that video.",
                    "answers": ["laughing"],
                    "options": ["laughing", "to laugh", "laugh"],
                },
            ],
            "scriptFa": (
                "این خط رو با هم بشنویم. Can't help it, I'm in love. "
                "اگه help رو به معنیِ «کمک کردن» بگیری، جمله می‌شه «نمی‌تونم کمکش کنم» و بعد کل آهنگ بی‌معنی می‌شه. "
                "ولی help یه معنی دیگه هم داره: کنترل کردن، جلوی چیزی رو گرفتن. "
                "پس can't help it یعنی نمی‌تونم جلوی خودم رو بگیرم، دستِ خودم نیست. "
                "و همین معنی، دقیقاً چیزیه که خواننده می‌خواد: نمی‌تونم جلوی این عشق رو بگیرم. "
                "دقت کن بعد از can't help دو ساختار داری. "
                "اول با it: I can't help it یعنی تقصیر من نیست، دست خودم نیست. "
                "دوم با فعل ing: I can't help laughing یعنی نمی‌تونم جلوی خنده‌ام رو بگیرم. "
                "و یه ساختار سوم هم هست که خیلی رایجه: can't help but + فعل ساده. "
                "پس I can't help but worry یعنی نمی‌تونم نگران نشم. "
                "مثال‌های تازه: وقتی دوستت می‌رقصه و نمی‌تونی جلوی خنده‌ات رو بگیری، می‌گی I can't help laughing when he dances. "
                "یا وقتی کسی می‌پرسه چرا نگرانی و می‌گی I can't help it, I just worry. "
                "اشتباه رایج فارسی‌زبان‌ها دو تاست. اول، to بعد از help می‌ذارن: I can't help to laugh. این غلطه. "
                "دوم، بعد از can't help but باز ing می‌ذارن: can't help but laughing. درستش but + فعل ساده‌ست. "
                "یه نکتهٔ ریز هم دربارهٔ help در معنیِ واقعیِ کمک: اونجا هم می‌تونی بگی Can you help me یا Help me with this. "
                "فرقش با این خط بافت جمله‌ست. وقتی بعد از help مفعول و ing داری، بحثِ کنترل و ناتوانیه، نه کمک. "
                "پس این خط رو این‌طور بخون: دستِ خودم نیست، عاشق شدم. "
                "جمع‌بندی: can't help it یعنی دستِ خودم نیست، و بعد از can't help یا it می‌آید یا فعل ing."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "no matter what — بدونِ that و بدونِ جابه‌جایی",
            "focus": "usage",
            "lineIds": ["line-5"],
            "noteFa": "no matter what یعنی «هر کاری هم که…». بعد از no matter یک کلمهٔ پرسشی می‌آید و بعدش ترتیبِ عادی جمله است، بدونِ do/does. همین الگو با who، where و how هم کار می‌کند.",
            "examples": [
                {"text": "No matter where I go, I call my mom.", "meaningFa": "هر جا بروم، به مادرم زنگ می‌زنم."},
                {"text": "No matter how tired I am, I read a page.", "meaningFa": "هر قدر هم خسته باشم، یک صفحه می‌خوانم."},
            ],
            "links": {"lexemeIds": ["en:matter", "en:what", "en:do-verb"], "idiomIds": ["no-matter"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام جمله با این الگو درست است؟",
                    "explainFa": "بعد از no matter what ترتیب عادی جمله است؛ do اضافه نمی‌شود.",
                    "options": [
                        {"id": "o-1", "text": "No matter what I do, she smiles."},
                        {"id": "o-2", "text": "No matter what do I do, she smiles."},
                        {"id": "o-3", "text": "No matter that I do, she smiles."},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "می‌شود گفت no matter about the weather؟",
                    "explainFa": "بعد از no matter باید کلمهٔ پرسشی بیاید: no matter what the weather is like.",
                    "statement": "عبارت درست این است: no matter about the weather.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "خطِ Every minute, no matter what I do رو ببین. "
                "no matter what I do یعنی هر کاری هم که بکنم، در هر دقیقه. "
                "این عبارت در فارسی خیلی طبیعی ترجمه می‌شه، ولی ساختارش یه دام داره. "
                "بعد از no matter باید یه کلمهٔ پرسشی بیاد: what، who، where، when، how. "
                "و بعد از اون کلمه، ترتیبِ جمله عادیه. یعنی فاعل، بعد فعل. "
                "پس می‌گیم no matter what I do، نه no matter what do I do. "
                "این دومیه یه اشتباه رایجه، چون فارسی‌زبان‌ها فکر می‌کنن چون معنیِ پرسش داره، باید سؤال‌وار بچیننش. ولی نه، این یه بندِ خبریه. "
                "مثال‌های تازه: No matter where I go, I call my mom یعنی هر جا برم، به مادرم زنگ می‌زنم. "
                "یا No matter how tired I am, I read a page یعنی هر قدر هم خسته باشم، یه صفحه می‌خونم. "
                "دقت کن how اینجا با صفت می‌آد: how tired. نه how I am tired. "
                "یه نکتهٔ مهم دیگه: no matter what با whatever فرق داره، ولی هر دو خیلی نزدیکن. "
                "whatever I do یعنی هر کاری که بکنم، و no matter what I do هم همون معنی رو می‌ده، فقط یه کم تأکیدی‌تر و رسمی‌تره. "
                "در گفت‌وگوی روزمره whatever بیشتر می‌شنوی، در نوشته no matter what. "
                "اشتباه دیگه اینه که بعد از no matter حرف اضافه بذارن: no matter about the weather. این غلطه. "
                "درستش اینه: no matter what the weather is like. "
                "یا اگه می‌خوای دربارهٔ آب‌وهوا حرف بزنی: No matter what the weather is like, we're going. "
                "پس این خط رو این‌طور بخون: هر دقیقه، هر کاری هم که بکنم، دنیای من جای خالیه. "
                "جمع‌بندی: no matter + کلمهٔ پرسشی + جملهٔ عادی، بدون do و بدون حرف اضافه."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "like + اسم یا like + جمله — دو تشبیه، دو ساختار",
            "focus": "usage",
            "lineIds": ["line-11", "line-22"],
            "noteFa": "در «a day without you is like a year without rain» بعد از like فقط یک اسم می‌آید؛ در «It's like the ground is crumblin'» بعد از like یک جملهٔ کامل. هر دو درست‌اند، ولی ساختارشان فرق دارد و همین برای فارسی‌زبان‌ها گمراه‌کننده است.",
            "examples": [
                {"text": "Her voice is like honey.", "meaningFa": "صدایش مثل عسل است."},
                {"text": "It's like the whole city is asleep.", "meaningFa": "انگار تمام شهر خواب است."},
            ],
            "links": {"lexemeIds": ["en:like", "en:year", "en:rain"], "grammarIds": ["simile-like"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام جمله بعد از like یک جملهٔ کامل دارد؟",
                    "explainFa": "در گزینهٔ دوم بعد از like فاعل و فعل آمده: the sky is falling.",
                    "options": [
                        {"id": "o-1", "text": "It's like the sky is falling."},
                        {"id": "o-2", "text": "Her voice is like honey."},
                        {"id": "o-3", "text": "He runs like the wind."},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با یک اسم بعد از like کامل کن.",
                    "explainFa": "اینجا بعد از like فقط یک اسم می‌آید، نه جمله.",
                    "text": "This tea tastes like ___.",
                    "answers": ["honey"],
                    "options": ["honey", "it is honey", "honey is sweet"],
                },
            ],
            "scriptFa": (
                "دو تا like توی این آهنگ هست و خیلی‌ها هر دو رو یکی می‌بینن. "
                "اولی: A day without you is like a year without rain. "
                "دومی: It's like the ground is crumblin' underneath my feet. "
                "توی اولی، بعد از like فقط یه اسم اومده: a year without rain. یه چیز با یه چیز مقایسه شده. "
                "مثل این جمله: Her voice is like honey یعنی صداش مثل عسله. "
                "توی دومی، بعد از like یه جملهٔ کامل اومده: the ground is crumblin'. فاعل داره، فعل داره. "
                "اینجا like دیگه مقایسهٔ دو اسم نیست؛ داره یه حس رو توصیف می‌کنه، انگار که. "
                "مثل این جمله: It's like the whole city is asleep یعنی انگار تمام شهر خوابه. "
                "پس قاعده ساده‌ست: مثل like + اسم، یا like + جمله. "
                "و اگه دقت کنی، توی دومی می‌شه It's like as if the ground is crumblin' هم گفت، که خودمونی‌تره. "
                "مثال دیگه برای ساختار اول: He runs like the wind یعنی مثل باد می‌دوه. "
                "و برای ساختار دوم: It feels like everyone is watching me یعنی حس می‌کنم همه دارن نگاهم می‌کنن. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که ساختار اول رو با as می‌سازن: a day without you is as a year without rain. این غلطه. "
                "as وقتی به کار می‌ره که بخوای دو چیز رو با صفت مقایسه کنی: as long as a year. "
                "پس اگه فقط مقایسهٔ دو اسمه، like. اگه صفت وسط داره، as … as. "
                "توی این خط، خواننده سالِ بی‌بارون رو انتخاب کرده چون خشکی و بی‌آبی، تصویرِ اصلیِ همهٔ آهنگه. "
                "یه روز بی تو، به اندازهٔ یه سالِ بی‌بارون طولانی و تهیه. "
                "جمع‌بندی: بعد از like یا اسم می‌آید یا جمله؛ و برای مقایسهٔ دو اسم هیچ‌وقت as به کار نمی‌رود."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "gonna و حذف g — چیزی که در آهنگ می‌شنوی",
            "focus": "colloquial",
            "lineIds": ["line-24", "line-7"],
            "noteFa": "gonna شکل گفتاری going to است و در «There's gonna be a monsoon» بعد از there's می‌آید. حذف g در wanderin' و callin' هم همان ing است. این دو کوتاه‌شدن، تفاوتِ بین متنِ آهنگ و نثرِ معیار را می‌سازند.",
            "examples": [
                {"text": "There's gonna be traffic tonight.", "meaningFa": "امشب ترافیک می‌شود."},
                {"text": "I was walkin' and talkin' on the phone.", "meaningFa": "داشتم راه می‌رفتم و با تلفن حرف می‌زدم."},
            ],
            "links": {"lexemeIds": ["en:there", "en:wander", "en:come"], "grammarIds": ["gonna-existential", "informal-forms"]},
            "checks": [
                {
                    "type": "listen",
                    "questionFa": "در این سطر، بعد از there's چه شکلی می‌شنوی؟",
                    "explainFa": "gonna شکل گفتاری going to است و بعدش فعل ساده می‌آید.",
                    "lineId": "line-24",
                    "options": [
                        {"id": "o-1", "text": "gonna be"},
                        {"id": "o-2", "text": "going to been"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین جمله را به نثرِ معیار برگردان.",
                    "explainFa": "gonna = going to؛ بعد از آن فعل ساده می‌آید.",
                    "text": "There's ___ be a storm.",
                    "answers": ["going to"],
                    "options": ["going to", "gonna to", "go to"],
                },
            ],
            "scriptFa": (
                "دو چیز توی این آهنگ هست که اگه ندونی، فکر می‌کنی متن غلط املایی داره. "
                "اول gonna توی There's gonna be a monsoon. "
                "gonna همون going to هست، فقط سریع‌تر و خودمونی‌تر گفته شده. "
                "پس اون خط یعنی there is going to be a monsoon، یعنی قراره یه بادِ موسمی بیاد. "
                "دقت کن gonna خودش already شامل to هست. هیچ‌وقت نمی‌گیم gonna to. "
                "و بعد از gonna فعل ساده می‌آد: gonna be، gonna rain، gonna call. نه gonna to be. "
                "مثال تازه: There's gonna be traffic tonight یعنی امشب ترافیک می‌شه. "
                "یا We're gonna be late یعنی دیر می‌رسیم. "
                "نکتهٔ دوم حذف g از آخر ing هست. جملهٔ اول آهنگ رو نگاه کن: Like I've been wanderin' the desert. "
                "اون wanderin' همون wandering هست، فقط g آخرش حذف شده. "
                "همین برای callin' و fallin' و burnin' هم اتفاق افتاده. "
                "این حذف g توی آهنگ و گفتار خیلی خودمونی خیلی رایجه و هیچ ایرادی نداره؛ فقط توی نوشتهٔ رسمی نمی‌نویسنش. "
                "پس اگه توی متن دیدی wanderin'، بدون که همون ing هست و معنیش عوض نشده. "
                "یه مثال شنیدنی: I was walkin' and talkin' on the phone یعنی داشتم راه می‌رفتم و با تلفن حرف می‌زدم. "
                "اشتباه رایج اینه که gonna رو با wanna قاطی می‌کنن. gonna یعنی going to، برای آینده و قصد. "
                "wanna یعنی want to، برای خواستن. "
                "پس I'm gonna go یعنی می‌خوام برم، به معنیِ قصد دارم برم؛ ولی I wanna go یعنی دلم می‌خواد برم. "
                "این تفاوت کوچیک، توی مکالمه خیلی مهمه. "
                "جمع‌بندی: gonna همان going to است و بدون to؛ و حذف g در ing فقط تلفظ را خودمونی می‌کند."
            ),
        },
    ],
}
