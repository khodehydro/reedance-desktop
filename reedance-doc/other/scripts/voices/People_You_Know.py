# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای People You Know (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "people you know to people you don't — اسم جمع با فعل جمع",
            "focus": "mistake",
            "lineIds": ["line-9", "line-10"],
            "noteFa": "people همیشه جمع است، پس فعلِ it goes و people can، نه peoples. در «people you don't» بعد از don't اسمی نیامده؛ از قبل «know» فهمیده می‌شود. همین حذف، جمله را کوتاه و تأثیرگذار کرده است.",
            "examples": [
                {"text": "People change, and that's fine.", "meaningFa": "آدم‌ها عوض می‌شوند و این اشکالی ندارد."},
                {"text": "Some people you meet once and never forget.", "meaningFa": "بعضی آدم‌ها را یک بار می‌بینی و هرگز فراموش نمی‌کنی."},
            ],
            "links": {"lexemeIds": ["en:person", "en:know", "en:go"], "grammarIds": ["ellipsis-relative", "countability"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام جمله با people درست است؟",
                    "explainFa": "people جمع است و فعل جمع می‌گیرد: people can go.",
                    "options": [
                        {"id": "o-1", "text": "People can go."},
                        {"id": "o-2", "text": "People can goes."},
                        {"id": "o-3", "text": "Peoples can go."},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در «people you don't» فعل know تکرار شده است؟",
                    "explainFa": "نه، know از عبارت قبل فهمیده می‌شود و تکرار نمی‌شود.",
                    "statement": "در عبارت «people you don't»، فعل know دوباره نوشته شده است.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "ترجیع‌بند آهنگ رو بشنو. From people you know to people you don't. "
                "دو نکتهٔ کوچیک ولی مهم توی همین جمله هست. "
                "اول people. people همیشه جمعه، حتی وقتی دربارهٔ یه نفر حرف می‌زنیم: one person، two people. "
                "پس فعلش هم جمع می‌آد. می‌گیم people can go، نه people can goes. "
                "و هیچ‌وقت peoples نمی‌گیم، مگر دربارهٔ اقوام و ملت‌ها. "
                "نکتهٔ دوم حذفِ فعله. people you don't، آخرش هیچ فعلی نداره. "
                "ولی شنونده خودش می‌فهمه: people you don't know. "
                "این حذف توی انگلیسی خیلی رایجه، مخصوصاً وقتی فعل قبلی همون فعله. "
                "مثال‌های تازه: People change, and that's fine یعنی آدم‌ها عوض می‌شن و این اشکالی نداره. "
                "یا Some people you meet once and never forget یعنی بعضی آدم‌ها رو یه بار می‌بینی و هیچ‌وقت فراموش نمی‌کنی. "
                "ببین که در دومی هم people با فعل جمع اومده. "
                "اشتباه رایج فارسی‌زبان‌ها دو تاست. اول، peoples رو به جای people به کار می‌برن. "
                "دوم، people رو مفرد حساب می‌کنن و می‌گن people is. هر دو غلط‌اند. "
                "یه نکتهٔ ظریف: person و people فرق دارن. person برای یه نفره و جمعش persons خیلی رسمیه. "
                "توی گفتار روزمره، people همه‌جا استفاده می‌شه. "
                "برای همین خط، همین حذف know خیلی مهمه. "
                "چون جمله رو متقارن می‌کنه: people you know، people you don't. "
                "دو نیمهٔ یه جمله، با یه تفاوتِ کوچیک. "
                "جمع‌بندی: people جمع است و فعل جمع می‌گیرد، و در people you don't فعل know فهمیده می‌شود و نوشته نمی‌شود."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "we were on fire — آتش به جای شور",
            "focus": "meaning",
            "lineIds": ["line-17", "line-18"],
            "noteFa": "on fire برای یک رابطه یعنی پرشور و سرزنده، نه در آتشِ واقعی. و در خط بعد، breathing ashes and dust تصویرِ بعد از آتش است: خاکستر و گرد و غبار. این دو خط با هم یک قوس می‌سازند، از شعله تا خاکستر.",
            "examples": [
                {"text": "The band was on fire last night.", "meaningFa": "گروه دیشب فوق‌العاده پرانرژی بود."},
                {"text": "Our team was on fire in the second half.", "meaningFa": "تیم ما در نیمهٔ دوم در اوج بود."},
            ],
            "links": {"lexemeIds": ["en:fire", "en:ash", "en:dust"], "idiomIds": ["on-fire", "ashes-dust"], "grammarIds": ["meaning-water-fire", "past-continuous"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "we were on fire دربارهٔ رابطه یعنی چه؟",
                    "explainFa": "on fire یعنی پرشور و سرزنده، نه در آتشِ واقعی.",
                    "options": [
                        {"id": "o-1", "text": "رابطه‌مان پرشور و سرزنده بود"},
                        {"id": "o-2", "text": "خانه‌مان آتش گرفته بود"},
                        {"id": "o-3", "text": "با هم دعوا داشتیم"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "تصویرِ خاکستر و گرد و غبار بعد از آتش می‌آید؟",
                    "explainFa": "بله: اول on fire، بعد breathing ashes and dust؛ قوسِ آتش تا خاکستر.",
                    "statement": "خطِ بعد از on fire، تصویرِ خاکستر و گرد و غبار را می‌آورد.",
                    "answer": True,
                },
            ],
            "scriptFa": (
                "دو خط رو با هم ببین. When it was good, we were on fire. Now I'm breathin' ashes and dust. "
                "on fire یه اصطلاحه و برای رابطه یعنی پرشور و سرزنده. "
                "پس we were on fire یعنی رابطه‌مون در اوجِ شور بود. "
                "دقت کن این هیچ ربطی به آتشِ واقعی نداره. "
                "همین اصطلاح برای اجرا و ورزش هم به کار می‌ره: The band was on fire last night یعنی گروه دیشب فوق‌العاده پرانرژی بود. "
                "یا Our team was on fire in the second half یعنی تیم ما در نیمهٔ دوم در اوج بود. "
                "حالا خط دوم رو ببین: breathin' ashes and dust. "
                "ash یعنی خاکستر و dust یعنی گرد و غبار. "
                "اینجا خواننده نفس می‌کشه، ولی چیزی که وارد ریه‌هاش می‌شه خاکستره. "
                "یعنی بعد از آتش، فقط ویرانه مونده. "
                "این دو خط با هم یه قوس می‌سازن: از شعله تا خاکستر. "
                "و همین قوس، پیامِ آهنگ رو می‌سازه: رابطه‌ای که در اوج بود، به ویرانه رسید. "
                "یه مثال سوم: The crowd was on fire یعنی جمعیت در اوجِ هیجان بود. "
                "ببین که در همهٔ این مثال‌ها هیچ آتشی در کار نیست؛ فقط انرژی و شور. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که on fire رو همیشه تحت‌اللفظی می‌گیرن و بعد جمله رو تعبیر به آتش‌سوزی می‌کنن. "
                "در انگلیسی، on fire دربارهٔ آدم و تیم و اجرا یعنی در اوج بودن. "
                "یه نکتهٔ ظریف: ashes همیشه جمعه. "
                "پس نمی‌گیم an ash. می‌گیم ashes. "
                "و dust غیرقابل‌شمارشه، پس a dust هم غلطه. "
                "پس breathin' ashes and dust یعنی نفس کشیدن توی خاکستر و غبار. "
                "جمع‌بندی: on fire یعنی پرشور و در اوج، و ashes and dust تصویرِ بعد از سوختن است."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "wish I could — آرزو دربارهٔ گذشتهٔ نزدیک",
            "focus": "usage",
            "lineIds": ["line-7", "line-8"],
            "noteFa": "wish I could + فعل یعنی «کاش می‌توانستم»، دربارهٔ چیزی که الان ممکن نیست. برای پشیمانی از گذشته از wish I had + اسم مفعول استفاده می‌شود. در این خط، خواننده کاش می‌توانست لحظه را پس بگیرد، پس could درست است، نه had.",
            "examples": [
                {"text": "I wish I could stay longer.", "meaningFa": "کاش می‌توانستم بیشتر بمانم."},
                {"text": "I wish I had said something.", "meaningFa": "کاش چیزی گفته بودم."},
            ],
            "links": {"lexemeIds": ["en:wish", "en:taste", "en:take"], "idiomIds": ["take-back", "taste-memory"], "grammarIds": ["wish-could", "wish-subject"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "برای پشیمانی از کاری که در گذشته کردیم کدام است؟",
                    "explainFa": "برای پشیمانی از گذشته از wish I had + اسم مفعول استفاده می‌شود.",
                    "options": [
                        {"id": "o-1", "text": "I wish I had said something."},
                        {"id": "o-2", "text": "I wish I could said something."},
                        {"id": "o-3", "text": "I wish I say something."},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختارِ آهنگ کامل کن.",
                    "explainFa": "wish I could + فعل ساده: کاش می‌توانستم بمانم.",
                    "text": "I wish I could ___ longer.",
                    "answers": ["stay"],
                    "options": ["stay", "stayed", "to stay"],
                },
            ],
            "scriptFa": (
                "خطِ I hate it, wish I could take it back رو ببین. "
                "wish I could یعنی کاش می‌تونستم. "
                "و نکتهٔ اصلی اینه: wish برای چیزی به کار می‌ره که الان ممکن نیست یا گذشته و دیگه نمی‌شه عوضش کرد. "
                "پس بعد از wish، فعل یه قدم عقب می‌ره. "
                "wish I could یعنی کاش الان می‌تونستم. "
                "ولی برای پشیمانی از کاری که کردی، از wish I had + اسم مفعول استفاده می‌کنی. "
                "مثال‌های تازه: I wish I could stay longer یعنی کاش می‌تونستم بیشتر بمونم. "
                "و I wish I had said something یعنی کاش چیزی گفته بودم. "
                "ببین تفاوت رو: اولی دربارهٔ ناتوانیِ الان، دومی دربارهٔ پشیمانیِ گذشته. "
                "حالا چرا توی این خط could درسته، نه had؟ "
                "چون خواننده می‌خواد کاری رو پس بگیره، و پس گرفتن یه تواناییه، نه یه عملِ انجام‌شده. "
                "پس می‌گه wish I could take it back. "
                "اگه می‌گفت wish I had taken it back، معنی‌اش می‌شد «کاش پسش گرفته بودم»، که یه پشیمانی دیگه‌ست. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که بعد از wish فعل رو حال می‌آرن: I wish I can. "
                "این غلطه، چون wish همیشه یه فاصله از واقعیت لازم داره. "
                "پس could، would، had. "
                "یه نکتهٔ ظریف: wish I was و wish I were هر دو شنیده می‌شن. "
                "were رسمی‌تر و درست‌تره، ولی در گفتار was هم عادیه. "
                "این خط رو این‌طور بخون: ازش بدم می‌آد، کاش می‌تونستم پسش بگیرم. "
                "جمع‌بندی: wish I could برای ناتوانیِ الان است و wish I had برای پشیمانیِ گذشته."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "what hurts the most — ساختارِ تأکیدی با what",
            "focus": "usage",
            "lineIds": ["line-11", "line-12"],
            "noteFa": "what hurts the most is … یعنی «آنچه بیشتر از همه درد می‌دهد این است که…». what اینجا یعنی «آن چیز که» و جمله را به دو نیمه می‌شکند. the most بالاترین درجهٔ comparing است. همین ساختار برای تأکید روی یک نکته در مکالمه خیلی به کار می‌آید.",
            "examples": [
                {"text": "What hurts the most is the silence.", "meaningFa": "آنچه بیشتر از همه درد می‌دهد سکوت است."},
                {"text": "What I love most is the ending.", "meaningFa": "چیزی که بیشتر از همه دوست دارم پایانش است."},
            ],
            "links": {"lexemeIds": ["en:hurt", "en:much", "en:know"], "grammarIds": ["what-cleft", "comparatives"], "sentenceIds": ["never-limit"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "what در «what hurts the most» یعنی چه؟",
                    "explainFa": "what یعنی آن چیز که؛ جمله را تأکید می‌کند.",
                    "options": [
                        {"id": "o-1", "text": "آن چیز که"},
                        {"id": "o-2", "text": "چه چیزی؟ (پرسشی)"},
                        {"id": "o-3", "text": "همه‌چیز"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختار کامل کن.",
                    "explainFa": "what + فعل + is + نکتهٔ اصلی.",
                    "text": "What hurts the most ___ the silence.",
                    "answers": ["is"],
                    "options": ["is", "are", "be"],
                },
            ],
            "scriptFa": (
                "خطِ And what hurts the most is people can go رو ببین. "
                "این جمله یه ساختارِ تأکیدی داره که خیلی به کار می‌آد. "
                "what اینجا یعنی «آن چیز که»، نه «چه چیزی». "
                "پس جمله دو نیمه داره: نیمهٔ اول می‌گه آن چیز که بیشتر از همه درد می‌ده، و نیمهٔ دوم می‌گه اون چیز چیه. "
                "و اون چیز اینه: people can go. "
                "پس معنی کل خط: آنچه بیشتر از همه درد می‌ده این است که آدم‌ها می‌تونن برن. "
                "دقت کن is بعد از the most می‌آد و جمله رو به هم وصل می‌کنه. "
                "مثال‌های تازه: What hurts the most is the silence یعنی آنچه بیشتر از همه درد می‌ده سکوته. "
                "یا What I love most is the ending یعنی چیزی که بیشتر از همه دوست دارم پایانشه. "
                "یا What matters most is your health یعنی چیزی که بیشتر از همه مهمه سلامتیته. "
                "ببین که در همه‌شون یه نکته رو از بقیه جدا می‌کنی و روش تأکید می‌کنی. "
                "این ساختار توی مکالمه خیلی مفیده، چون می‌تونی نظرت رو دقیق و محکم بگی. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که what رو پرسشی می‌گیرن و جمله رو با علامت سؤال می‌خونن. "
                "ولی این یه جملهٔ خبریه. "
                "یه نکتهٔ ظریف: the most بالاترین درجهٔ مقایسه است. "
                "پس اینجا از بین همهٔ دردها، یکی رو انتخاب می‌کنه. "
                "و همین انتخاب، حسِ صراحت و صداقت رو می‌سازه. "
                "یه مثال سوم هم برای مکالمه: What I need most is a break یعنی چیزی که بیشتر از همه لازم دارم یه استراحته. "
                "پس این ساختار فقط مالِ آهنگ نیست؛ توی گفت‌وگوی روزمره هم دقیق و روشنه. "
                "جمع‌بندی: what در این ساختار یعنی «آن چیز که» و the most بالاترین درجهٔ مقایسه را می‌آورد."
            ),
        },
    ],
}
