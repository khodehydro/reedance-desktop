# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Lose You To Love Me (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "I needed to lose you to find me — هدف با to",
            "focus": "usage",
            "lineIds": ["line-14", "line-16", "line-20"],
            "noteFa": "در این ساختار، to هدف یا نتیجه را می‌رساند: «لازم بود تو را از دست بدهم تا خودم را پیدا کنم». دو فعل پشت هم می‌آیند و to میانشان همان «تا»ی فارسی است. همین الگو با hate و love هم در ترجیع‌بند تکرار می‌شود.",
            "examples": [
                {"text": "I had to fail to learn.", "meaningFa": "باید شکست می‌خوردم تا یاد بگیرم."},
                {"text": "You need to slow down to see it.", "meaningFa": "باید آرام‌تر بروی تا آن را ببینی."},
            ],
            "links": {"lexemeIds": ["en:need", "en:lose", "en:find"], "grammarIds": ["need-purpose"], "sentenceIds": ["sentence-self"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در این ساختار، to چه نقشی دارد؟",
                    "explainFa": "to هدف و نتیجه را می‌رساند: لازم بود تو را از دست بدهم تا خودم را پیدا کنم.",
                    "options": [
                        {"id": "o-1", "text": "هدف و نتیجه را می‌رساند"},
                        {"id": "o-2", "text": "مصدرِ منفی می‌سازد"},
                        {"id": "o-3", "text": "زمان گذشته را نشان می‌دهد"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین الگو را کامل کن.",
                    "explainFa": "to هدف را می‌رساند: باید شکست می‌خوردم تا یاد بگیرم.",
                    "text": "I had to fail ___ learn.",
                    "answers": ["to"],
                    "options": ["to", "for", "that"],
                },
            ],
            "scriptFa": (
                "ترجیع‌بند آهنگ رو بشنو. I needed to lose you to find me. "
                "دو تا to توی این جمله هست و نقش هیچ‌کدوم یکی نیست. "
                "اولی بعد از needed اومده: needed to lose. این to مالِ فعل need هست. "
                "دومی بین lose و find نشسته: to find me. این to هدف و نتیجه رو می‌رسونه، یعنی «تا». "
                "پس جمله یعنی: لازم بود تو رو از دست بدم تا خودم رو پیدا کنم. "
                "همین ساختار در خط بعدی هم تکرار می‌شه: I needed to hate you to love me. "
                "باز هم دو تا to با دو نقش مختلف. "
                "و این تکرار تصادفی نیست: آهنگ داره یه معادله می‌سازه. از دست دادن، به دست آوردن. نفرت، عشق. "
                "مثال‌های تازه: I had to fail to learn یعنی باید شکست می‌خوردم تا یاد بگیرم. "
                "یا You need to slow down to see it یعنی باید آرام‌تر بری تا ببینیش. "
                "دقت کن در این ساختار، فاعلِ هر دو فعل یکیه. من از دست دادم و من پیدا کردم. "
                "اگه فاعل‌ها فرق کنن، ساختار عوض می‌شه و to دیگه «تا» نمی‌ده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که به جای to از for استفاده می‌کنن: needed to lose you for find me. "
                "این غلطه، چون for با ing می‌آد، نه با فعل ساده. "
                "پس برای هدف، to + فعلِ ساده. "
                "یه نکتهٔ ظریف: needed اینجا گذشته‌ست، ولی معنی‌اش «نیاز داشتم» در یه دورهٔ گذشته‌ست، نه اینکه الان نیاز دارم. "
                "برای همین کل جمله حسِ یه درسِ گذشته رو می‌ده. "
                "جمع‌بندی: to بین دو فعل، هدف و نتیجه را می‌رساند و همان «تا»ی فارسی است."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "rose-colored glasses — عینکی که خوبی‌ها را بزرگ می‌کند",
            "focus": "meaning",
            "lineIds": ["line-7", "line-8"],
            "noteFa": "rose-colored glasses یعنی نگاهِ خوش‌بینانهٔ غیرواقعی؛ وقتی فقط خوبی‌ها را می‌بینی و نشانه‌های بد را نادیده می‌گیری. در این خط با all distorted آمده: همان عینک هم دیگر تصویر را درست نشان نمی‌دهد.",
            "examples": [
                {"text": "I was looking at him through rose-colored glasses.", "meaningFa": "با نگاهی بیش از حد خوش‌بینانه به او نگاه می‌کردم."},
                {"text": "Take off the rose-colored glasses.", "meaningFa": "این خوش‌بینیِ غیرواقعی را کنار بگذار."},
            ],
            "links": {"lexemeIds": ["en:rose-colored", "en:glass", "en:sign"], "idiomIds": ["rose-outlook", "warning-signs"], "grammarIds": ["rose-glasses", "signs-it"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "rose-colored glasses چه نوع نگاهی است؟",
                    "explainFa": "نگاهِ خوش‌بینانهٔ غیرواقعی که نشانه‌های بد را نادیده می‌گیرد.",
                    "options": [
                        {"id": "o-1", "text": "نگاهِ خوش‌بینانهٔ غیرواقعی"},
                        {"id": "o-2", "text": "نگاهِ بدبینانه و سرد"},
                        {"id": "o-3", "text": "عینکِ طبیِ واقعی"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این خط، عینک تصویر را دقیق‌تر می‌کند؟",
                    "explainFa": "برعکس: all distorted می‌گوید تصویر حتی کج و نادرست شده است.",
                    "statement": "در خط «Rose-colored glasses all distorted»، عینک تصویر را دقیق‌تر می‌کند.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این دو خط رو با هم ببین. I saw the signs and I ignored it. Rose-colored glasses all distorted. "
                "اول signs: نشانه‌های هشدار. خواننده می‌گه دیدمشون و نادیده گرفتم. "
                "بعد rose-colored glasses. "
                "این یه اصطلاحِ معروفه: عینکی که همه‌چیز رو صورتی و قشنگ نشون می‌ده. "
                "یعنی نگاهِ خوش‌بینانهٔ غیرواقعی؛ وقتی فقط خوبی‌ها رو می‌بینی و بدی‌ها رو نمی‌بینی. "
                "پس rose-colored glasses یعنی همون عینکی که عشقِ اول به آدم می‌ده. "
                "ولی اینجا یه چیز اضافه داره: all distorted. "
                "distorted یعنی کج و نادرست. "
                "پس عینک نه‌تنها تصویر رو قشنگ‌تر کرده، بلکه کجش هم کرده. "
                "یعنی حتی اون نگاهِ خوب هم دیگه کار نمی‌کرد. "
                "مثال‌های تازه: I was looking at him through rose-colored glasses یعنی با نگاهی بیش از حد خوش‌بینانه بهش نگاه می‌کردم. "
                "یا Take off the rose-colored glasses یعنی این خوش‌بینیِ غیرواقعی رو کنار بگذار. "
                "دقت کن ساختارش با through می‌آد: look at someone through rose-colored glasses. "
                "و اگه بخوای بگی کسی این عینک رو داره، می‌گی He sees the world through rose-colored glasses. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که فکر می‌کنن این اصطلاح مثبته. "
                "نه، همیشه یه هشداره: داری واقعیت رو نمی‌بینی. "
                "حتی وقتی با لبخند گفته می‌شه، یه نقد توش هست. "
                "یه نکتهٔ ظریف: rose-colored همیشه با خط تیره نوشته می‌شه، چون صفت مرکبه. "
                "و glasses همیشه جمع می‌آد، حتی برای یه عینک. "
                "پس این خط رو این‌طور بخون: نشانه‌ها رو دیدم و نادیده گرفتم، چون عینکِ صورتی همه‌چیز رو کج نشون می‌داد. "
                "جمع‌بندی: rose-colored glasses یعنی خوش‌بینیِ غیرواقعی، و all distorted می‌گوید همان تصویر هم درست نبود."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "let it burn — let با مفعول و فعل ساده",
            "focus": "colloquial",
            "lineIds": ["line-3", "line-4", "line-45"],
            "noteFa": "let it burn یعنی بگذار بسوزد؛ let + مفعول + فعل ساده، بدون to. همین ساختار در گفتار خیلی رایج است: let it go، let me see، let them talk. در آهنگ دو بار تکرار می‌شود، یک بار با you و یک بار با I، و همین تفاوت فاعل، معنی را عوض می‌کند.",
            "examples": [
                {"text": "Let it go, it's not worth it.", "meaningFa": "رهایش کن، ارزشش را ندارد."},
                {"text": "Let them talk.", "meaningFa": "بگذار حرفشان را بزنند."},
            ],
            "links": {"lexemeIds": ["en:let", "en:burn", "en:fire"], "grammarIds": ["let-bare"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "بعد از let + مفعول چه شکلی می‌آید؟",
                    "explainFa": "let فعل بعدی را بدون to می‌گیرد: let it burn.",
                    "options": [
                        {"id": "o-1", "text": "فعل ساده: let it burn"},
                        {"id": "o-2", "text": "فعل با to: let it to burn"},
                        {"id": "o-3", "text": "فعل ing: let it burning"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در خط اول، you فاعلِ سوزاندن است؟",
                    "explainFa": "بله: you let it burn یعنی تو گذاشتی بسوزد؛ در خط دوم I گذاشتم.",
                    "statement": "در «you let it burn»، تو کسی است که اجازه داد آتش ادامه پیدا کند.",
                    "answer": True,
                },
            ],
            "scriptFa": (
                "دو خط رو با هم ببین. Set fires to my forest, and you let it burn. "
                "و بعد در بند دوم: Set fire to my purpose, and I let it burn. "
                "ساختارِ let it burn یه چیز ساده ولی مهم رو نشون می‌ده: let + مفعول + فعل ساده، بدون to. "
                "پس نمی‌گیم let it to burn. "
                "و معنی‌اش اینه: بگذار بسوزه، جلوش رو نگیر. "
                "حالا به فاعل‌ها دقت کن، چون تمام تفاوت همین‌جاست. "
                "خط اول می‌گه you let it burn: تو گذاشتی بسوزه. یعنی اون کسی بود که جلوی آتش رو نگرفت. "
                "خط دوم می‌گه I let it burn: من گذاشتم بسوزه. یعنی این بار خودم جلوش رو نگرفتم. "
                "این تغییرِ کوچیک، کلِ داستان رو عوض می‌کنه: از قربانی به شریک. "
                "و همین، خطِ I needed to lose you to love me رو معنی‌دار می‌کنه. "
                "مثال‌های تازه: Let it go, it's not worth it یعنی رهاش کن، ارزشش رو نداره. "
                "یا Let them talk یعنی بگذار حرفشون رو بزنن. "
                "یا Let me see یعنی بگذار ببینم. "
                "همه بدون to. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که to اضافه می‌کنن: let me to see. این غلطه. "
                "از نظر ساختار هم، let دقیقاً مثل make عمل می‌کنه: make me cry، let it burn. "
                "یه نکتهٔ ظریف: let در این خط به معنیِ اجازه دادنِ فعال نیست؛ بیشتر یعنی جلوش رو نگرفتن، رها کردن. "
                "و همین بی‌عملی، خودش یه کاره. "
                "یه مثال دیگه از همین دست: Let the music play یعنی بگذار موسیقی پخش بشه. "
                "اینجا هم let اجازه می‌ده، ولی هیچ‌کس موسیقی رو روشن یا خاموش نمی‌کنه؛ فقط جلوش رو نمی‌گیره. "
                "جمع‌بندی: let + مفعول + فعل ساده بدون to، و تفاوتِ you و I در همین دو خط، بارِ معنی را عوض می‌کند."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "in the thick of — وسطِ گرفتاری",
            "focus": "usage",
            "lineIds": ["line-30"],
            "noteFa": "in the thick of something یعنی درست در سخت‌ترین و شلوغ‌ترین بخشِ آن چیز. در «in the thick of healing» یعنی وسطِ دورهٔ التیام، وقتی هنوز همه‌چیز تازه و سخت است. این عبارت در فارسی با «در قلبِ» یا «در اوجِ» نزدیک است.",
            "examples": [
                {"text": "We're in the thick of exam season.", "meaningFa": "وسطِ فصلِ امتحان‌ها هستیم."},
                {"text": "She called me in the thick of it.", "meaningFa": "درست وسطِ آن ماجرا به من زنگ زد."},
            ],
            "links": {"lexemeIds": ["en:thick", "en:heal"], "idiomIds": ["middle-healing"], "grammarIds": ["thick-healing", "healing-fragment"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "in the thick of healing چه زمانی است؟",
                    "explainFa": "درست وسطِ دورهٔ التیام، وقتی همه‌چیز هنوز تازه و سخت است.",
                    "options": [
                        {"id": "o-1", "text": "وسطِ سخت‌ترین بخشِ التیام"},
                        {"id": "o-2", "text": "پایانِ کاملِ التیام"},
                        {"id": "o-3", "text": "قبل از شروعِ التیام"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین عبارت کامل کن.",
                    "explainFa": "in the thick of + اسم؛ یعنی درست وسطِ آن.",
                    "text": "We're in the thick ___ exam season.",
                    "answers": ["of"],
                    "options": ["of", "in", "at"],
                },
            ],
            "scriptFa": (
                "خطِ In the thick of healing رو ببین. "
                "thick یعنی ضخیم و غلیظ، ولی اینجا معنیِ ضخامت نمی‌ده. "
                "in the thick of something یه اصطلاحه و معنی‌اش اینه: درست وسطِ سخت‌ترین و شلوغ‌ترین بخشِ اون چیز. "
                "پس in the thick of healing یعنی وسطِ دورهٔ التیام، وقتی هنوز همه‌چیز تازه و سخته. "
                "دقت کن این با پایانِ التیام فرق داره. اینجا هنوز وسطِ ماجراست. "
                "مثال‌های تازه: We're in the thick of exam season یعنی وسطِ فصلِ امتحان‌ها هستیم. "
                "یا She called me in the thick of it یعنی درست وسطِ اون ماجرا به من زنگ زد. "
                "یا اگه توی یه پروژهٔ شلوغ هستی: I'm in the thick of it right now, call you later. "
                "ببین که در همه‌شون یه حسِ فشار و شلوغی هست. "
                "در فارسی نزدیک‌ترین معنی «در قلبِ» یا «در اوجِ» هست، ولی با یه تفاوت: در انگلیسی بارِ سختی بیشتره. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که thick رو با hard قاطی می‌کنن و می‌گن in the hard of healing. "
                "این عبارت وجود نداره. thick ثابته. "
                "یه نکتهٔ ظریف: این عبارت همیشه با of می‌آد، مگر اینکه بگی in the thick of it. "
                "پس ساختارش دو حالته: in the thick of + اسم، یا in the thick of it. "
                "توی این خط، of healing اومده و healing اسمه، نه فعل. "
                "و همین اسم بودنش، حسِ یه دورهٔ طولانی رو می‌سازه. "
                "جمع‌بندی: in the thick of یعنی درست وسطِ سخت‌ترین بخش، و اینجا وسطِ التیام است."
            ),
        },
    ],
}
