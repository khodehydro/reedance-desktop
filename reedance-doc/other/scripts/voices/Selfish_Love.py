# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Selfish Love (DJ Snake & Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "got me thinking — get + مفعول + ing در گفتار",
            "focus": "usage",
            "lineIds": ["line-6", "line-8", "line-25"],
            "noteFa": "got me thinking یعنی «کاری کرد که فکر کنم»، با ساختار get + مفعول + فعل ing. اینجا got شکل گفتاری get است و با have got به معنی داشتن فرق دارد. همین الگو با make هم می‌آید، ولی آنجا فعل بدون ing است: make me think.",
            "examples": [
                {"text": "You got me thinking about it.", "meaningFa": "کاری کردی که درباره‌اش فکر کنم."},
                {"text": "The film got everyone talking.", "meaningFa": "فیلم همه را به حرف انداخت."},
            ],
            "links": {"lexemeIds": ["en:get", "en:think", "en:trust"], "grammarIds": ["causative", "got"], "idiomIds": ["wonder"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "got me thinking یعنی چه؟",
                    "explainFa": "get + مفعول + ing: کاری کرد که فکر کنم.",
                    "options": [
                        {"id": "o-1", "text": "کاری کرد که فکر کنم"},
                        {"id": "o-2", "text": "فکرهایم را گرفت"},
                        {"id": "o-3", "text": "چیزی به من داد"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختار کامل کن.",
                    "explainFa": "get + مفعول + ing؛ نه to، نه فعل ساده.",
                    "text": "The film got everyone ___.",
                    "answers": ["talking"],
                    "options": ["talking", "talk", "to talk"],
                },
            ],
            "scriptFa": (
                "خطِ Just a little crush, got me over here thinking رو ببین. "
                "got me thinking یه ساختار خیلی رایجه: get + مفعول + فعل ing. "
                "معنی‌اش اینه: کاری کرد که فکر کنم. "
                "اینجا got شکل گفتاریِ get توی گذشته‌ست. "
                "دقت کن این got با have got به معنی داشتن فرق داره. "
                "have got یعنی دارم: I've got a car. "
                "ولی get someone doing یعنی کسی رو به کاری انداختن. "
                "مثال‌های تازه: You got me thinking about it یعنی کاری کردی که درباره‌اش فکر کنم. "
                "یا The film got everyone talking یعنی فیلم همه رو به حرف انداخت. "
                "یا The joke got me laughing یعنی جوک منو به خنده انداخت. "
                "ببین که در همه‌شون یه فعل ing هست. "
                "حالا فرقش با make چیه؟ make + مفعول + فعل ساده: make me think. "
                "پس نمی‌گیم make me thinking. "
                "هر دو یه معنی دارن، ولی ساختارشون با هم فرق داره. "
                "و get بیشتر حسِ غیرمستقیم و طبیعی داره، make بیشتر حسِ اجبار و مستقیم. "
                "اینجا چون حسادت خودش می‌آد و فکر رو می‌سازه، get طبیعی‌تره. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که بعد از got me فعل ساده می‌ذارن: got me think. "
                "این غلطه. get + مفعول همیشه ing می‌خواد. "
                "یه نکتهٔ ظریف: توی همین آهنگ، یه بار هم gettin' you thinking اومده. "
                "یعنی ساختار یه بار با فاعل you و یه بار با فاعل I. هر دو با ing. "
                "و همین تکرار، بازیِ حسادتِ دوطرفه رو نشون می‌ده. "
                "جمع‌بندی: get + مفعول + ing یعنی کسی را به کاری انداختن، و make با فعل ساده همین کار را می‌کند."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "you be gettin' me thinking — be برای عادت",
            "focus": "colloquial",
            "lineIds": ["line-8", "line-25"],
            "noteFa": "در انگلیسیِ گفتاری، be بدون صرف می‌تواند عادت را نشان دهد: you be gettin' me thinking یعنی مرتب کاری می‌کنی که فکر کنم. این be در نوشتهٔ معیار نمی‌آید و آنجا باید از always یا keep doing استفاده کرد. شناختنش برای فهم آهنگ و فیلم لازم است.",
            "examples": [
                {"text": "She be working late every night.", "meaningFa": "او هر شب تا دیروقت کار می‌کند."},
                {"text": "They be playing music all day.", "meaningFa": "آن‌ها تمام روز موسیقی پخش می‌کنند."},
            ],
            "links": {"lexemeIds": ["en:be", "en:get", "en:think"], "grammarIds": ["habitual-be", "habitual-be-prose"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در نثر معیار، این «be» عادت را چطور می‌گوییم؟",
                    "explainFa": "با always یا keep + ing؛ be بدون صرف در نوشتهٔ معیار نمی‌آید.",
                    "options": [
                        {"id": "o-1", "text": "you always get me thinking"},
                        {"id": "o-2", "text": "you are get me thinking"},
                        {"id": "o-3", "text": "you be to get me thinking"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "این be در نامهٔ رسمی درست است؟",
                    "explainFa": "نه، be عادت گفتاری است؛ در نوشتهٔ رسمی always یا keep doing می‌آید.",
                    "statement": "نوشتن «you be gettin' me thinking» در نامهٔ کاری درست است.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "خطِ I know we got trust, but you be gettin' me thinking رو ببین. "
                "یه be عجیب اینجا هست که بدون صرف اومده: you be gettin'. "
                "این توی انگلیسیِ معیار غلطه، ولی توی گفتار یه معنی دقیق داره: عادت. "
                "یعنی این کار مرتب و همیشه اتفاق می‌افته، نه فقط الان. "
                "پس you be gettin' me thinking یعنی مرتب کاری می‌کنی که فکر کنم. "
                "دقت کن این با you are getting فرق داره. "
                "you are getting یعنی همین حالا داری؛ you be getting یعنی همیشه و به‌طور عادت. "
                "مثال‌های تازه: She be working late every night یعنی اون هر شب تا دیروقت کار می‌کنه. "
                "یا They be playing music all day یعنی اونا تمام روز موسیقی پخش می‌کنن. "
                "این be بیشتر در انگلیسیِ محاورهٔ آمریکایی، مخصوصاً در موسیقی و فیلم، شنیده می‌شه. "
                "در نوشتهٔ معیار، همین معنی رو با always یا keep doing می‌گیم. "
                "پس you be gettin' me thinking می‌شه you always get me thinking یا you keep getting me thinking. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که فکر می‌کنن این be یه غلط ساده‌ست و ازش رد می‌شن. "
                "ولی در واقع یه معنیِ خاص داره که اگه ندونی، جمله رو اشتباه می‌فهمی. "
                "توی این آهنگ، همین be گفتاری، حسِ خودمونی و بازیگوشی رو می‌سازه. "
                "و با خطِ اول هم جور درمی‌آد: I know we got trust. "
                "یعنی با اینکه به هم اعتماد داریم، ولی این عادتِ حسادت‌آور ادامه داره. "
                "جمع‌بندی: be بدون صرف در گفتار عادت را می‌رساند و در نوشتهٔ معیار جایش را always یا keep doing می‌گیرد."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "Does somebody else care? — پرسش با does و فعل ساده",
            "focus": "mistake",
            "lineIds": ["line-7", "line-9"],
            "noteFa": "در پرسش با does، فعل به شکل ساده برمی‌گردد: does somebody else care، نه does somebody else cares. این قاعده در پرسش‌های منفی هم هست: doesn't care. فارسی‌زبان‌ها اغلب s سوم‌شخص را نگه می‌دارند و همین جمله را غلط می‌کنند.",
            "examples": [
                {"text": "Does she know about it?", "meaningFa": "او از آن خبر دارد؟"},
                {"text": "Does your brother live here?", "meaningFa": "برادرت اینجا زندگی می‌کند؟"},
            ],
            "links": {"lexemeIds": ["en:do-aux", "en:care", "en:else"], "grammarIds": ["questions", "auxiliaries"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام پرسش درست است؟",
                    "explainFa": "بعد از does فعل ساده می‌آید، بدون s.",
                    "options": [
                        {"id": "o-1", "text": "Does she know about it?"},
                        {"id": "o-2", "text": "Does she knows about it?"},
                        {"id": "o-3", "text": "Do she know about it?"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین پرسش را کامل کن.",
                    "explainFa": "بعد از does فعل ساده است.",
                    "text": "Does your brother ___ here?",
                    "answers": ["live"],
                    "options": ["live", "lives", "living"],
                },
            ],
            "scriptFa": (
                "خطِ Does somebody else care, somebody else care? رو ببین. "
                "این یه پرسش با does هست و یه نکتهٔ خیلی مهم داره: فعل بعدش ساده می‌آد. "
                "پس care، نه cares. "
                "چرا؟ چون does خودش s سوم‌شخص رو گرفته. دو تا s توی یه جمله نمی‌آد. "
                "مثال‌های تازه: Does she know about it یعنی اون ازش خبر داره؟ "
                "یا Does your brother live here یعنی برادرت اینجا زندگی می‌کنه؟ "
                "یا Doesn't he care یعنی براش مهم نیست؟ "
                "ببین که در همه‌شون فعل ساده‌ست. "
                "همین قاعده توی جملهٔ منفی هم هست: he doesn't care، نه he doesn't cares. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که s رو نگه می‌دارن، چون جمله رو از حالت خبری می‌سازن. "
                "She cares رو می‌گیرن و بعد فقط do اضافه می‌کنن. "
                "نتیجه می‌شه Does she cares، که غلطه. "
                "پس یه راه ساده: هر وقت does یا doesn't دیدی، فعل رو برهنه کن. "
                "یه نکتهٔ ظریف: اگه فاعل جمع باشه، اصلاً does نمی‌آد: Do they care? "
                "و اگه فعل be یا can باشه، اصلاً do لازم نیست: Is she okay? Can she hear me? "
                "پس قاعده فقط مالِ فعل‌های معمولیه، نه همهٔ فعل‌ها. "
                "یه اشتباه دوم هم هست که با همین جمله پیش می‌آد: some people فکر می‌کنن somebody مفرده، پس حتماً cares لازم داره. "
                "ولی cares فقط توی جملهٔ خبریه: somebody else cares. "
                "توی پرسش، does اون s رو برمی‌داره و care تنها می‌مونه. "
                "پس همیشه قبل از ساختن پرسش، از خودت بپرس: فعل اصلی چیه؟ اگه have یا be یا can بود، do لازم نیست. "
                "توی این آهنگ، این پرسش تکرار می‌شه و همون تکرار، حسِ شک و نگرانی رو بیشتر می‌کنه. "
                "و دقت کن همین پرسش با یه لحنِ آروم گفته می‌شه، نه با عصبانیت؛ انگار خواننده داره با خودش چک می‌کنه. "
                "جمع‌بندی: بعد از does فعل ساده می‌آید و s سوم‌شخص حذف می‌شود."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "all this time — مدتِ طولانی با this",
            "focus": "usage",
            "lineIds": ["line-11", "line-28"],
            "noteFa": "all this time یعنی در تمام این مدت. this اینجا به یک دورهٔ نزدیک و ادامه‌دار اشاره می‌کند، برخلاف all that time که به گذشتهٔ دور اشاره دارد. با still همراه می‌شود تا بگوید با وجود این همه مدت، هنوز همان حالت مانده است.",
            "examples": [
                {"text": "I've been waiting all this time.", "meaningFa": "تمام این مدت منتظر بوده‌ام."},
                {"text": "All this time, I thought you knew.", "meaningFa": "تمام این مدت فکر می‌کردم تو می‌دانی."},
            ],
            "links": {"lexemeIds": ["en:all", "en:this", "en:time"], "grammarIds": ["time-place", "noun-groups"], "sentenceIds": ["sentence-2"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "all this time به چه دوره‌ای اشاره دارد؟",
                    "explainFa": "به تمام این مدتِ نزدیک و ادامه‌دار اشاره دارد.",
                    "options": [
                        {"id": "o-1", "text": "تمام این مدتِ ادامه‌دار"},
                        {"id": "o-2", "text": "یک لحظهٔ کوتاه"},
                        {"id": "o-3", "text": "گذشتهٔ خیلی دور"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین عبارت را کامل کن.",
                    "explainFa": "all this time یعنی تمام این مدت.",
                    "text": "I've been waiting all ___ time.",
                    "answers": ["this"],
                    "options": ["this", "that", "the"],
                },
            ],
            "scriptFa": (
                "خطِ All this time and we still got that selfish love رو ببین. "
                "all this time یعنی در تمام این مدت. "
                "و نکتهٔ اینجاست که this به یه دورهٔ نزدیک و ادامه‌دار اشاره می‌کنه، نه به گذشتهٔ دور. "
                "اگه بگی all that time، به یه دورهٔ دور و تموم‌شده اشاره کردی. "
                "این تفاوت کوچیک، حسِ جمله رو عوض می‌کنه. "
                "مثال‌های تازه: I've been waiting all this time یعنی تمام این مدت منتظر بوده‌م. "
                "یا All this time, I thought you knew یعنی تمام این مدت فکر می‌کردم تو می‌دونی. "
                "یا بعد از یه کشف: All this time, it was right here یعنی تمام این مدت، همین‌جا بود. "
                "ببین که در همه‌شون یه حسِ «تا حالا» هست. "
                "حالا نیمهٔ دوم جمله رو هم ببین: and we still got that selfish love. "
                "still یعنی هنوز. پس با وجود این همه مدت، همون عشقِ خودخواهانه مونده. "
                "و همین still، پیامِ اصلی آهنگ رو می‌سازه: این رابطه عوض نشده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که all this time رو با always قاطی می‌کنن. "
                "always یعنی همیشه، all this time یعنی تمام این مدتِ مشخص. "
                "پس این دو تا یکی نیستن. "
                "یه نکتهٔ ظریف: all this time می‌تونه اول جمله بیاد یا آخرش. "
                "اول جمله معمولاً تأکید بیشتری داره: All this time, I never knew. "
                "و یه مثال سوم برای بافتِ رابطه: All this time, you were right یعنی تمام این مدت حق با تو بود. "
                "اینجا هم that time غلط نیست، ولی حسِ فاصله و گذشتهٔ دور رو می‌رسونه. "
                "جمع‌بندی: all this time یعنی تمام این مدتِ نزدیک و ادامه‌دار، و with still تأکید روی «هنوز» را می‌آورد."
            ),
        },
    ],
}
