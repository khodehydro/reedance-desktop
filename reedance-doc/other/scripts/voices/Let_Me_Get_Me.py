# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Let Me Get Me (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "I won't let me get me — سه بار «من» در یک جمله",
            "focus": "meaning",
            "lineIds": ["line-11", "line-12", "line-13"],
            "noteFa": "در این جمله دو تا me هست و هر کدام کارِ خودش را دارد: me اول مفعولِ let است و me دوم کسی است که get me به او آسیب می‌زند. یعنی نمی‌گذارم خودم خودم را زمین بزنم. همین بازی با تکرار، پیامِ خودداری از خودتخریبی را می‌سازد.",
            "examples": [
                {"text": "I won't let me ruin this for myself.", "meaningFa": "نمی‌گذارم خودم این را برای خودم خراب کنم."},
                {"text": "Don't let yourself get in your own way.", "meaningFa": "نگذار خودت سدِ راه خودت شوی."},
            ],
            "links": {"lexemeIds": ["en:let", "en:get", "en:down"], "idiomIds": ["down"], "grammarIds": ["self-reference", "let-rest"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در «I won't let me get me» مفعولِ let کدام است؟",
                    "explainFa": "me اول مفعولِ let است؛ me دوم مفعولِ get me.",
                    "options": [
                        {"id": "o-1", "text": "me اول"},
                        {"id": "o-2", "text": "me دوم"},
                        {"id": "o-3", "text": "I آغاز جمله"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "آیا get me در این خط به معنی «مرا گرفتن» است؟",
                    "explainFa": "get me یعنی به من آسیب زدن و زمینم زدن؛ نه گرفتنِ فیزیکی.",
                    "statement": "get me در این خط یعنی کسی دستم را بگیرد.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این خط رو با هم بشنو. I won't let me get me. "
                "اولین بار که می‌شنوی، شاید فکر کنی یه غلط گرامری داره، چون دو تا me پشت هم اومده. "
                "ولی نه، این جمله کاملاً درسته و دقیقاً همین تکرار، نکتهٔ اصلیه. "
                "بذار نقش‌ها رو جدا کنیم. let یعنی اجازه دادن. مفعولِ let اون me اوله. "
                "پس I won't let me یعنی اجازه نمی‌دم به خودم. "
                "و بعدش get me: یعنی خودم رو زمین بزنم، خودم رو خراب کنم. "
                "پس کل جمله یعنی نمی‌ذارم خودم، خودم رو زمین بزنم. "
                "اینجا get me به معنی گرفتن نیست؛ یعنی به من آسیب زدن. "
                "مثل get someone down که یعنی کسی رو دلسرد کردن. "
                "حالا چرا این جمله این‌قدر قشنگه؟ چون سه بار «من» رو کنار هم گذاشته تا بگه دشمنِ اصلی، خودِ آدمه. "
                "مثال‌های تازه: I won't let me ruin this for myself یعنی نمی‌ذارم خودم این رو برای خودم خراب کنم. "
                "یا Don't let yourself get in your own way یعنی نذار خودت سدِ راه خودت بشی. "
                "دقت کن در مثال دوم از yourself استفاده شده، چون جملهٔ امری با you هست. "
                "این نشون می‌ده همین ساختار با ضمیرهای مختلف کار می‌کنه: let me، let yourself، let him. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که فکر می‌کنن دو تا me اشتباهه و یکیش رو حذف می‌کنن. "
                "اون‌وقت جمله معنیِ اصلی رو از دست می‌ده. "
                "یه نکتهٔ ظریف: let اینجا با فعلِ ساده می‌آد، بدون to. "
                "پس نمی‌گیم let me to get me. "
                "و won't هم یعنی قصد ندارم، تصمیم گرفتم که این کار رو نکنم. "
                "پس این خط رو این‌طور بخون: نمی‌ذارم خودم، خودم رو زمین بزنم. "
                "جمع‌بندی: دو me دو نقش دارند، و get me یعنی آسیب زدن به خود، نه گرفتن."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "let my mind rest — let با مفعول و فعل ساده",
            "focus": "usage",
            "lineIds": ["line-9", "line-19"],
            "noteFa": "let + مفعول + فعل ساده یعنی اجازه دادن که چیزی کارِ خودش را بکند. I need to let my mind rest یعنی باید بگذارم ذهنم استراحت کند. به جای let می‌شود از allow to هم استفاده کرد، ولی ترتیب کلمات عوض می‌شود: allow my mind to rest.",
            "examples": [
                {"text": "Let the dough rest for ten minutes.", "meaningFa": "بگذار خمیر ده دقیقه استراحت کند."},
                {"text": "She allowed her mind to wander.", "meaningFa": "اجازه داد ذهنش آزاد بگردد."},
            ],
            "links": {"lexemeIds": ["en:let", "en:mind", "en:rest"], "grammarIds": ["let-rest", "no"], "sentenceIds": ["sentence-1"]},
            "checks": [
                {
                    "type": "blank",
                    "questionFa": "با let کاملش کن.",
                    "explainFa": "let + مفعول + فعل ساده، بدون to.",
                    "text": "Let your body ___.",
                    "answers": ["rest"],
                    "options": ["rest", "to rest", "resting"],
                },
                {
                    "type": "choice",
                    "questionFa": "کدام جمله با allow درست است؟",
                    "explainFa": "allow ساختار to می‌گیرد: allow my mind to rest.",
                    "options": [
                        {"id": "o-1", "text": "Allow your mind to rest."},
                        {"id": "o-2", "text": "Allow your mind rest."},
                        {"id": "o-3", "text": "Allow to your mind rest."},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "خطِ I need to let my mind rest رو ببین. "
                "let + مفعول + فعل ساده: let my mind rest. یعنی بگذار ذهنم استراحت کنه. "
                "دقت کن rest بعد از let بدون to می‌آد. "
                "این ساختار بیشتر از هر جای دیگه توی جمله‌های آرام‌سازی و اجازه دادن به کار می‌ره. "
                "مثلاً Let the dough rest for ten minutes یعنی بگذار خمیر ده دقیقه استراحت کنه. "
                "یا Let me think یعنی بگذار فکر کنم. "
                "یا Let your body rest یعنی بگذار بدنت استراحت کنه. "
                "همه بدون to. "
                "حالا یه نکتهٔ مهم: خیلی از فارسی‌زبان‌ها به جای let از allow استفاده می‌کنن، ولی ساختار allow فرق داره. "
                "allow + مفعول + to + فعل: allow my mind to rest. "
                "پس allow همیشه to می‌خواد، let هیچ‌وقت. "
                "مثال: She allowed her mind to wander یعنی اجازه داد ذهنش آزاد بگرده. "
                "اگه بگی She allowed her mind wander، غلطه. "
                "یه ساختار سوم هم هست: make + مفعول + فعل ساده. "
                "make یعنی مجبور کردن، let یعنی اجازه دادن. هر دو بدون to. "
                "پس Persian speakers که to رو جا می‌ندازن یا اضافه می‌کنن، معمولاً این دو تا رو قاطی می‌کنن. "
                "در آهنگ، let my mind rest یه درخواستِ آروم از خوده: باید بذارم ذهنم آروم بگیره. "
                "خط بعدی، While my body reflects، هم ادامهٔ همین استراحته. "
                "اشتباه رایج دوم: بعضی‌ها let رو با leave قاطی می‌کنن. "
                "leave یعنی ترک کردن یا گذاشتن، let یعنی اجازه دادن. "
                "پس این خط رو این‌طور بخون: باید بگذارم ذهنم استراحت کنه. "
                "جمع‌بندی: let + مفعول + فعل ساده بدون to، ولی allow همیشه to می‌گیرد."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "for once — «برای یک بار هم که شده»",
            "focus": "usage",
            "lineIds": ["line-8"],
            "noteFa": "for once یعنی این یک بار، برخلاف همیشه. بارِ عاطفی‌اش کمی گلایه یا آرزوست: برای یک بار هم که شده. با one time فرق دارد؛ one time فقط تعداد را می‌گوید و بارِ احساسی ندارد. در جملهٔ آهنگ با tryna و let a little happy in آمده است.",
            "examples": [
                {"text": "For once, can we not talk about work?", "meaningFa": "برای یک بار هم که شده، می‌شود دربارهٔ کار حرف نزنیم؟"},
                {"text": "I want to sleep in for once.", "meaningFa": "برای یک بار هم که شده می‌خواهم تا دیروقت بخوابم."},
            ],
            "links": {"lexemeIds": ["en:once", "en:little", "en:happy"], "idiomIds": ["one"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "for once چه باری به جمله می‌دهد؟",
                    "explainFa": "for once یعنی این یک بار، برخلاف همیشه، با بارِ گلایه یا آرزو.",
                    "options": [
                        {"id": "o-1", "text": "این یک بار، برخلاف همیشه"},
                        {"id": "o-2", "text": "فقط یک بار در تاریخ"},
                        {"id": "o-3", "text": "برای بار دوم"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "for once و one time دقیقاً یک بار عاطفی دارند؟",
                    "explainFa": "one time فقط تعداد را می‌گوید؛ بارِ عاطفی for once از آن است.",
                    "statement": "for once و one time از نظر بارِ عاطفی هیچ تفاوتی ندارند.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "خطِ Tryna let a little happy in for once رو ببین. "
                "for once سه کلمهٔ کوچیکه، ولی کلِ حسِ جمله رو عوض می‌کنه. "
                "معنی‌اش اینه: برای یه بار هم که شده، این یه بار، برخلاف همیشه. "
                "دقت کن یه گلایهٔ آروم توش هست. انگار تا حالا همیشه برعکسش بوده. "
                "مثال: For once, can we not talk about work یعنی برای یه بار هم که شده، می‌شه دربارهٔ کار حرف نزنیم؟ "
                "یا I want to sleep in for once یعنی برای یه بار هم که شده می‌خوام تا دیروقت بخوابم. "
                "ببین چقدر طبیعی‌ست؛ توی هر دو جمله یه آرزوی کوچیک هست که همیشه نشده. "
                "حالا فرقش با one time چیه؟ one time فقط تعداد رو می‌گه، بدون هیچ احساسی. "
                "مثلاً I've been there one time یعنی یه بار اونجا بودم. کاملاً خنثی. "
                "ولی for once یه بارِ عاطفی داره که one time نداره. "
                "یه ساختار دیگه هم نزدیکش هست: just this once. "
                "یعنی فقط همین یه بار. این یه کم مؤدبانه‌تره و بیشتر برای اجازه گرفتن به کار می‌ره. "
                "مثل Just this once, can I stay up late یعنی فقط همین یه بار، می‌تونم تا دیروقت بیدار بمونم؟ "
                "دقت کن for once معمولاً آخر جمله یا اول جمله می‌آد. "
                "وسط جمله هم می‌شه، ولی کمتر. "
                "توی این خط، for once آخر اومده و روی let a little happy in تأکید می‌کنه: برای یه بار هم که شده، یه کم شادی رو راه بده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که for once رو با at once قاطی می‌کنن. "
                "at once یعنی فوراً و یک‌جا. پس این دو تا کاملاً فرق دارن. "
                "جمع‌بندی: for once یعنی این یک بار برخلاف همیشه، با بارِ گلایه یا آرزو؛ one time فقط تعداد است."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "turn it inside-out — «از درون دگرگون کردن»",
            "focus": "meaning",
            "lineIds": ["line-14", "line-24"],
            "noteFa": "turn something inside-out یعنی چیزی را از درون به بیرون برگرداندن؛ برای لباس یعنی پشت‌ورو، و برای قلب و احساس یعنی از بنیاد دگرگون کردن. در این خط، قلبِ خسته را باید از درون تازه کرد، نه فقط ظاهرش را.",
            "examples": [
                {"text": "Turn the sweater inside-out before washing.", "meaningFa": "قبل از شستن، پلیور را پشت‌ورو کن."},
                {"text": "That trip turned my life inside-out.", "meaningFa": "آن سفر زندگی‌ام را از بنیاد دگرگون کرد."},
            ],
            "links": {"lexemeIds": ["en:turn", "en:heart", "en:tired"], "idiomIds": ["heart"], "grammarIds": ["transform"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در «turn your heart inside-out» منظور چیست؟",
                    "explainFa": "اینجا از لباس به احساس منتقل شده: از بنیاد دگرگون کردن.",
                    "options": [
                        {"id": "o-1", "text": "از درون دگرگون کردن"},
                        {"id": "o-2", "text": "قلب را پشت‌ورو شستن"},
                        {"id": "o-3", "text": "قلب را پنهان کردن"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "این عبارت فقط برای لباس به کار می‌رود؟",
                    "explainFa": "برای زندگی، احساس و برنامه هم به کار می‌رود: از بنیاد دگرگون کردن.",
                    "statement": "عبارت turn inside-out فقط دربارهٔ لباس کاربرد دارد.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "خطِ Take that tired heart and go and turn it inside-out رو ببین. "
                "inside-out یعنی چیزی که درونش بیرون آمده. "
                "برای لباس، معنی‌اش خیلی مشخصه: پشت‌ورو. "
                "پس Turn the sweater inside-out before washing یعنی قبل از شستن، پلیور رو پشت‌ورو کن. "
                "ولی اینجا دربارهٔ قلب و احساسه. "
                "پس معنی تحت‌اللفظی جواب نمی‌ده. "
                "turn your heart inside-out یعنی قلبت رو از درون دگرگون کن؛ چیزی رو که توی خودت پنهان کردی بیرون بریز. "
                "اینجا قلبِ خسته رو باید از بنیاد تازه کرد، نه فقط ظاهرش رو. "
                "مثال‌های تازه: That trip turned my life inside-out یعنی اون سفر زندگی‌ام رو از بنیاد دگرگون کرد. "
                "یا The news turned our plans inside-out یعنی اون خبر همهٔ برنامه‌هامون رو به هم ریخت. "
                "ببین که در هر دو مثال، معنی از «پشت‌ورو» به «دگرگونیِ کامل» رفته. "
                "این یکی از رایج‌ترین راه‌های استعاره در انگلیسیه: از یه تصویرِ فیزیکی شروع می‌کنه و بعد به احساس می‌رسه. "
                "دقت کن این عبارت با inside out و خط تیره هم نوشته می‌شه. "
                "وقتی صفته، خط تیره می‌گیره: inside-out sweater. "
                "وقتی قیده، معمولاً با فاصله: turn it inside out. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که فکر می‌کنن inside-out یعنی «بیرون از خانه» یا «بیرون رفتن». "
                "نه، اون میشه out یا outside. "
                "inside-out کاملاً برعکسِ معموله: درون بیرون آمده. "
                "یه نکتهٔ ظریف: توی این آهنگ، turn it inside-out یه دستوره، مثل یه تمرین. "
                "قلبِ خسته رو بردار و از درون بازسازی کن. "
                "پس این خط رو این‌طور بخون: اون قلبِ خسته رو بردار و از بنیاد دگرگونش کن. "
                "جمع‌بندی: inside-out یعنی درون‌بیرون‌شده، و برای قلب یعنی دگرگونیِ کامل از درون."
            ),
        },
    ],
}
