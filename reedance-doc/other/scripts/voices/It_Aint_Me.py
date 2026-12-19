# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای It Ain't Me (Kygo & Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "Who's gonna …? — پرسشِ بلند با gonna",
            "focus": "usage",
            "lineIds": ["line-13", "line-14", "line-15"],
            "noteFa": "Who's gonna …? یعنی «چه کسی می‌خواهد…؟». gonna شکل گفتاری going to است و بعدش فعل ساده می‌آید. این پرسش در آهنگ سه بار پشت هم می‌آید و هر بار یک کارِ کوچک و روزمره را می‌شمرد.",
            "examples": [
                {"text": "Who's gonna pick up the kids?", "meaningFa": "چه کسی بچه‌ها را می‌آورد؟"},
                {"text": "Who's gonna tell her?", "meaningFa": "چه کسی به او می‌گوید؟"},
            ],
            "links": {"lexemeIds": ["en:who", "en:walk", "en:drive"], "grammarIds": ["future", "auxiliaries"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "بعد از Who's gonna چه شکلی می‌آید؟",
                    "explainFa": "gonna برابر going to است و فعل بعدش ساده می‌آید.",
                    "options": [
                        {"id": "o-1", "text": "فعل ساده: gonna drive"},
                        {"id": "o-2", "text": "فعل با to: gonna to drive"},
                        {"id": "o-3", "text": "فعل ing: gonna driving"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین پرسش را کامل کن.",
                    "explainFa": "who's gonna + فعل ساده.",
                    "text": "Who's gonna ___ you home tonight?",
                    "answers": ["drive"],
                    "options": ["drive", "driving", "to drive"],
                },
            ],
            "scriptFa": (
                "ترجیع‌بند آهنگ سه تا پرسش پشت سر هم داره: Who's gonna walk you through the dark side of the morning? Who's gonna rock you when the sun won't let you sleep? Who's waking up to drive you home? "
                "ساختارش رو ببین: Who's gonna + فعل ساده. "
                "Who's gonna یعنی who is going to. gonna شکل گفتاری going to هست و هیچ‌وقت after خودش to نمی‌گیره. "
                "پس می‌گیم gonna drive، نه gonna to drive. "
                "این پرسش‌ها یه کارِ مهم می‌کنن: خواننده داره فهرست می‌کنه چیزهایی رو که قبلاً اون انجام می‌داده. "
                "و هر بار جوابش یه چیزه: it ain't me. "
                "پس این سه پرسش، در واقع یه خداحافظیِ آرومه. "
                "مثال‌های تازه: Who's gonna pick up the kids یعنی چه کسی بچه‌ها رو می‌آره؟ "
                "یا Who's gonna tell her یعنی چه کسی بهش می‌گه؟ "
                "دقت کن وقتی gonna توی جمله هست، فعل بعدش همیشه ساده‌ست، حتی اگه جمله پرسشی باشه. "
                "یه نکتهٔ ظریف: جملهٔ سوم با who's waking up شروع می‌شه، نه who's gonna. "
                "اینجا حال استمراریه، چون کار همین حالا در جریانه: چه کسی بیدار می‌شه که تو رو برسونه؟ "
                "هر دو ساختار درست‌اند؛ فقط یکی آینده‌ست و یکی حالِ در جریان. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که gonna رو با will قاطی می‌کنن و بعد ساختار رو به هم می‌زنن. "
                "Will برای پیش‌بینی و تصمیمِ لحظه‌ایه؛ gonna برای برنامه و قصدِ نزدیک. "
                "اینجا چون داره از کارهای روزمره و برنامه‌های آینده حرف می‌زنه، gonna طبیعی‌تره. "
                "جمع‌بندی: who's gonna + فعل ساده، و gonna هیچ‌وقت to نمی‌گیرد."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "the dark side of the morning — صبحی که طرفِ تاریک دارد",
            "focus": "meaning",
            "lineIds": ["line-13", "line-17"],
            "noteFa": "dark side of the morning یعنی ساعت‌های سختِ بعد از یک شبِ طولانی؛ وقتی مستی و تنهایی تازه معلوم می‌شود. صبح اینجا نمادِ شروعِ تازه نیست، بلکه لحظهٔ رو شدنِ حساب است.",
            "examples": [
                {"text": "Everyone looks different in the cold light of morning.", "meaningFa": "همه در نور سردِ صبح جور دیگری به نظر می‌رسند."},
                {"text": "The dark side of the morning is when you're alone again.", "meaningFa": "طرفِ تاریکِ صبح همان وقتی است که باز تنها شده‌ای."},
            ],
            "links": {"lexemeIds": ["en:morning", "en:dark", "en:drunk"], "idiomIds": ["dark", "guide"], "grammarIds": ["walk-dark"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "dark side of the morning به چه زمانی اشاره دارد؟",
                    "explainFa": "به ساعت‌های سختِ بامداد بعد از شبِ مستی و تنهایی اشاره دارد.",
                    "options": [
                        {"id": "o-1", "text": "ساعت‌های سختِ بعد از یک شبِ طولانی"},
                        {"id": "o-2", "text": "طلوعِ آرام و زیبا"},
                        {"id": "o-3", "text": "شبِ قبل از خواب"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این آهنگ صبح نشانهٔ شروعِ خوب است؟",
                    "explainFa": "این صبح طرفِ تاریک دارد؛ لحظهٔ رو شدنِ تنهایی و مستی است.",
                    "statement": "در این آهنگ، صبح نمادِ شروعِ روشن و تازه است.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "عبارتِ the dark side of the morning رو ببین. "
                "اگه کلمه به کلمه ترجمه کنی، می‌شه «طرفِ تاریکِ صبح» و شاید فکر کنی یه تعبیرِ شاعرانهٔ قشنگه. "
                "ولی این عبارت یه چیزِ خیلی مشخص رو می‌گه: ساعت‌های سختِ اولِ صبح، بعد از یه شبِ طولانی. "
                "همون وقتی که مهمونی تموم شده، مستی داره از سر می‌ره و آدم تازه می‌فهمه تنهاست. "
                "به همین خاطر «صبح» اینجا نمادِ شروعِ تازه نیست؛ نمادِ رو شدنِ حساب است. "
                "و همین باعث می‌شه جملهٔ آهنگ سنگین‌تر بشه: چه کسی تو رو از این ساعت‌ها رد می‌کنه؟ "
                "walk you through یعنی همراهی کردن تا از یه وضعیت سخت رد بشی. "
                "مثل یه راهنما که دستت رو می‌گیره و از یه مسیرِ پیچیده ردت می‌کنه. "
                "مثال‌های تازه: Everyone looks different in the cold light of morning یعنی همه در نور سردِ صبح جور دیگه‌ای به نظر می‌رسن. "
                "یا The dark side of the morning is when you're alone again یعنی طرفِ تاریکِ صبح همون وقتیه که باز تنهایی. "
                "دقت کن این عبارت رو نمی‌شه به همه جا برد. "
                "برای یه صبحِ معمولی که ساعت شش بیدار شدی، هیچ‌کس این حرف رو نمی‌زنه. "
                "این عبارت بارِ عاطفی و ادبی داره و مالِ متن‌های احساسی و آهنگه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که فکر می‌کنن dark side یعنی «بدیِ» کسی یا چیزی. "
                "در انگلیسی dark side می‌تونه جنبهٔ پنهان و سختِ یه چیز باشه، نه لزوماً بدی. "
                "پس dark side of the morning یعنی بخشِ سختِ صبح، نه شیطانیِ صبح. "
                "یه نکتهٔ ریز: در کلِ آهنگ، تصویرِ شب و مستی و صبح با هم یه داستان می‌سازن. "
                "شبِ مست، بعد صبحِ سخت، بعد کسی که باید کنارت باشه و نیست. "
                "جمع‌بندی: the dark side of the morning یعنی ساعت‌های سختِ بامداد، و صبح در این آهنگ نشانهٔ شروعِ خوب نیست."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "I've had enough یا I had enough؟",
            "focus": "mistake",
            "lineIds": ["line-5", "line-8"],
            "noteFa": "عبارتِ ثابت «دیگر بس است» در انگلیسی I've had enough است، با حال کامل. در متن آهنگ I had enough آمده، چون دارد گذشته را روایت می‌کند: «آن‌قدر داشتم که کافی بود». همان جمله در گفت‌وگو با حال کامل حالِ عصبانیت می‌دهد.",
            "examples": [
                {"text": "I've had enough of this traffic.", "meaningFa": "از این ترافیک دیگر خسته شده‌ام."},
                {"text": "We had enough time to finish.", "meaningFa": "وقت کافی داشتیم که تمام کنیم."},
            ],
            "links": {"lexemeIds": ["en:enough", "en:have"], "idiomIds": ["limit"], "grammarIds": ["missing-have", "enough"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "کدام جمله «دیگر بس است» را می‌رساند؟",
                    "explainFa": "با have در حال کامل، جمله عصبانیتِ الان را می‌رساند.",
                    "options": [
                        {"id": "o-1", "text": "I've had enough of this."},
                        {"id": "o-2", "text": "I had enough of this."},
                        {"id": "o-3", "text": "I have enough of this."},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در متن آهنگ، had enough گذشته است؟",
                    "explainFa": "بله، آهنگ گذشته را روایت می‌کند: آن‌قدر داشت که دیگر کافی بود.",
                    "statement": "در خط «And I had enough»، had زمان گذشته است و بخشی از روایت است.",
                    "answer": True,
                },
            ],
            "scriptFa": (
                "دو خط رو با هم ببین. You were staying out all night. And I had enough. "
                "و یه چیز مهم: عبارتِ معروفی که همه یاد دارن I've had enough هست، با have. "
                "یعنی دیگه بسّه، دیگه تحمل نمی‌کنم. "
                "ولی توی این آهنگ I had enough اومده، بدون have. و این تصادفی نیست. "
                "آهنگ داره گذشته رو روایت می‌کنه: اون شب‌ها بیرون می‌موند، و من آن‌قدر داشتم که دیگه کافی بود. "
                "پس had اینجا گذشتهٔ ساده‌ست، نه حال کامل. "
                "فرقش رو با مثال ببین. I've had enough of this traffic یعنی از این ترافیک دیگه خسته شدم؛ عصبانیتِ الان. "
                "ولی We had enough time to finish یعنی وقتِ کافی داشتیم که تموم کنیم؛ یه گزارشِ خنثی از گذشته. "
                "همین تفاوت، کلِ معنی رو عوض می‌کنه. "
                "پس چرا این نکته مهمه؟ چون اگه I had enough رو با I've had enough یکی بگیری، فکر می‌کنی خواننده داره از زمانِ حال شکایت می‌کنه. "
                "ولی اون داره از یه دورهٔ گذشته حرف می‌زنه که تموم شده. "
                "مثال سوم: I had enough money for the ticket یعنی پولِ کافی برای بلیت داشتم. "
                "اینجا هیچ خبری از عصبانیت نیست؛ فقط «به اندازهٔ کافی». "
                "پس enough دو کار می‌کنه: با had enough of، یعنی «دیگه بسّه»؛ و با اسم، یعنی «به اندازهٔ کافی». "
                "اشتباه رایج فارسی‌زبان‌ها اینه که همیشه have رو اضافه می‌کنن، چون عبارتِ رایج رو حفظ کردن. "
                "توی گفت‌وگو حق داری، I've had enough طبیعی‌ترین شکلیه. ولی وقتی گذشته رو تعریف می‌کنی، had تنها درسته. "
                "جمع‌بندی: I've had enough حالِ عصبانیت است و I had enough گذشتهٔ روایت؛ اینجا دومی درست است."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "whiskey neat و on the rocks — دو اصطلاح بار",
            "focus": "usage",
            "lineIds": ["line-2", "line-19"],
            "noteFa": "neat برای نوشیدنی یعنی بدون یخ و بدون آب، مستقیم در لیوان. on the rocks یعنی با یخ. straight up هم تقریباً همان neat است. این سه اصطلاح در بار و رستوران هر روز شنیده می‌شوند.",
            "examples": [
                {"text": "I'll have a whiskey, neat.", "meaningFa": "یک ویسکی بدون یخ می‌خواهم."},
                {"text": "Same for me, but on the rocks.", "meaningFa": "برای من هم همان، ولی با یخ."},
            ],
            "links": {"lexemeIds": ["en:whiskey", "en:neat", "en:sip"], "grammarIds": ["neat", "highest"]},
            "checks": [
                {
                    "type": "match",
                    "questionFa": "هر اصطلاح را به معنی‌اش وصل کن.",
                    "explainFa": "neat بدون یخ است، on the rocks با یخ، و straight up تقریباً هم‌معنی neat.",
                    "pairs": [
                        {"id": "p-1", "left": "neat", "right": "بدون یخ"},
                        {"id": "p-2", "left": "on the rocks", "right": "با یخ"},
                        {"id": "p-3", "left": "straight up", "right": "بدون یخ و خنک نشده"},
                    ],
                },
                {
                    "type": "choice",
                    "questionFa": "اگر کسی on the rocks بخواهد، چه می‌خواهد؟",
                    "explainFa": "rocks یعنی تکه‌های یخ؛ پس نوشیدنی با یخ می‌آید.",
                    "options": [
                        {"id": "o-1", "text": "نوشیدنی با یخ"},
                        {"id": "o-2", "text": "نوشیدنی بدون یخ"},
                        {"id": "o-3", "text": "نوشیدنی گرم"},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "خطِ We were sipping whiskey neat رو ببین. "
                "neat برای نوشیدنی یه معنی خیلی خاص داره: بدون یخ، بدون آب، بدون هیچ مخلوطی. "
                "فقط نوشیدنی خالی توی لیوان. "
                "پس sipping whiskey neat یعنی آروم آروم ویسکیِ خالی می‌نوشیدن. "
                "حالا سه اصطلاحِ مهمِ بار رو با هم یاد بگیر، چون هر سه هر روز شنیده می‌شن. "
                "neat یعنی بدون یخ. on the rocks یعنی با یخ. straight up هم تقریباً همون neat هست، با یه تفاوت ریز دربارهٔ سرد شدن. "
                "پس اگه یه روز توی کافه یا بار بودی و گارسون پرسید How would you like it، می‌تونی بگی Neat, please. "
                "یا اگه یخ می‌خوای بگو On the rocks, please. "
                "مثال‌های تازه: I'll have a whiskey, neat یعنی یه ویسکی بدون یخ می‌خوام. "
                "یا Same for me, but on the rocks یعنی برای من هم همون، ولی با یخ. "
                "دقت کن neat یه معنی دیگه هم داره: مرتب و تمیز. "
                "Your room is very neat یعنی اتاقت خیلی مرتبه. "
                "این دو معنی از یه ریشه‌اند: چیزی که خالص و بدون اضافاته. "
                "پس چرا این نکته توی آهنگ مهمه؟ چون همین neat بودن، تصویرِ یه زندگیِ خیلی تمیز و مرتب و شاید خالی رو می‌سازه. "
                "ویسکیِ خالی، توی طبقهٔ بالا، با یه آدمِ دور. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که neat رو با cold قاطی می‌کنن. "
                "نوشیدنیِ سرد یخ داره، ولی neat دقیقاً بدون یخه. "
                "جمع‌بندی: neat یعنی بدون یخ، on the rocks یعنی با یخ، و این دو تا در سفارش دادن خیلی به کار می‌آیند."
            ),
        },
    ],
}
