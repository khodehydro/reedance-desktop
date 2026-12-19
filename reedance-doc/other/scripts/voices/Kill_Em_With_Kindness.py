# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Kill Em With Kindness (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "Kill 'em with kindness — kindness سلاح است",
            "focus": "meaning",
            "lineIds": ["line-5", "line-6", "line-7"],
            "noteFa": "kill 'em with kindness اصطلاحی است که در آن kindness خودش سلاح می‌شود؛ یعنی با مهربانی رفتار بدِ طرف را خنثی کن. 'em کوتاه‌شدهٔ them است و به آدم‌های بدرفتار برمی‌گردد، نه به مهربانی.",
            "examples": [
                {"text": "She killed them with kindness after the argument.", "meaningFa": "بعد از دعوا با مهربانی کاری کرد که رفتار بدشان بی‌اثر شود."},
                {"text": "Kill 'em with kindness, not with a reply.", "meaningFa": "با مهربانی جوابشان را بده، نه با جوابِ تند."},
            ],
            "links": {"lexemeIds": ["en:kill", "en:kindness", "en:them"], "idiomIds": ["kill-with-kindness"], "grammarIds": ["metaphor-kindness", "contractions"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در این اصطلاح، kindness چه نقشی دارد؟",
                    "explainFa": "اینجا مهربانی خودش سلاح است؛ با آن رفتار بد را خنثی می‌کنی.",
                    "options": [
                        {"id": "o-1", "text": "سلاحی برای خنثی کردن بدرفتاری"},
                        {"id": "o-2", "text": "دلیلی برای دعوا"},
                        {"id": "o-3", "text": "راهی برای فرار کردن"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "آیا kill در این اصطلاح به معنی کشتن واقعی است؟",
                    "explainFa": "این استعاره است: مهربانی جای سلاح می‌نشیند و بدرفتاری را خنثی می‌کند.",
                    "statement": "kill در این اصطلاح یعنی کسی را واقعاً بکش.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "ترجیع‌بند آهنگ رو بشنو. Kill 'em with kindness. "
                "اگه کلمه به کلمه ترجمه کنی، می‌شه «بکششون با مهربونی» و همین‌جا یه چیز عجیب و ترسناک می‌سازی. "
                "ولی این یه اصطلاحِ کاملاً شناخته‌شده‌ست و هیچ خشونتی توش نیست. "
                "معنی‌اش اینه: با مهربونی رفتارِ بدِ طرف رو خنثی کن. "
                "مهربانی اینجا خودش سلاح می‌شه، ولی سلاحی که زخم نمی‌زنه؛ طرف رو خلع سلاح می‌کنه. "
                "دقت کن ضمیر 'em چه کسی رو نشون می‌ده. 'em کوتاه‌شدهٔ them هست و به آدم‌های بدرفتار برمی‌گرده، نه به مهربانی. "
                "پس جمله یعنی: با مهربونی جوابشون رو بده. "
                "مثال‌های تازه: She killed them with kindness after the argument یعنی بعد از دعوا با مهربونی کاری کرد که رفتار بدشون بی‌اثر بشه. "
                "یا Kill 'em with kindness, not with a reply یعنی با مهربونی جوابشون رو بده، نه با جوابِ تند. "
                "یه نکتهٔ مهم: این اصطلاح همیشه یه موقعیتِ تنش‌دار لازم داره. "
                "اگه کسی بهت بی‌احترامی کرد و تو جواب ندادی ولی لبخند زدی، اینجا kill 'em with kindness اتفاق افتاده. "
                "ولی اگه همه با هم دوستن، این جمله معنی نداره. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که فکر می‌کنن این جمله یعنی «با مهربونی بکششون» یا یه طعنهٔ خطرناک. "
                "نه، دقیقاً برعکس: پیامش اینه که خشونت رو با خشونت جواب نده. "
                "یه چیز دیگه هم هست: 'em رو هیچ‌وقت توی نامهٔ رسمی نمی‌نویسی. اونجا them می‌نویسی. "
                "ولی توی آهنگ، فیلم و گفت‌وگوی خودمونی 'em کاملاً عادیه و حتی تلفظش هم کوتاه‌تره. "
                "پس این جمله رو این‌طور بخون: با مهربونی کاری کن که بدرفتاری‌شون بی‌اثر بشه. "
                "جمع‌بندی: kill 'em with kindness یعنی بدرفتاری را با مهربانی خنثی کن، و 'em همان them است."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "put down و put out — یک فعل، دو ذره، دو معنی",
            "focus": "usage",
            "lineIds": ["line-4", "line-20"],
            "noteFa": "put down یعنی زمین گذاشتن یا کنار گذاشتن و put out یعنی خاموش کردن. ذره معنی را عوض می‌کند، پس put down the weapons با put out the fire یکی نیست. هر دو در این آهنگ استعاره‌اند: سلاح و آتش، هر دو ابزارِ دعوا.",
            "examples": [
                {"text": "Put down your phone and look at me.", "meaningFa": "تلفنت را زمین بگذار و به من نگاه کن."},
                {"text": "Put out the candles before you leave.", "meaningFa": "قبل از رفتن شمع‌ها را خاموش کن."},
            ],
            "links": {"lexemeIds": ["en:put", "en:down", "en:fire", "en:weapon"], "idiomIds": ["put-down-weapons", "put-out-fire"], "grammarIds": ["phrasal-particles", "imperatives"]},
            "checks": [
                {
                    "type": "match",
                    "questionFa": "هر فعل عبارتی را به معنی‌اش وصل کن.",
                    "explainFa": "ذرهٔ هر فعل معنی را می‌سازد: down زمین گذاشتن، out خاموش کردن.",
                    "pairs": [
                        {"id": "p-1", "left": "put down", "right": "زمین گذاشتن، کنار گذاشتن"},
                        {"id": "p-2", "left": "put out", "right": "خاموش کردن"},
                        {"id": "p-3", "left": "put on", "right": "پوشیدن"},
                    ],
                },
                {
                    "type": "choice",
                    "questionFa": "برای خاموش کردن آتش کدام را می‌گوییم؟",
                    "explainFa": "put out یعنی خاموش کردن؛ put down یعنی زمین گذاشتن.",
                    "options": [
                        {"id": "o-1", "text": "put out the fire"},
                        {"id": "o-2", "text": "put down the fire"},
                        {"id": "o-3", "text": "put off the fire"},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "دو خط از این آهنگ رو ببین. Put down the weapons you fight with. "
                "و بعد Put out the fire before igniting. "
                "هر دو با put شروع می‌شن، ولی معنی‌شون کاملاً فرق داره. "
                "و همهٔ تفاوت توی اون ذرهٔ کوچیکه: down و out. "
                "put down یعنی چیزی رو زمین گذاشتن یا کنار گذاشتن. "
                "پس put down the weapons یعنی سلاح‌ها رو زمین بگذار. "
                "put out یعنی خاموش کردن، برای آتش و نور و هر چیزی که می‌سوزه. "
                "پس put out the fire یعنی آتیش رو خاموش کن. "
                "مثال‌های تازه: Put down your phone and look at me یعنی تلفنت رو زمین بگذار و به من نگاه کن. "
                "یا Put out the candles before you leave یعنی قبل از رفتن شمع‌ها رو خاموش کن. "
                "یه مثال سوم برای اینکه ذره چقدر مهمه: put on یعنی پوشیدن. "
                "پس put on your coat یعنی کتت رو بپوش. "
                "همون put با سه ذره، سه معنیِ کاملاً متفاوت. "
                "حالا چرا این نکته توی این آهنگ مهمه؟ چون هر دو خط استعاره‌ست. "
                "سلاح، یعنی هر چیزی که با اون به هم آسیب می‌زنیم: حرفِ تند، طعنه، جوابِ فوری. "
                "آتش هم یعنی جرقهٔ دعوایی که هنوز شروع نشده. "
                "پس پیام آهنگ اینه: قبل از اینکه دعوا شروع بشه، ابزارهاش رو زمین بگذار. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که ذره‌ها رو قاطی می‌کنن و مثلاً می‌گن put down the fire. "
                "این جمله در انگلیسی غلطه، چون fire رو نمی‌شه زمین گذاشت؛ باید خاموشش کرد. "
                "یه نکتهٔ ظریف: put out می‌تونه معنیِ «مزاحم شدن» هم بده، مثل I don't want to put you out. "
                "ولی اینجا با fire، معنیِ خاموش کردن قطعیه. "
                "پس این دو خط رو این‌طور بخون: سلاح‌هات رو زمین بگذار و آتیشِ دعوا رو قبل از شعله‌ور شدن خاموش کن. "
                "جمع‌بندی: put down زمین گذاشتن است و put out خاموش کردن؛ ذره، معنی را عوض می‌کند."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "everyday یا every day؟ — فاصله‌ای که معنی را عوض می‌کند",
            "focus": "mistake",
            "lineIds": ["line-13"],
            "noteFa": "every day با فاصله یعنی «هر روز» و قید زمان است. everyday یک صفت است و پیش از اسم می‌آید، مثل everyday shoes. در متن آهنگ Everyday به هم چسبیده آمده که شکل گفتاری/شعری است؛ در نثر معیار باید every day نوشته شود.",
            "examples": [
                {"text": "I practice every day.", "meaningFa": "هر روز تمرین می‌کنم."},
                {"text": "These are my everyday shoes.", "meaningFa": "این‌ها کفش‌های روزمرهٔ من هستند."},
            ],
            "links": {"lexemeIds": ["en:everyday", "en:piece", "en:die"], "grammarIds": ["everyday-spacing", "time-adverbs"]},
            "checks": [
                {
                    "type": "blank",
                    "questionFa": "کدام شکل برای قیدِ زمان درست است؟",
                    "explainFa": "قید زمان با فاصله نوشته می‌شود: every day.",
                    "text": "I practice ___ before breakfast.",
                    "answers": ["every day"],
                    "options": ["every day", "everyday", "every-day"],
                },
                {
                    "type": "choice",
                    "questionFa": "کدام جمله صفتِ everyday دارد؟",
                    "explainFa": "everyday صفت است و پیش از اسم می‌آید: everyday shoes.",
                    "options": [
                        {"id": "o-1", "text": "These are my everyday shoes."},
                        {"id": "o-2", "text": "I run every day."},
                        {"id": "o-3", "text": "She calls me every day."},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "خطِ Everyday a small piece of you dies رو ببین. "
                "هر روز یه ذره از تو می‌میره. جملهٔ سنگینیه، ولی یه نکتهٔ املایی هم داره که خیلی مهمه. "
                "توی متن آهنگ Everyday به هم چسبیده نوشته شده. "
                "این توی آهنگ و شعر عادیه، ولی توی نثرِ معیار باید every day با فاصله نوشته بشه. "
                "چرا؟ چون دو تا کلمهٔ کاملاً متفاوت داریم. "
                "every day با فاصله یعنی هر روز، و قید زمانه. "
                "everyday به هم چسبیده یه صفته و معنی‌اش «روزمره» است، و قبل از اسم می‌آد. "
                "مثال‌های تازه: I practice every day یعنی هر روز تمرین می‌کنم. "
                "و These are my everyday shoes یعنی اینا کفش‌های روزمرهٔ من هستن. "
                "ببین چقدر فرق دارن: اولی دربارهٔ تکراره، دومی دربارهٔ نوعِ کفش. "
                "یه مثال سوم: everyday English یعنی انگلیسیِ روزمره. "
                "پس اگه بعد از everyday یه اسم بیاد، صفته. اگه آخر جمله باشه یا قبل از فعل، قید زمانه و باید فاصله داشته باشه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که همیشه به هم می‌چسبونن، چون توی آهنگ این‌طور دیدن. "
                "ولی توی نوشتهٔ خودت، especially در ایمیل و امتحان، فاصله رو رعایت کن. "
                "یه نکتهٔ ظریف هم دربارهٔ همین خط هست: a small piece of you dies. "
                "این یه استعاره‌ست؛ یعنی هر روز یه ذره از روحیه و انرژیِ تو کم می‌شه. "
                "مرگ اینجا واقعی نیست، فرسایشه. "
                "پس این خط رو این‌طور بخون: هر روز، ذره‌ای از تو تحلیل می‌رود. "
                "جمع‌بندی: every day با فاصله قیدِ زمان است و everyday به هم چسبیده صفت؛ در نثر معیار باید فاصله باشد."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "running out of time — «وقت تمام شدن» با of",
            "focus": "usage",
            "lineIds": ["line-11", "line-12"],
            "noteFa": "run out of something یعنی آن چیز تمام شدن. فاعل، خودِ آن چیز نیست؛ کسی است که آن را مصرف می‌کند: we're running out of time. با گذشت زمان هم می‌شود گفت time is running out، که در آن وقت فاعل است. هر دو درست، ولی ساختارشان فرق دارد.",
            "examples": [
                {"text": "We're running out of milk.", "meaningFa": "شیرمان دارد تمام می‌شود."},
                {"text": "Time is running out.", "meaningFa": "وقت دارد تمام می‌شود."},
            ],
            "links": {"lexemeIds": ["en:run", "en:time"], "idiomIds": ["run-out-of-time"], "grammarIds": ["present-continuous"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام جمله با run out of درست است؟",
                    "explainFa": "run out of + چیز؛ فاعل کسی است که آن چیز را مصرف می‌کند.",
                    "options": [
                        {"id": "o-1", "text": "We're running out of time."},
                        {"id": "o-2", "text": "Time is running out of us."},
                        {"id": "o-3", "text": "We're running out time."},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "حرف اضافهٔ لازم را بگذار.",
                    "explainFa": "run out of چیزی؛ of حذف نمی‌شود.",
                    "text": "We ran out ___ coffee this morning.",
                    "answers": ["of"],
                    "options": ["of", "from", "in"],
                },
            ],
            "scriptFa": (
                "خطِ We're running out of time رو ببین. "
                "run out of یعنی چیزی تمام شدن. ولی ساختارش یه دام داره که خیلی‌ها توش می‌افتن. "
                "فاعلِ جمله کسی‌ست که اون چیز رو مصرف می‌کنه، نه خودِ چیز. "
                "پس می‌گیم we're running out of time: ما داریم وقتمون رو تموم می‌کنیم. "
                "نه time is running out of us. "
                "ولی یه ساختار دوم هم هست که خیلی رایجه: Time is running out. "
                "اینجا وقت خودش فاعله و out تنها اومده، بدون of. "
                "پس دو تا جملهٔ درست داری: We're running out of time و Time is running out. "
                "مثال‌های تازه: We're running out of milk یعنی شیرمون داره تموم می‌شه. "
                "یا I ran out of ideas یعنی ایده‌هام تموم شد. "
                "یا اگه می‌خوای بگی وقت داره تموم می‌شه: Time is running out, hurry up. "
                "دقت کن ofthe رو نمی‌شه حذف کرد. We're running out time غلطه. "
                "یه نکتهٔ ظریف: برای چیزهایی که خودت مصرف می‌کنی، running out of از همه طبیعی‌تره. "
                "ولی برای چیزهایی که دیگه موجود نیست، sold out یا none left بهتره. "
                "مثلاً The tickets are sold out یعنی بلیت‌ها تموم شده. "
                "در آهنگ، running out of time حسِ فوریت می‌سازه: وقت داره تموم می‌شه، پس تصمیم بگیر. "
                "خط بعدی، Chasing our lies، هم همون فوریت رو ادامه می‌ده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که of رو جا می‌ندازن یا فاعل رو جابه‌جا می‌کنن. "
                "پس جمله رو با فاعلِ درست و of بساز. "
                "جمع‌بندی: run out of + چیز یعنی آن چیز تمام شدن، و Time is running out شکل بدون of و با فاعلِ وقت است."
            ),
        },
    ],
}
