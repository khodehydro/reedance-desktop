# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Who Says (Selena Gomez & The Scene)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "Who says? — پرسشی که جواب می‌خواهد، نه اطلاعات",
            "focus": "usage",
            "lineIds": ["line-13", "line-14", "line-42"],
            "noteFa": "Who says …? یعنی «کی گفته…؟»، پرسشی که جواب نمی‌خواهد بلکه ادعا را رد می‌کند. بعد از who says فعل و اسم می‌آید، بدون do. در خط «Who said?» زمان گذشته است و به همان جملهٔ کسی اشاره می‌کند که قبلاً گفته بود.",
            "examples": [
                {"text": "Who says you have to be perfect?", "meaningFa": "کی گفته باید بی‌عیب باشی؟"},
                {"text": "Who said it was easy?", "meaningFa": "کی گفت آسان است؟"},
            ],
            "links": {"lexemeIds": ["en:who", "en:say", "en:perfect"], "grammarIds": ["subject-questions", "rhetorical-infinitive"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "Who says …? بیشتر چه کاری می‌کند؟",
                    "explainFa": "این پرسش جواب نمی‌خواهد؛ ادعای طرف مقابل را رد می‌کند.",
                    "options": [
                        {"id": "o-1", "text": "یک ادعا را رد می‌کند"},
                        {"id": "o-2", "text": "دنبال اسم یک شخص است"},
                        {"id": "o-3", "text": "دربارهٔ زمان می‌پرسد"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین پرسش را کامل کن.",
                    "explainFa": "who says + جملهٔ کامل، بدون do.",
                    "text": "Who says you have to ___ perfect?",
                    "answers": ["be"],
                    "options": ["be", "are", "being"],
                },
            ],
            "scriptFa": (
                "ترجیع‌بند آهنگ رو بشنو. Who says? Who says you're not perfect? "
                "این پرسش در نگاه اول یه سؤال معمولیه، ولی در واقع سؤال نیست. "
                "who says یعنی کی گفته. و جوابش رو نمی‌خواد. "
                "داره ادعایی رو رد می‌کنه: کی گفته تو کامل نیستی؟ "
                "دقت کن ساختارش چیه: who says + جملهٔ کامل. "
                "پس who says you're not perfect، نه who does say. "
                "چرا؟ چون who خودش فاعله و فعلش s سوم‌شخص می‌گیره: who says. "
                "و همین قاعده برای who said هم هست: کی گفت. "
                "مثال‌های تازه: Who says you have to be perfect یعنی کی گفته باید بی‌عیب باشی؟ "
                "یا Who said it was easy یعنی کی گفت آسان است؟ "
                "یا توی مکالمه، وقتی کسی می‌گه این کار نشدنیه: Who says? "
                "ببین که در همه‌شون لحن چالشی هست، ولی نه عصبانی. "
                "بیشتر یه «به کی گفتی» نرمه. "
                "حالا تفاوت who says و who said چیه؟ "
                "who says حالِ ساده‌ست: کی می‌گه، کی می‌گوید. "
                "who said گذشته‌ست: کی گفت. "
                "توی آهنگ هر دو اومده، چون یه بار داره ادعای عمومی رو رد می‌کنه و یه بار به حرفِ مشخصِ یه نفر اشاره می‌کنه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که do اضافه می‌کنن: who does say. "
                "این فقط وقتی درسته که تأکید خاصی بخوای، وگرنه غیرطبیعیه. "
                "یه نکتهٔ ظریف: who says بعدش معمولاً یه جملهٔ کامل با فاعل you می‌آد، چون خواننده داره با شنونده حرف می‌زنه. "
                "پس این پرسش، هم چالشه، هم دلگرمی. "
                "جمع‌بندی: who says یعنی کی گفته، جواب نمی‌خواهد و ادعا را رد می‌کند؛ فعلش هم s سوم‌شخص دارد."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "I'm no beauty queen و I'm not a beauty queen",
            "focus": "mistake",
            "lineIds": ["line-9", "line-25"],
            "noteFa": "no + اسم یعنی «هیچ»، با تأکید بیشتر از not a. پس I'm no beauty queen یعنی من هیچ ملکهٔ زیبایی‌ای نیستم، محکم‌تر از I'm not a beauty queen است. در جملهٔ بعدی، همین جمله با I'm just beautiful me ادامه پیدا می‌کند: نه ملکه، ولی زیبا.",
            "examples": [
                {"text": "I'm no expert, but this looks wrong.", "meaningFa": "من متخصص نیستم، ولی این اشتباه به نظر می‌رسد."},
                {"text": "He's no fool.", "meaningFa": "او هیچ احمقی نیست."},
            ],
            "links": {"lexemeIds": ["en:no", "en:beauty", "en:beautiful"], "idiomIds": ["beauty-queen"], "grammarIds": ["such-no-only", "beautiful-me"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "I'm no expert چه فرقی با I'm not an expert دارد؟",
                    "explainFa": "no تأکید بیشتری دارد؛ یعنی هیچ متخصصی نیستم.",
                    "options": [
                        {"id": "o-1", "text": "no تأکید بیشتری دارد"},
                        {"id": "o-2", "text": "no مؤدبانه‌تر است"},
                        {"id": "o-3", "text": "هیچ فرقی ندارند"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین ساختار کامل کن.",
                    "explainFa": "no + اسم بدون حرف تعریف: no fool.",
                    "text": "He's ___ fool.",
                    "answers": ["no"],
                    "options": ["no", "not", "not a"],
                },
            ],
            "scriptFa": (
                "خطِ I'm no beauty queen, I'm just beautiful me رو ببین. "
                "اول beauty queen یعنی ملکهٔ زیبایی، یعنی برندهٔ مسابقهٔ زیبایی. "
                "ولی نکتهٔ گرامری مهم‌تر توی no هست. "
                "I'm no beauty queen با I'm not a beauty queen فرق داره. "
                "no + اسم یعنی هیچ، با تأکید بیشتر. "
                "پس I'm no beauty queen یعنی من هیچ ملکهٔ زیبایی‌ای نیستم، محکم‌تر و قاطع‌تر. "
                "دقت کن بعد از no حرف تعریف نمی‌آد. پس نمی‌گیم no a beauty queen. "
                "مثال‌های تازه: I'm no expert, but this looks wrong یعنی من متخصص نیستم، ولی این اشتباه به نظر می‌رسه. "
                "یا He's no fool یعنی اون هیچ احمقی نیست. "
                "یا This is no joke یعنی این شوخی نیست. "
                "ببین که در همه‌شون یه تأکیدِ قاطع هست. "
                "حالا چرا خواننده این ساختار رو انتخاب کرده؟ چون می‌خواد محکم بگه من اون چیزی که فکر می‌کنی نیستم. "
                "و بعد بلافاصله اضافه می‌کنه: I'm just beautiful me. "
                "یعنی نه ملکه، ولی زیبا. "
                "این ترکیب، تفاوتِ بین استانداردِ بیرونی و ارزشِ درونی رو می‌سازه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که no رو با not قاطی می‌کنن. "
                "پس می‌گن I'm not beauty queen، که غلطه. باید یا not a باشه یا no. "
                "یه نکتهٔ ظریف: no + اسم مفرد بدون a همیشه یه بارِ خاص داره؛ یا تأکید می‌کنه یا یه جملهٔ کوتاه و کوبنده می‌سازه. "
                "و همین کوبندگی، برای این آهنگ عالیه. "
                "جمع‌بندی: no + اسم یعنی هیچ، با تأکید بیشتر از not a، و اینجا ملکه نبودن را قاطع می‌کند."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "keep whitin' out the truth — keep + ing برای تکرار",
            "focus": "usage",
            "lineIds": ["line-19", "line-20"],
            "noteFa": "keep + فعل ing یعنی کاری را مدام و پیوسته انجام دادن. در «they keep whitin' out the truth» یعنی حقیقت را مرتب محو می‌کنند. white out در اصل یعنی با مایع سفید اصلاح کردن، و اینجا استعاره‌ای است برای پاک کردن حقیقت. توجه کنید whitin' املای آهنگ است و شکل درست whiting out.",
            "examples": [
                {"text": "They keep changing the rules.", "meaningFa": "مدام قانون‌ها را عوض می‌کنند."},
                {"text": "He keeps losing his keys.", "meaningFa": "او مدام کلیدهایش را گم می‌کند."},
            ],
            "links": {"lexemeIds": ["en:keep", "en:truth", "en:they"], "idiomIds": ["white-out"], "grammarIds": ["keep-ing", "get-to-see"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "بعد از keep چه شکلی می‌آید؟",
                    "explainFa": "keep + فعل ing: مدام کاری را انجام دادن.",
                    "options": [
                        {"id": "o-1", "text": "فعل ing: keep changing"},
                        {"id": "o-2", "text": "فعل ساده: keep change"},
                        {"id": "o-3", "text": "فعل با to: keep to change"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین الگو کامل کن.",
                    "explainFa": "keep + فعل ing: مدام گم کردن.",
                    "text": "He keeps ___ his keys.",
                    "answers": ["losing"],
                    "options": ["losing", "lose", "to lose"],
                },
            ],
            "scriptFa": (
                "خطِ You tell 'em what you mean, but they keep whitin' out the truth رو ببین. "
                "keep + فعل ing یعنی کاری رو مدام و پیوسته انجام دادن. "
                "پس they keep whitin' out یعنی مرتب محو می‌کنن، نه فقط یه بار. "
                "و همین تکرار، حسِ بی‌فایده بودنِ تلاش رو می‌سازه. "
                "حالا white out چیه؟ "
                "در اصل یعنی با مایع سفیدِ اصلاح، چیزی رو روی کاغذ پاک کردن. "
                "اینجا استعاره‌ست: حقیقت رو پاک می‌کنن. "
                "دقت کن توی متن آهنگ whitin' نوشته شده، که املای آهنگه. شکل درستش whiting out هست. "
                "چیزی که می‌شنوی هم همونه. "
                "مثال‌های تازه: They keep changing the rules یعنی مدام قانون‌ها رو عوض می‌کنن. "
                "یا He keeps losing his keys یعنی اون مدام کلیداش رو گم می‌کنه. "
                "یا She keeps asking the same question یعنی اون مدام همون سؤال رو می‌پرسه. "
                "ببین که در همه‌شون یه کارِ تکرارشدنی هست. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که بعد از keep فعل ساده می‌ذارن: keep change. "
                "این غلطه. keep همیشه ing می‌خواد. "
                "و برعکس، همین keep با اسم هم می‌آد: keep the door open یعنی در رو باز نگه دار. "
                "اونجا keep معنیِ نگه داشتن می‌ده، نه تکرار. "
                "پس بافت مهمه. "
                "یه نکتهٔ ظریف: white out رو با wipe out قاطی نکن. "
                "wipe out یعنی نابود کردن؛ white out یعنی پاک کردن و محو کردن. "
                "پس این خط رو این‌طور بخون: هر چی می‌گی، اونا حقیقت رو مدام پاک می‌کنن. "
                "جمع‌بندی: keep + ing یعنی مدام انجام دادن، و white out یعنی محو کردن، که اینجا استعارهٔ پاک کردن حقیقت است."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "a diamond in the rough — ارزشی که هنوز صیقل نخورده",
            "focus": "meaning",
            "lineIds": ["line-3", "line-4"],
            "noteFa": "a diamond in the rough یعنی کسی با استعداد و ارزشِ زیاد که هنوز آموزش ندیده و صیقل نخورده. الماس در سنگ خام است. در این خط، خواننده طرف مقابل را که او را تحقیر کرده، همان الماس خام می‌داند و با همین تصویر جوابش را می‌دهد.",
            "examples": [
                {"text": "Your new student is a diamond in the rough.", "meaningFa": "شاگرد جدیدت استعداد خامی دارد که باید پرورش یابد."},
                {"text": "This little café is a diamond in the rough.", "meaningFa": "این کافهٔ کوچک جواهری ناشناخته است."},
            ],
            "links": {"lexemeIds": ["en:diamond", "en:rough", "en:judge"], "idiomIds": ["diamond-rough"], "grammarIds": ["rhetorical-infinitive", "be-forms"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در خط دوم، تصویرِ الماس را چه کسی صدا زده است؟",
                    "explainFa": "کسی با ارزش و استعداد زیاد که هنوز صیقل نخورده.",
                    "options": [
                        {"id": "o-1", "text": "کسی با استعداد و ارزش که هنوز پرورش نیافته"},
                        {"id": "o-2", "text": "کسی که الماس می‌فروشد"},
                        {"id": "o-3", "text": "کسی که بی‌ارزش است"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این خط، تصویر الماس برای تحقیر طرف مقابل است؟",
                    "explainFa": "نه، خواننده طرف را الماس خام می‌داند؛ ارزشمند ولی هنوز صیقل‌نخورده.",
                    "statement": "در این خط، diamond in the rough برای تحقیر طرف مقابل به کار رفته است.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این دو خط رو با هم ببین. You made me insecure, told me I wasn't good enough. But who are you to judge, when you're a diamond in the rough? "
                "اول diamond in the rough چیه؟ "
                "الماسی که توی سنگِ خامه، هنوز تراش نخورده و صیقل نشده. "
                "به آدم که می‌گیم، یعنی کسی با استعداد و ارزشِ زیاد که هنوز آموزش ندیده و خودش رو نشون نداده. "
                "پس برعکسِ تحقیر نیست؛ یه تعریفِ مشروط و همراه با انتقاده. "
                "دقت کن خواننده طرف رو الماس خام می‌دونه، ولی می‌گه تو حقِ قضاوت نداری. "
                "و ساختار who are you to judge هم یه پرسشِ rhetorical هست: تو کی هستی که قضاوت کنی؟ "
                "مثال‌های تازه: Your new student is a diamond in the rough یعنی شاگرد جدیدت استعداد خامی داره که باید پرورش پیدا کنه. "
                "یا This little café is a diamond in the rough یعنی این کافهٔ کوچیک جواهری ناشناخته‌ست. "
                "ببین که در دومی دربارهٔ یه مکان به کار رفته، نه یه آدم. "
                "پس این اصطلاح هم برای آدم و هم برای چیز به کار می‌ره. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که rough رو «خشن» ترجمه می‌کنن و بعد فکر می‌کنن معنیِ اصطلاح توهینه. "
                "نه، rough اینجا یعنی صیقل‌نخورده و خام. "
                "یه نکتهٔ ظریف: همین اصطلاح در انگلیسیِ بریتانیایی به شکل a rough diamond هم می‌آد. "
                "معنی همونه، فقط ترتیب کلمه‌ها عوض شده. "
                "و چرا این نکته برای این آهنگ مهمه؟ چون آهنگ دربارهٔ قضاوتِ دیگرانه. "
                "خواننده جواب می‌ده: تو هم خودت یه الماسِ خامی، پس چه حقی داری؟ "
                "جمع‌بندی: a diamond in the rough یعنی ارزشمندی که هنوز پرورش نیافته، و اینجا جوابی به تحقیر است."
            ),
        },
    ],
}
