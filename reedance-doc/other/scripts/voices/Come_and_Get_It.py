# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Come & Get It (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "come and get it — دعوتی که در خانه هم می‌شنوی",
            "focus": "usage",
            "lineIds": ["line-4", "line-9"],
            "noteFa": "come and get it یعنی «بیا و بردار»، دعوتی بی‌قید و شرط. در گفت‌وگوی واقعی هم وقتی غذا آماده است با همین جمله صدایت می‌زنند. and در این ساختار معمولاً کوتاه و چسبیده تلفظ می‌شود، شبیه come 'n' get it.",
            "examples": [
                {"text": "Dinner's ready, come and get it!", "meaningFa": "شام آماده است، بیا و بردار!"},
                {"text": "The offer is open, come and get it.", "meaningFa": "پیشنهاد باز است، بیا و بگیرش."},
            ],
            "links": {"lexemeIds": ["en:come", "en:get", "en:ready"], "idiomIds": ["come-get"], "grammarIds": ["imperative-come-get", "be-and-contractions"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "come and get it در خانه یعنی چه؟",
                    "explainFa": "این جمله دعوت است: غذا یا چیزی آماده است، بیا بردار.",
                    "options": [
                        {"id": "o-1", "text": "آماده است، بیا بردار"},
                        {"id": "o-2", "text": "خودت برو بخر"},
                        {"id": "o-3", "text": "من نمی‌خواهم بدهم"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "کدام شکل در گفتار طبیعی‌تر است؟",
                    "explainFa": "در گفتار، and بعد از come کوتاه و چسبیده گفته می‌شود: come and get it.",
                    "text": "Dinner's ready, come ___ get it.",
                    "answers": ["and"],
                    "options": ["and", "to", "for"],
                },
            ],
            "scriptFa": (
                "عنوان آهنگ و همون خطی که هی تکرار می‌شه: When you're ready, come and get it. "
                "این جمله رو اگه کلمه به کلمه ترجمه کنی، می‌شه «وقتی آماده‌ای، بیا و بگیرش» و درست هم هست، ولی خیلی چیزها رو از دست می‌دی. "
                "come and get it یه دعوتِ کامل و بی‌قید و شرطه. یعنی من اینجام، منتظرم، هر وقت خواستی بیا. "
                "دقت کن سه تا فعل داری: come، and، get. "
                "این and توی گفتار معمولاً کوتاه می‌شه و تقریباً به هم می‌چسبه: come 'n' get it. "
                "پس اگه توی آهنگ شنیدی که come و get به هم چسبیدن، بدون که and حذف نشده، فقط سریع گفته شده. "
                "این جمله فقط مال عاشق‌ها نیست. توی خونه هم دقیقاً همین رو می‌شنوی: Dinner's ready, come and get it. "
                "یعنی شام آماده‌ست، بیا و بردار. یا مامان از آشپزخونه داد می‌زنه Come and get it before it gets cold. "
                "تو هم می‌تونی برای پیشنهاد کار یا فرصت ازش استفاده کنی: The offer is open, come and get it. "
                "حالا چرا اینجا معنیِ عاشقانه داره؟ چون یه خط قبلش می‌گه it's an open invitation. "
                "یعنی این دعوت هیچ شرطی نداره و هر وقت بخوای بازه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که come and get it رو با come to get it قاطی می‌کنن. "
                "come to get it یعنی «برای گرفتنش آمدن»، که یه گزارش خنثیه. ولی come and get it دعوته. "
                "این تفاوت کوچیک، لحن کل جمله رو عوض می‌کنه. "
                "یه نکتهٔ دیگه هم هست: get اینجا به معنی گرفتن و برداشتنه، نه فهمیدن. "
                "پس come and get it یعنی بیا و بردارش، نه بیا و بفهمش. "
                "جمع‌بندی: come and get it یک دعوتِ باز است و در خانه و مکالمه هم همین‌طور به کار می‌رود."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "ain't gotta — نفیِ باید، در زبان گفتاری",
            "focus": "colloquial",
            "lineIds": ["line-11", "line-35"],
            "noteFa": "ain't gotta یعنی don't have to: لازم نیست. ain't در گفتار جای am not، isn't، aren't و hasn't می‌نشیند، ولی در نوشتهٔ رسمی نمی‌آید. در خط «ain't no way to stop it» هم همان ain't با نفیِ دوباره آمده است.",
            "examples": [
                {"text": "You ain't gotta tell me twice.", "meaningFa": "لازم نیست دوبار به من بگویی."},
                {"text": "I ain't got time for that.", "meaningFa": "برای آن وقت ندارم."},
            ],
            "links": {"lexemeIds": ["en:worry", "en:stop", "en:way"], "grammarIds": ["aint-and-obligation", "negative-concord"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "ain't gotta در نثرِ معیار چه می‌شود؟",
                    "explainFa": "ain't gotta = have not got to = don't have to؛ یعنی لازم نیست.",
                    "options": [
                        {"id": "o-1", "text": "don't have to"},
                        {"id": "o-2", "text": "must not"},
                        {"id": "o-3", "text": "are not able to"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "آیا می‌توان ain't را در نامهٔ رسمی نوشت؟",
                    "explainFa": "ain't گفتاری است؛ در نوشتهٔ رسمی از am not یا isn't استفاده می‌شود.",
                    "statement": "نوشتن ain't در نامهٔ اداری معمول و درست است.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این خط رو بشنو: You ain't gotta worry, it's an open invitation. "
                "دو تا کلمهٔ گفتاری اینجاست که اگه ندونی، جمله رو اشتباه می‌فهمی: ain't و gotta. "
                "ain't یه شکل کوتاهِ گفتاریه که به جای am not، isn't، aren't و حتی hasn't می‌آد. "
                "gotta هم شکل گفتاریِ have got to هست، یعنی باید. "
                "پس ain't gotta یعنی have not got to، و اون هم یعنی don't have to، یعنی لازم نیست. "
                "پس خط می‌شه: لازم نیست نگران باشی، این یه دعوتِ بازه. "
                "دقت کن این با must not فرق داره. ain't gotta یعنی اجباری نیست؛ must not یعنی ممنوعه. "
                "این تفاوت خیلی مهمه و خیلی‌ها اشتباهش می‌کنن. "
                "مثال تازه: You ain't gotta tell me twice یعنی لازم نیست دوبار به من بگی. "
                "یا I ain't got time for that یعنی برای اون وقت ندارم. "
                "دقت کن در مثال دوم ain't got به جای don't have اومده؛ همون معنی رو می‌ده. "
                "یه نکتهٔ مهم: ain't در انگلیسیِ محاورهٔ آمریکایی خیلی رایجه، توی آهنگ، فیلم و گفت‌وگوی دوستانه. "
                "ولی توی نوشتهٔ رسمی، ایمیل کاری یا امتحان، ازش استفاده نکن. اونجا می‌گی don't have to یا isn't. "
                "حالا یه چیز جالب: توی همین آهنگ یه ain't دیگه هم هست: ain't no way to stop it. "
                "اینجا ain't به جای is اومده و یه no هم بعدش هست. یعنی هیچ راهی برای متوقف کردنش نیست. "
                "این نفیِ دوبل در انگلیسیِ معیار «غلط» شمرده می‌شه، ولی توی گفتار و آهنگ کاملاً عادیه و تأکید رو بیشتر می‌کنه. "
                "پس اگه توی امتحان ازت خواستن نثرِ معیار بنویسی، می‌نویسی there is no way to stop it. "
                "جمع‌بندی: ain't gotta یعنی لازم نیست، ain't فقط گفتاری است، و در خط دوم نفیِ دوبل فقط تأکید می‌سازد."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "once I get it — once با زمان حال، معنیِ آینده",
            "focus": "usage",
            "lineIds": ["line-33", "line-31"],
            "noteFa": "بعد از once (به معنی «همین که») فعل در زمان حال می‌آید، حتی وقتی دربارهٔ آینده حرف می‌زنیم. once I get it یعنی همین که به دستش آوردم. with when هم همین قاعده هست، ولی once یک قدم محکم‌تر است: به‌محضِ اینکه.",
            "examples": [
                {"text": "Once you start, you can't stop.", "meaningFa": "همین که شروع کنی، نمی‌توانی متوقف شوی."},
                {"text": "I'll call you once I get home.", "meaningFa": "همین که رسیدم خانه زنگ می‌زنم."},
            ],
            "links": {"lexemeIds": ["en:once", "en:get", "en:yours"], "grammarIds": ["time-clauses", "going-to"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "بعد از once کدام زمان می‌آید؟",
                    "explainFa": "در بندِ once فعل حال می‌آید، حتی اگر معنی آینده باشد.",
                    "options": [
                        {"id": "o-1", "text": "حال ساده: once I get it"},
                        {"id": "o-2", "text": "آینده: once I will get it"},
                        {"id": "o-3", "text": "گذشته: once I got it"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین قاعده را در جملهٔ تازه به کار ببر.",
                    "explainFa": "بعد از once فعل حال می‌آید: once I finish.",
                    "text": "I'll text you once I ___ this chapter.",
                    "answers": ["finish"],
                    "options": ["finish", "will finish", "finished"],
                },
            ],
            "scriptFa": (
                "خطِ And baby, once I get it, I'm yours, no take-backs رو ببین. "
                "once اینجا یعنی همین که، به‌محضِ اینکه. "
                "و نکتهٔ گرامریش اینه: با اینکه دربارهٔ آینده حرف می‌زیم، فعلِ بعد از once حالِ ساده‌ست. "
                "پس می‌گیم once I get it، نه once I will get it. "
                "این یکی از رایج‌ترین اشتباه‌های فارسی‌زبان‌هاست، چون در فارسی می‌گیم «همین که بگیرمش» و بعدش آینده می‌سازیم. "
                "ولی در انگلیسی، بندِ once خودش آینده رو نمی‌سازه؛ آینده توی جملهٔ اصلی می‌آد. "
                "مثال: I'll call you once I get home یعنی همین که رسیدم خونه زنگ می‌زنم. "
                "می‌بینی؟ get حاله، but I'll call آینده‌ست. "
                "یا Once you start, you can't stop یعنی همین که شروع کنی، نمی‌تونی وایسی. "
                "حالا once با when چه فرقی داره؟ هر دو با حال میان و هر دو دربارهٔ آینده به کار می‌رن. "
                "ولی once یه قدم محکم‌تره: یعنی به‌محضِ اینکه، بدون فاصله. "
                "when می‌تونه کلی‌تر باشه: وقتی که. "
                "مثلاً When I get home, I'll call you یعنی وقتی رسیدم خونه زنگ می‌زنم. "
                "Once I get home, I'll call you یعنی همین که رسیدم، فوری. "
                "پس چرا خواننده once رو انتخاب کرده؟ چون می‌خواد بگه همین که این عشق رو به دست بیارم، دیگه فوری مالِ توام. "
                "no take-backs هم اضافه می‌کنه: پس گرفتن در کار نیست. "
                "اشتباه رایج دوم: بعضی‌ها once رو با one time قاطی می‌کنن. "
                "once در این ساختار «همین که» است، نه «یک بار». "
                "پس این خط رو این‌طور بخون: و عزیزم، همین که به دستش آوردم، مالِ توام، پس‌گرفتن هم نداریم. "
                "جمع‌بندی: بعد از once فعل حال می‌آید و once از when محکم‌تر و فوری‌تر است."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "too shy to show — «آن‌قدر خجالتی که نمی‌شود»",
            "focus": "mistake",
            "lineIds": ["line-18", "line-20"],
            "noteFa": "too + صفت + to + فعل یعنی «آن‌قدر … که نمی‌شود». پس I'm not too shy to show یعنی آن‌قدر خجالتی نیستم که نتوانم نشان بدهم. در خط بعد much too much هم دو بار تکرار شده تا شدت را بالا ببرد.",
            "examples": [
                {"text": "I'm too tired to cook tonight.", "meaningFa": "امشب آن‌قدر خسته‌ام که نمی‌توانم آشپزی کنم."},
                {"text": "She's not too proud to say sorry.", "meaningFa": "آن‌قدر مغرور نیست که عذرخواهی نکند."},
            ],
            "links": {"lexemeIds": ["en:too", "en:shy", "en:show", "en:hide"], "grammarIds": ["too-infinitives", "degree-and-linking"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "I'm too tired to cook یعنی چه؟",
                    "explainFa": "too + صفت + to + فعل یعنی آن‌قدر خسته که آشپزی نمی‌کنم.",
                    "options": [
                        {"id": "o-1", "text": "آن‌قدر خسته‌ام که نمی‌توانم آشپزی کنم"},
                        {"id": "o-2", "text": "خیلی خسته‌ام و آشپزی می‌کنم"},
                        {"id": "o-3", "text": "برای آشپزی خسته نیستم"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختار کامل کن.",
                    "explainFa": "too + صفت + to + فعل ساده.",
                    "text": "He was too late ___ catch the bus.",
                    "answers": ["to"],
                    "options": ["to", "for", "that"],
                },
            ],
            "scriptFa": (
                "دو خط رو با هم ببین. I'm not too shy to show I love you. "
                "و بعد: I love you much too much to hide you. "
                "هر دو یه ساختار دارن: too + صفت یا قید + to + فعل. "
                "و معنی این ساختار همیشه یه نتیجهٔ منفیه: آن‌قدر … که نمی‌شود. "
                "پس I'm too tired to cook یعنی آن‌قدر خسته‌ام که نمی‌تونم آشپزی کنم. "
                "و I'm not too shy to show یعنی آن‌قدر خجالتی نیستم که نتونم نشون بدم. "
                "دقت کن not کجا نشسته. not روی too اومده و کل ساختار رو مثبت می‌کنه. "
                "پس خواننده داره می‌گه من اون‌قدر خجالتی نیستم. "
                "خط دوم از این هم جالب‌تره: much too much to hide you. "
                "اینجا سه تا much داری. اولی too much رو شدید می‌کنه، دومی خودش much هست، سومی هم اسم. "
                "یعنی آن‌قدر زیاد که نمی‌تونم پنهانت کنم. "
                "مثال‌های تازه: She's not too proud to say sorry یعنی آن‌قدر مغرور نیست که عذرخواهی نکنه. "
                "یا He was too late to catch the bus یعنی آن‌قدر دیر رسید که به اتوبوس نرسید. "
                "اشتباه رایج فارسی‌زبان‌ها دو تاست. اول، به جای too از very استفاده می‌کنن. "
                "I'm very tired to cook غلطه، چون very نتیجه نمی‌سازه. باید بگی I'm too tired to cook. "
                "دوم، به جای to از for استفاده می‌کنن: too late for catch. درستش too late to catch است. "
                "یه نکتهٔ ظریف: اگه بعد از صفت اسم بیاد، دیگه to نمی‌آد. "
                "مثلاً It's too hot a day یعنی هوا آن‌قدر گرمه که… ولی این ساختار خیلی رسمیه و کمتر استفاده می‌شه. "
                "در گفت‌وگو همون too + صفت + to + فعل رو یاد بگیر. "
                "جمع‌بندی: too + صفت + to + فعل یعنی «آن‌قدر … که نمی‌شود»، و not این معنی را برمی‌گرداند."
            ),
        },
    ],
}
