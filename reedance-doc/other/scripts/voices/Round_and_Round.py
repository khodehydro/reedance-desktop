# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Round & Round (Selena Gomez & The Scene)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "get me dizzy و got my heart racin' — get با دو ساختار",
            "focus": "usage",
            "lineIds": ["line-7", "line-18"],
            "noteFa": "get + صفت یعنی حالتی پیدا کردن: get dizzy، سرگیجه گرفتن. get + مفعول + ing یعنی باعث شدن که چیزی در جریان بیفتد: got my heart racin'، قلبم را به تپش انداختی. این دو ساختار در فارسی هر دو با «کردن» گفته می‌شوند و همین باعث اشتباه است.",
            "examples": [
                {"text": "I get dizzy on fast rides.", "meaningFa": "روی وسایل سریع سرگیجه می‌گیرم."},
                {"text": "That song got me dancing.", "meaningFa": "آن آهنگ کاری کرد که برقصم."},
            ],
            "links": {"lexemeIds": ["en:get", "en:dizzy", "en:heart"], "idiomIds": ["get-dizzy", "heart-race"], "grammarIds": ["got-object-ing", "get-adjective"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "got my heart racin' یعنی چه؟",
                    "explainFa": "get + مفعول + ing: باعث شد قلبم به تپش بیفتد.",
                    "options": [
                        {"id": "o-1", "text": "قلبم را به تپش انداختی"},
                        {"id": "o-2", "text": "قلبم را گرفتی"},
                        {"id": "o-3", "text": "قلبم آرام شد"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختار کامل کن.",
                    "explainFa": "get + مفعول + فعل ing: باعث شد من برقصم.",
                    "text": "That song got me ___.",
                    "answers": ["dancing"],
                    "options": ["dancing", "dance", "to dance"],
                },
            ],
            "scriptFa": (
                "دو خط از این آهنگ رو ببین. You got my heart racin'. و بعد Well, you're gonna miss me, 'cause I'm gettin' dizzy. "
                "هر دو با get ساخته شدن، ولی ساختارشون فرق داره. "
                "خط اول: got my heart racin'. اینجا get + مفعول + فعل ing اومده. "
                "معنی‌اش اینه: باعث شدی قلبم به تپش بیفته. "
                "خط دوم: I'm gettin' dizzy. اینجا get + صفت اومده و یعنی سرگیجه گرفتن. "
                "پس دو ساختار متفاوت، دو معنی متفاوت. "
                "دقت کن چرا ing در خط اول لازمه. get + مفعول + ing یعنی کاری رو در جریان انداختن. "
                "اگه بگی got my heart race، جمله غلطه. "
                "مثال‌های تازه: I get dizzy on fast rides یعنی روی وسایل سریع سرگیجه می‌گیرم. "
                "یا That song got me dancing یعنی اون آهنگ کاری کرد که برقصم. "
                "یا The joke got everyone laughing یعنی جوک همه رو به خنده انداخت. "
                "ببین که در همه‌شون یه چیزی رو راه انداخته. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که get + مفعول + ing رو با make قاطی می‌کنن. "
                "make + مفعول + فعل ساده: make me cry. "
                "get + مفعول + ing: get me crying. "
                "هر دو یه معنی دارن، ولی ساختارشون با هم فرق داره. "
                "پس نمی‌گیم get me cry. "
                "یه نکتهٔ ظریف: get + صفت بیشتر برای حالت‌های ناخواسته به کار می‌ره: get tired، get hungry، get dizzy. "
                "و get + مفعول + ing بیشتر برای واکنش‌های هیجانی: get me dancing، got me thinking. "
                "پس این دو خط رو این‌طور بخون: قلبت رو به تپش انداختی، و حالا من دارم گیج می‌شم. "
                "جمع‌بندی: get + صفت یعنی حالتی پیدا کردن، و get + مفعول + ing یعنی کاری را در جریان انداختن."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "act like you don't know me — وانمود کردن با like",
            "focus": "usage",
            "lineIds": ["line-4", "line-5"],
            "noteFa": "act like + جمله یعنی طوری رفتار کردن که انگار…؛ بعد از like ترتیبِ عادی جمله است و do/does جابه‌جا نمی‌شود. در «act like you don't know me» یعنی وانمود می‌کنی مرا نمی‌شناسی. همین ساختار با feel like و look like هم می‌آید.",
            "examples": [
                {"text": "He acts like he owns the place.", "meaningFa": "طوری رفتار می‌کند که انگار صاحب‌جاست."},
                {"text": "Don't act like nothing happened.", "meaningFa": "طوری رفتار نکن که انگار هیچ اتفاقی نیفتاده."},
            ],
            "links": {"lexemeIds": ["en:act", "en:know", "en:like"], "grammarIds": ["act-like", "perception-see"], "idiomIds": ["act-unfamiliar"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "بعد از act like چه ساختاری می‌آید؟",
                    "explainFa": "بعد از act like یک جملهٔ کامل با ترتیب عادی می‌آید.",
                    "options": [
                        {"id": "o-1", "text": "جملهٔ کامل: act like he knows"},
                        {"id": "o-2", "text": "فقط اسم: act like a stranger only"},
                        {"id": "o-3", "text": "سؤال: act like does he know"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین الگو را کامل کن.",
                    "explainFa": "بعد از act like جمله با ترتیب عادی می‌آید.",
                    "text": "He acts like he ___ the place.",
                    "answers": ["owns"],
                    "options": ["owns", "own", "does own"],
                },
            ],
            "scriptFa": (
                "خطِ You see me standing there and act like you don't know me رو ببین. "
                "act like یعنی طوری رفتار کردن که انگار. "
                "و نکتهٔ مهم اینه که بعد از like یه جملهٔ کامل می‌آد، با ترتیبِ عادی. "
                "پس act like you don't know me، نه act like don't you know me. "
                "دقت کن این like با like در «I like you» فرق داره. "
                "اینجا like حرف اضافه‌ست و معنی‌اش «مثل» یا «انگار» هست. "
                "مثال‌های تازه: He acts like he owns the place یعنی طوری رفتار می‌کنه که انگار صاحب‌جاست. "
                "یا Don't act like nothing happened یعنی طوری رفتار نکن که انگار هیچ اتفاقی نیفتاده. "
                "یا She acts like she doesn't care یعنی طور رفتار می‌کنه که انگار اهمیت نمی‌ده. "
                "همین ساختار با فعل‌های دیگه هم می‌آد: feel like، look like، sound like. "
                "مثلاً It feels like it's going to rain یعنی انگار می‌خواد بارون بیاد. "
                "پس الگو اینه: فعل + like + جمله. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که بعد از act like فقط اسم می‌ذارن: act like a stranger. "
                "این هم درسته، ولی معنی‌اش یه کم فرق داره: مثل یه غریبه رفتار کردن. "
                "ولی وقتی جمله می‌آری، دقیق‌تر می‌گی چه چیزی رو وانمود می‌کنه. "
                "و همین دقت، جملهٔ آهنگ رو تلخ‌تر می‌کنه. "
                "یه نکتهٔ ظریف: فعلِ بعد از like با فاعلِ خودش صرف می‌شه. "
                "پس با he می‌شه knows و owns، با you می‌شه know. "
                "جمع‌بندی: act like + جمله با ترتیب عادی، و like اینجا یعنی انگار، نه دوست داشتن."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "love me, love me not — حذفِ do در عبارتِ بازی",
            "focus": "colloquial",
            "lineIds": ["line-35", "line-39"],
            "noteFa": "«Love me, or love me not» بازیِ گلبرگ‌چینی است و شکلِ محاوره‌ایِ do you love me or not. در این بازی do حذف می‌شود و فقط فعل می‌ماند، مثل «he loves me, he loves me not». این حذف در گفتار فارسی‌زبان‌ها معمولاً غلط به نظر می‌رسد، ولی در این عبارت ثابت است.",
            "examples": [
                {"text": "She loves me, she loves me not.", "meaningFa": "دوستَم دارد، دوستَم ندارد."},
                {"text": "Love me or leave me.", "meaningFa": "یا دوستم داشته باش یا برو."},
            ],
            "links": {"lexemeIds": ["en:love", "en:or"], "grammarIds": ["love-formula", "address-and-meaning"], "sentenceIds": ["sentence-love"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "این عبارت از کدام بازی می‌آید؟",
                    "explainFa": "بازی گلبرگ‌چینی: هر گلبرگ یکی، دوست دارد یا ندارد.",
                    "options": [
                        {"id": "o-1", "text": "گلبرگ‌چینیِ «دوست دارد، ندارد»"},
                        {"id": "o-2", "text": "بازی حقیقت یا جرات"},
                        {"id": "o-3", "text": "بازی حدسِ کلمه"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این عبارت do you حذف شده است؟",
                    "explainFa": "بله، شکل کامل do you love me or not است و do در عبارتِ بازی حذف می‌شود.",
                    "statement": "شکل کاملِ این عبارت do you love me or not است.",
                    "answer": True,
                },
            ],
            "scriptFa": (
                "خطِ Love me, or love me not رو ببین. "
                "این جمله از یه بازیِ قدیمی می‌آد: گلبرگ‌چینی. "
                "دخترها و پسرها گلبرگ‌ها رو یکی‌یکی می‌کندن و می‌گفتن he loves me, he loves me not. "
                "یعنی دوستم داره، دوستم نداره. "
                "و آخرین گلبرگ جواب رو می‌داد. "
                "حالا توی این خط، شکلِ کاملِ جمله do you love me or not هست. "
                "ولی do you حذف شده و فقط Love me, or love me not مونده. "
                "این حذف توی عبارت‌های ثابت و بازی‌ها عادیه، حتی اگه توی جمله‌های معمولی غلط به نظر برسه. "
                "دقت کن these عبارتها رو نمی‌شه با گرامرِ عادی تحلیل کرد. "
                "مثال‌های تازه: She loves me, she loves me not یعنی دوستم داره، دوستم نداره. "
                "یا Love me or leave me یعنی یا دوستم داشته باش یا برو. "
                "یا اگه بخوای یه کم شوخ‌تر بگی: Love me, love my dog هم هست، یعنی اگه منو دوست داری، سگ منم دوست داشته باش. "
                "ببین که همهٔ این‌ها شکل‌های ثابت و محاوره‌ای هستن. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که این جمله رو با do می‌سازن و می‌گن Do you love me or not. "
                "اون جمله درسته، ولی دیگه بازی نیست؛ یه سؤالِ جدیه. "
                "و همین تفاوت، لحن رو کاملاً عوض می‌کنه. "
                "توی آهنگ، این عبارت با staring at the clock و picking flower petals off می‌آد. "
                "پس تصویرِ کامل اینه: دختری که به ساعت نگاه می‌کنه و گلبرگ می‌چینه، منتظر جواب. "
                "جمع‌بندی: love me, love me not شکلِ محاوره‌ایِ بازیِ گلبرگ‌چینی است و do در آن حذف می‌شود."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "push my feelings to the side — کنار زدن، با to the side",
            "focus": "usage",
            "lineIds": ["line-21", "line-22"],
            "noteFa": "push something to the side یعنی چیزی را کنار زدن و نادیده گرفتن. با feelings یعنی احساساتت را سرکوب می‌کنی. حرف اضافه to لازم است؛ push my feelings aside هم درست است. در خط بعد، bring 'em back همان احساسات را برمی‌گرداند.",
            "examples": [
                {"text": "He pushed his doubts to the side.", "meaningFa": "تردیدهایش را کنار زد."},
                {"text": "Don't push your feelings aside.", "meaningFa": "احساساتت را نادیده نگیر."},
            ],
            "links": {"lexemeIds": ["en:push", "en:feeling", "en:side"], "idiomIds": ["push-aside", "bring-back"], "grammarIds": ["push-bring", "pronouns"]},
            "checks": [
                {
                    "type": "blank",
                    "questionFa": "حرف اضافهٔ لازم را بگذار.",
                    "explainFa": "push to the side؛ to حذف نمی‌شود.",
                    "text": "He pushed his doubts ___ the side.",
                    "answers": ["to"],
                    "options": ["to", "in", "on"],
                },
                {
                    "type": "choice",
                    "questionFa": "push my feelings to the side یعنی چه؟",
                    "explainFa": "یعنی احساسات را کنار زدن و نادیده گرفتن.",
                    "options": [
                        {"id": "o-1", "text": "احساساتم را کنار می‌زنم"},
                        {"id": "o-2", "text": "احساساتم را بلند می‌گویم"},
                        {"id": "o-3", "text": "احساساتم را فراموش می‌کنم برای همیشه"},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "خطِ I push my feelings to the side, but then you bring 'em back رو ببین. "
                "push to the side یعنی چیزی رو کنار زدن و نادیده گرفتن. "
                "با feelings یعنی احساساتت رو سرکوب می‌کنی، بهشون توجه نمی‌کنی. "
                "دقت کن حرف اضافه to لازمه: push to the side. "
                "پس نمی‌گیم push my feelings the side. "
                "مثال‌های تازه: He pushed his doubts to the side یعنی تردیدهاش رو کنار زد. "
                "یا Don't push your feelings aside یعنی احساساتت رو نادیده نگیر. "
                "ببین که aside هم درسته و همون معنی رو می‌ده، ولی to the side بیشتر توی این نوع جمله‌ها شنیده می‌شه. "
                "حالا نیمهٔ دوم جمله: bring 'em back. "
                "'em کوتاه‌شدهٔ them هست و به feelings برمی‌گرده. "
                "پس bring 'em back یعنی اون احساسات رو برمی‌گردونی. "
                "و همین تقابل، کلِ داستان رو می‌سازه: من کنار می‌زنم، تو برمی‌گردونی. "
                "این یه چرخه‌ست و اسم آهنگ هم همینه: round and round. "
                "اشتباه رایج فارسی‌زبان‌ها دو تاست. اول، to رو جا می‌ندازن. "
                "دوم، push رو با put قاطی می‌کنن. put to the side هم درسته، ولی push حسِ فشار و زور رو اضافه می‌کنه. "
                "پس اگه داری از سرکوبِ احساس حرف می‌زنی، push بهتره. "
                "یه نکتهٔ ظریف: توی جملهٔ آهنگ، دو نیمه با but به هم وصل شدن. "
                "و همین but، تضادِ اصلی رو نشون می‌ده: من می‌بندم، تو باز می‌کنی. "
                "جمع‌بندی: push something to the side یعنی کنار زدن و نادیده گرفتن، و حرف اضافه to لازم است."
            ),
        },
    ],
}
