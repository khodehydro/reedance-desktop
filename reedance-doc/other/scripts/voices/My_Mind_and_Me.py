# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای My Mind & Me (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "feel heard — احساسِ شنیده شدن، با اسم مفعول",
            "focus": "usage",
            "lineIds": ["line-14", "line-16"],
            "noteFa": "feel + اسم مفعول یعنی احساسِ نتیجهٔ یک اتفاق: feel heard یعنی حس کنی شنیده شدی، feel seen یعنی حس کنی دیده شدی. این ساختار با see، understand و respect هم می‌آید و در مکالمه دربارهٔ رابطه و کاربردِ روزمره دارد.",
            "examples": [
                {"text": "I just want to feel heard.", "meaningFa": "فقط می‌خواهم حس کنم که شنیده می‌شوم."},
                {"text": "She finally felt seen at work.", "meaningFa": "بالاخره در محل کار حس کرد دیده می‌شود."},
            ],
            "links": {"lexemeIds": ["en:feel", "en:hear", "en:burden"], "grammarIds": ["feel-heard", "burden-concern"], "sentenceIds": ["sentence-heard"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "feel heard یعنی چه؟",
                    "explainFa": "feel + اسم مفعول: حس کنی شنیده شدی، کسی به حرفت گوش داده.",
                    "options": [
                        {"id": "o-1", "text": "حس کنی شنیده شدی"},
                        {"id": "o-2", "text": "صدای کسی را بشنوی"},
                        {"id": "o-3", "text": "بلندتر حرف بزنی"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین ساختار را با see کامل کن.",
                    "explainFa": "feel + اسم مفعول: feel seen یعنی حس کنی دیده می‌شوی.",
                    "text": "She finally felt ___ at work.",
                    "answers": ["seen"],
                    "options": ["seen", "see", "seeing"],
                },
            ],
            "scriptFa": (
                "خطِ It's hard to talk and feel heard when you always feel like a burden رو ببین. "
                "قسمتِ feel heard نکتهٔ اصلیه. "
                "hear یعنی شنیدن، ولی heard اینجا یه اسم مفعوله. feel heard یعنی حس کنی شنیده شدی. "
                "این با hear فرق داره. hear یعنی صدا رو گرفتن؛ feel heard یعنی کسی حرفت رو فهمید و جدی گرفت. "
                "ساختارش هم ساده‌ست: feel + اسم مفعول. "
                "همین ساختار با خیلی از فعل‌ها کار می‌کنه: feel seen، feel understood، feel respected. "
                "مثال‌های تازه: I just want to feel heard یعنی فقط می‌خوام حس کنم شنیده می‌شم. "
                "یا She finally felt seen at work یعنی بالاخره در محل کار حس کرد دیده می‌شه. "
                "یا After the meeting, I felt respected یعنی بعد از جلسه حس کردم به من احترام گذاشته شد. "
                "ببین که در همه‌شون فاعل خودت هستی، و اسم مفعول اون اتفاقی رو نشون می‌ده که برای تو افتاده. "
                "حالا چرا این نکته مهمه؟ چون جمله می‌گه feel heard وقتی سخت می‌شه که feel like a burden هم داری. "
                "یعنی وقتی حس می‌کنی سرباری، باورت نمی‌شه کسی واقعاً بهت گوش می‌ده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که feel heard رو با hear me یکی می‌گیرن. "
                "hear me یعنی صدای منو بشنو. feel heard یعنی حسِ شنیده شدن. "
                "یکی درخواسته، یکی حالته. "
                "یه نکتهٔ ظریف: این ساختار همیشه اسم مفعول می‌خواد، نه ing. "
                "پس feel hearing غلطه. "
                "و heard اینجا صفت‌وار عمل می‌کنه. "
                "جمع‌بندی: feel + اسم مفعول یعنی حسِ نتیجهٔ یک اتفاق، و feel heard یعنی حس کنی شنیده شدی."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "sweep it under the table — زیرِ فرش نکردن، زیرِ میز کردن",
            "focus": "meaning",
            "lineIds": ["line-1", "line-2"],
            "noteFa": "sweep something under the table یعنی مشکل یا واقعیتی را پنهان کردن و از دید دیگران دور نگه داشتن. معادل فارسی «زیرِ فرش کردن» است، ولی انگلیسی میز می‌گوید، نه فرش. در این خط، خواننده می‌گوید مشکل را پنهان کرد تا کسی نفهمد.",
            "examples": [
                {"text": "Don't sweep the problem under the table.", "meaningFa": "مشکل را پنهان نکن."},
                {"text": "They swept the report under the table.", "meaningFa": "گزارش را از دید دیگران دور نگه داشتند."},
            ],
            "links": {"lexemeIds": ["en:sweep", "en:under", "en:table"], "idiomIds": ["sweep-conceal"], "grammarIds": ["sweep-table", "try-infinitives"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "sweep it under the table یعنی چه؟",
                    "explainFa": "یعنی مشکل را پنهان کردن و از دید دیگران دور نگه داشتن.",
                    "options": [
                        {"id": "o-1", "text": "مشکل را پنهان کردن"},
                        {"id": "o-2", "text": "میز را تمیز کردن"},
                        {"id": "o-3", "text": "مشکل را حل کردن"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "معادل انگلیسی «زیرِ فرش کردن» با carpet ساخته می‌شود؟",
                    "explainFa": "در انگلیسی با table گفته می‌شود: sweep it under the table.",
                    "statement": "معادل انگلیسی این اصطلاح با carpet و rug ساخته می‌شود.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "دو خط اول آهنگ رو با هم ببین. I tried to hide in the glory and sweep it under the table so you would never know. "
                "sweep یعنی جارو کردن. "
                "ولی sweep it under the table یه اصطلاحه و معنی‌اش اینه: مشکل یا واقعیتی رو پنهان کردن و از دید دیگران دور نگه داشتن. "
                "دقیقاً همون کاری که در فارسی با «زیرِ فرش کردن» می‌گیم. "
                "فقط یه تفاوت کوچیک: انگلیسی میز می‌گه، نه فرش. "
                "پس معنی خط اینه: سعی کردم پشتِ شهرت پنهان شم و مشکلم رو زیرِ میز کنم تا هیچ‌وقت نفهمی. "
                "مثال‌های تازه: Don't sweep the problem under the table یعنی مشکل رو پنهان نکن. "
                "یا They swept the report under the table یعنی گزارش رو از دید دیگران دور نگه داشتن. "
                "دقت کن این اصطلاح همیشه بارِ منفی داره. یعنی کاری که نباید می‌کردی. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که carpet رو به کار می‌برن: sweep it under the carpet. "
                "این در انگلیسیِ بریتانیایی خیلی کم شنیده می‌شه، ولی شکل استاندارد و رایجش table هست. "
                "پس table رو یاد بگیر. "
                "یه نکتهٔ ظریف: hide in the glory هم توی همین خط هست. "
                "یعنی پشتِ شکوه و شهرت پنهان شدن. "
                "این دو تصویر با هم یه معنی می‌سازن: موفقیتِ بیرونی، برای پوشاندنِ مشکلِ درونی. "
                "و این دقیقاً چیزیه که این آهنگ درباره‌شه. "
                "یه عبارت نزدیک هم هست که در فارسی خیلی به کار می‌بریم: keep up appearances، یعنی ظاهر رو حفظ کردن. "
                "ولی اون دربارهٔ ظاهرِ بیرونیه، در حالی که sweep under the table دربارهٔ خودِ مشکله. "
                "جمع‌بندی: sweep something under the table یعنی پنهان کردن، و انگلیسی میز می‌گوید، نه فرش."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "feel like a burden — بارِ دیگران بودن",
            "focus": "usage",
            "lineIds": ["line-14", "line-15"],
            "noteFa": "feel like a burden یعنی حس کنی وجودت برای دیگران بار است. burden اسم است، پس بعد از like می‌آید و حرف تعریف a لازم دارد. همین ساختار با nuisance و failure هم می‌آید و در جمله‌های عاطفی زیاد شنیده می‌شود.",
            "examples": [
                {"text": "I don't want to be a burden to you.", "meaningFa": "نمی‌خواهم برای تو بار باشم."},
                {"text": "He felt like a burden at home.", "meaningFa": "در خانه حس می‌کرد سربار است."},
            ],
            "links": {"lexemeIds": ["en:burden", "en:concern", "en:add"], "idiomIds": ["burden-metaphor", "add-worry"], "grammarIds": ["burden-concern"]},
            "checks": [
                {
                    "type": "blank",
                    "questionFa": "حرف تعریف لازم را بگذار.",
                    "explainFa": "burden اسمِ قابل‌شمارش است: a burden.",
                    "text": "I don't want to be ___ burden to you.",
                    "answers": ["a"],
                    "options": ["a", "the", "some"],
                },
                {
                    "type": "choice",
                    "questionFa": "feel like a burden چه حسی است؟",
                    "explainFa": "حسِ اینکه وجودت برای دیگران بار است.",
                    "options": [
                        {"id": "o-1", "text": "حسِ سربار بودن برای دیگران"},
                        {"id": "o-2", "text": "حسِ قدرتمند بودن"},
                        {"id": "o-3", "text": "حسِ بی‌تفاوتی"},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "خطِ It's hard to talk and feel heard when you always feel like a burden رو دوباره ببین، این بار از زاویهٔ burden. "
                "burden یعنی بارِ سنگین. "
                "و feel like a burden یعنی حس کنی وجودت برای دیگران باره، سرباری. "
                "دقت کن a قبل از burden لازمه، چون burden اسمِ قابل‌شمارشه. "
                "پس نمی‌گیم feel like burden. می‌گیم feel like a burden. "
                "مثال‌های تازه: I don't want to be a burden to you یعنی نمی‌خوام برات بار باشم. "
                "یا He felt like a burden at home یعنی در خونه حس می‌کرد سرباره. "
                "همین ساختار با اسم‌های دیگه هم می‌آد: feel like a nuisance یعنی حس کنی مزاحمی، feel like a failure یعنی حس شکست. "
                "پس الگو اینه: feel like + a + اسم. "
                "حالا خط بعدی چیه؟ Don't wanna add to concern I know they already got. "
                "add to concern یعنی به نگرانی‌شون اضافه کردن. "
                "پس کلِ این بند یه زنجیره‌ست: حس می‌کنم سربارم، پس حرف نمی‌زنم، پس نگرانی اضافه نمی‌کنم. "
                "و همین سکوت، مشکل رو بزرگ‌تر می‌کنه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که burden رو همیشه با «بار» ترجمه می‌کنن و بعد فکر می‌کنن دربارهٔ بارِ فیزیکیه. "
                "در این بافت، بارِ عاطفیه. "
                "یه نکتهٔ ظریف: در انگلیسی، telling someone they're a burden خیلی توهین‌آمیزه. "
                "ولی feel like a burden یه حسِ درونیه، نه یه توهین. "
                "پس این خط رو این‌طور بخون: وقتی همیشه حس می‌کنی سرباری، حرف زدن و شنیده شدن سخت می‌شه. "
                "جمع‌بندی: feel like a burden یعنی حسِ سربار بودن، و a قبل از burden همیشه لازم است."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "it gets hard to breathe — get + صفت برای تغییر",
            "focus": "usage",
            "lineIds": ["line-9", "line-22"],
            "noteFa": "get + صفت یعنی حالتی تغییر کردن یا به وجود آمدن: it gets hard یعنی سخت می‌شود. این get با get در get along یا get home فرق دارد. در همین آهنگ، get along هم آمده که یعنی با هم کنار آمدن.",
            "examples": [
                {"text": "It gets dark early in winter.", "meaningFa": "در زمستان زود تاریک می‌شود."},
                {"text": "I get nervous before exams.", "meaningFa": "قبل از امتحان‌ها مضطرب می‌شوم."},
            ],
            "links": {"lexemeIds": ["en:get", "en:hard", "en:breathe"], "grammarIds": ["get-hard-infinitive", "get-along"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "get در it gets hard چه نقشی دارد؟",
                    "explainFa": "get + صفت یعنی حالتی تغییر کردن یا پیدا شدن.",
                    "options": [
                        {"id": "o-1", "text": "تغییرِ حالت را نشان می‌دهد"},
                        {"id": "o-2", "text": "به معنی گرفتن است"},
                        {"id": "o-3", "text": "به معنی رسیدن است"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین ساختار را کامل کن.",
                    "explainFa": "get + صفت: زود تاریک می‌شود.",
                    "text": "It ___ dark early in winter.",
                    "answers": ["gets"],
                    "options": ["gets", "get", "getting"],
                },
            ],
            "scriptFa": (
                "خطِ And it gets hard to breathe رو ببین. "
                "get یه فعلِ پرکاره که معنی‌هاش خیلی فرق می‌کنن. "
                "اینجا get + صفت اومده: gets hard. یعنی سخت می‌شه. "
                "پس it gets hard to breathe یعنی نفس کشیدن سخت می‌شه. "
                "این get یعنی حالتی تغییر کردن یا به وجود آمدن، نه گرفتن. "
                "مثال‌های تازه: It gets dark early in winter یعنی در زمستان زود تاریک می‌شه. "
                "یا I get nervous before exams یعنی قبل از امتحان‌ها مضطرب می‌شم. "
                "یا Don't get angry یعنی عصبانی نشو. "
                "ببین که در همه‌شون get با یه صفت اومده و تغییر رو نشون می‌ده. "
                "حالا چرا این نکته مهمه؟ چون همین get توی همین آهنگ یه معنیِ کاملاً دیگه هم داره. "
                "خطِ My mind and me, we don't get along sometimes. "
                "اینجا get along یعنی با هم کنار آمدن. یه فعل عبارتیه و معنی‌اش با get hard کاملاً فرق داره. "
                "پس get شش هفت معنی داره و فقط بافت معلومش می‌کنه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که get رو همیشه «گرفتن» ترجمه می‌کنن. "
                "بعد جمله‌هایی مثل it gets hard یا get along براشون بی‌معنی می‌شه. "
                "یه نکتهٔ ظریف: get + صفت معمولاً تغییرِ تدریجی رو نشون می‌ده. "
                "پس it gets hard یعنی کم‌کم سخت می‌شه، نه یهو. "
                "و همون تدریجی بودن، حسِ آهنگ رو دقیق‌تر می‌کنه: یه فشارِ آروم که هر روز بیشتر می‌شه. "
                "یه مثال سوم برای همین ساختار: It gets easier after the first week یعنی بعد از هفتهٔ اول آسون‌تر می‌شه. "
                "ببین که get اینجا خبرِ خوب هم می‌ده؛ فقط تغییر مهمه، نه جهتِ اون. "
                "جمع‌بندی: get + صفت یعنی حالتی تغییر کردن، و get hard با get along فرق دارد."
            ),
        },
    ],
}
