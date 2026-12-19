# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Look At Her Now (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "dodge a bullet — جاخالی دادن از یک بلای بزرگ",
            "focus": "meaning",
            "lineIds": ["line-10", "line-11"],
            "noteFa": "dodge a bullet یعنی از یک خطر یا رابطهٔ بد، به‌موقع، جان سالم به در بردن. bullet استعاره است؛ کسی واقعاً تیر نخورده. در این آهنگ معنی‌اش این است: از یک جداییِ دردناک، در واقع نجات پیدا کرد.",
            "examples": [
                {"text": "You dodged a bullet when that job fell through.", "meaningFa": "وقتی آن کار منتفی شد، در واقع از یک بلای بزرگ جستن."},
                {"text": "She feels like she dodged a bullet.", "meaningFa": "حس می‌کند از یک خطر جدی نجات پیدا کرده."},
            ],
            "links": {"lexemeIds": ["en:dodge", "en:bullet", "en:glad"], "idiomIds": ["bullet-avoided"], "grammarIds": ["dodge-bullet", "glad-that"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "dodge a bullet چه حسی را می‌رساند؟",
                    "explainFa": "استعاره است: از یک خطر یا رابطهٔ بد، به‌موقع، جان سالم بردن.",
                    "options": [
                        {"id": "o-1", "text": "از یک خطر جدی جان سالم بردن"},
                        {"id": "o-2", "text": "تیر خوردن و زخمی شدن"},
                        {"id": "o-3", "text": "به کسی شلیک کردن"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این آهنگ، خواننده از جدایی ناراضی است؟",
                    "explainFa": "برعکس: glad she dodged a bullet، خوشحال است که نجات پیدا کرد.",
                    "statement": "خواننده حسرت می‌خورد که رابطه تمام شد.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این دو خط رو با هم ببین. Of course she was sad. But now she's glad she dodged a bullet. "
                "dodge یعنی جاخالی دادن، و bullet یعنی گلوله. "
                "ولی هیچ تیری اینجا شلیک نشده. این یه استعاره‌ست. "
                "dodge a bullet یعنی از یه خطرِ بزرگ، به‌موقع، جان سالم به در بردن. "
                "و توی این آهنگ، اون خطر همون رابطه‌ست. "
                "پس معنی خط اینه: البته که غمگین بود، ولی حالا خوشحاله که از یه بلای بزرگ جست. "
                "دقت کن what این جمله می‌گه: غم و خوشحالی با هم هستن. "
                "این خیلی مهمه، چون یه درسِ اشتباه رایج اینه که آدم‌ها فکر می‌کنن بعد از جدایی باید فوراً خوشحال باشن. "
                "اینجا خواننده اول می‌گه sad، بعد می‌گه glad. هر دو واقعی‌ان. "
                "مثال‌های تازه: You dodged a bullet when that job fell through یعنی وقتی اون کار منتفی شد، در واقع از یه بلای بزرگ جستی. "
                "یا She feels like she dodged a bullet یعنی حس می‌کنه از یه خطرِ جدی نجات پیدا کرده. "
                "دقت کن این اصطلاح همیشه دربارهٔ آینده یا گذشته‌ست، نه الان. یعنی کاری که نکردی و خوب شد که نکردی. "
                "مثلاً اگه یه قرارداد رو امضا نکردی و بعد فهمیدی طرف کلاهبردار بوده، می‌گی I dodged a bullet. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که این عبارت رو با «تیر خوردن» ترجمه می‌کنن. "
                "دقیقاً برعکسشه: تیر نخوردی و جاخالی دادی. "
                "یه نکتهٔ ظریف: dodged a bullet معمولاً با glad یا lucky می‌آد. "
                "پس glad she dodged a bullet یعنی خوشحاله که جاخالی داد. "
                "جمع‌بندی: dodge a bullet یعنی از خطرِ بزرگ به‌موقع جستن، و اینجا جدایی همان خطر بوده است."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "Shiny 'til it wasn't — حذفِ هوشمندانه در پایان جمله",
            "focus": "colloquial",
            "lineIds": ["line-4", "line-5"],
            "noteFa": "در «Shiny 'til it wasn't» و «Feels good 'til it doesn't»، بعد از 'til هیچ چیز تکرار نمی‌شود؛ فعلِ قبل با نفی برمی‌گردد. این حذف در گفتار و آهنگ رایج است: تا اینکه دیگر نبود، تا اینکه دیگر خوب نبود. برای همین این دو خط کوتاه، به‌سرعت تغییر حال را می‌گویند.",
            "examples": [
                {"text": "It was fun 'til it wasn't.", "meaningFa": "خوش بود تا وقتی که دیگر نبود."},
                {"text": "Everything was fine 'til it wasn't.", "meaningFa": "همه‌چیز خوب بود تا وقتی که دیگر نبود."},
            ],
            "links": {"lexemeIds": ["en:until", "en:shiny", "en:feel"], "grammarIds": ["until-ellipsis", "shiny-fragment"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "در «'til it wasn't»، چه چیزی حذف شده؟",
                    "explainFa": "فعلِ قبل تکرار نمی‌شود؛ با نفی برمی‌گردد: until it wasn't shiny.",
                    "options": [
                        {"id": "o-1", "text": "تکرارِ صفت و فعلِ قبل، که با نفی فهمیده می‌شود"},
                        {"id": "o-2", "text": "فاعلِ جمله"},
                        {"id": "o-3", "text": "حرف اضافهٔ til"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین الگو را کامل کن.",
                    "explainFa": "با isn't، فعلِ قبل با نفی فهمیده می‌شود.",
                    "text": "It was easy 'til it ___.",
                    "answers": ["wasn't"],
                    "options": ["wasn't", "was", "isn't"],
                },
            ],
            "scriptFa": (
                "دو خط کوتاه از این آهنگ رو ببین. Shiny 'til it wasn't. Feels good 'til it doesn't. "
                "هر دو خط از نظر گرامری ناقص به نظر می‌رسن، ولی در واقع یه حذفِ خیلی هوشمندانه دارن. "
                "خط اول یعنی: shiny until it wasn't shiny. "
                "خط دوم یعنی: it feels good until it doesn't feel good. "
                "یعنی بعد از 'til، انگلیسی‌زبان فعل و صفتِ قبل رو تکرار نمی‌کنه؛ فقط با نفی برش می‌گردونه. "
                "این حذف توی گفتار و آهنگ خیلی رایجه، چون سرعت جمله رو بالا می‌بره و ضربهٔ پایانی رو تیزتر می‌کنه. "
                "دقت کن اینجا 'til با یک آپاستروف نوشته شده؛ همون until هست، فقط کوتاه و خودمونی. "
                "مثال‌های تازه: It was fun 'til it wasn't یعنی خوش بود تا وقتی که دیگه نبود. "
                "یا Everything was fine 'til it wasn't یعنی همه‌چیز خوب بود تا وقتی دیگه نبود. "
                "ببین چقدر این الگو توی مکالمه به کار می‌آد. انگار یه تغییرِ ناگهانی رو با یه جملهٔ کوتاه ثبت می‌کنی. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که این جمله‌ها رو ناقص می‌بینن و می‌خوان کاملشون کنن. "
                "کامل کردنش غلط نیست، ولی حسِ جمله از بین می‌ره. اون ضربهٔ کوتاهِ آخرش می‌پره. "
                "یه نکتهٔ ظریف: توی خط دوم، فعل feels حالِ ساده‌ست، نه is. "
                "پس 'til it doesn't، نه 'til it isn't. فعلِ کمکی همون فعلِ جملهٔ اوله. "
                "پس اگه جمله با was شروع شده، 'til it wasn't. اگه با feels شروع شده، 'til it doesn't. "
                "جمع‌بندی: بعد از 'til فعل با نفی و بدون تکرار می‌آید و همین کوتاهی، تغییر ناگهانی حال را می‌سازد."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "soak up the tears — مایع و عاطفه در یک فعل",
            "focus": "usage",
            "lineIds": ["line-12", "line-33"],
            "noteFa": "soak up یعنی مایعی را جذب کردن. با tears و غم، معنی استعاری می‌گیرد: اشک‌ها را جذب کردن تا خشک شوند، یعنی کم‌کم از غم گذشتن. همین فعل با sunshine یا information هم می‌آید و همیشه یعنی چیزی را کاملاً جذب کردن.",
            "examples": [
                {"text": "Use a towel to soak up the water.", "meaningFa": "با حوله آب را جذب کن."},
                {"text": "We soaked up the sun all afternoon.", "meaningFa": "تمام بعدازظهر آفتاب گرفتیم."},
            ],
            "links": {"lexemeIds": ["en:soak", "en:tear", "en:year"], "idiomIds": ["soak-grief"], "grammarIds": ["take-time", "soak-tears"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "soak up در این خط یعنی چه؟",
                    "explainFa": "از جذبِ مایع به جذبِ غم رسیده: کم‌کم از اشک و غم گذشتن.",
                    "options": [
                        {"id": "o-1", "text": "کم‌کم از غم و اشک گذشتن"},
                        {"id": "o-2", "text": "اشک ریختن"},
                        {"id": "o-3", "text": "اشک‌ها را پاک کردن با دستمال"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با معنای واقعیِ soak up کامل کن.",
                    "explainFa": "soak up یعنی جذب کردن مایع؛ حوله آب را جذب می‌کند.",
                    "text": "Use a towel to soak ___ the water.",
                    "answers": ["up"],
                    "options": ["up", "in", "out"],
                },
            ],
            "scriptFa": (
                "خطِ Took a few years to soak up the tears رو ببین. "
                "soak up یعنی مایعی رو جذب کردن. "
                "مثل حوله‌ای که آب رو جذب می‌کنه: Use a towel to soak up the water. "
                "ولی اینجا با tears اومده. "
                "پس معنی تحت‌اللفظی می‌شه «اشک‌ها رو جذب کردن»، که عجیبه. "
                "معنی واقعی اینه: اون‌قدر گریه کرد و گذشت که اشک‌ها خشک شد. "
                "یعنی کم‌کم از غم عبور کردن. "
                "و took a few years هم به همین اشاره داره: چند سال طول کشید. "
                "پس کل خط یعنی: چند سال طول کشید تا اشک‌ها خشک بشن و از غم بگذره. "
                "مثال‌های تازه: We soaked up the sun all afternoon یعنی تمام بعدازظهر آفتاب گرفتیم. "
                "یا I soaked up every word of that lecture یعنی هر کلمهٔ اون سخنرانی رو جذب کردم. "
                "ببین که soak up هم برای مایع، هم برای نور، هم برای اطلاعات به کار می‌ره. "
                "در همه‌شون یه معنی مشترک هست: چیزی رو کامل به خودت کشیدن. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که soak up رو با dry up قاطی می‌کنن. "
                "dry up یعنی خودش خشک شدن، ولی soak up یعنی جذب کردن. "
                "اینجا اشک‌ها جذب می‌شن، نه اینکه فقط خشک بشن. "
                "یه نکتهٔ ظریف: soak به تنهایی یعنی خیس خوردن. "
                "I soaked in the bath یعنی توی وان خیس خوردم. "
                "ولی soak up همیشه با یه چیزِ جذب‌شدنی می‌آد. "
                "توی این آهنگ، این عبارت یه تصویرِ آروم می‌سازه: اشک‌ها مثل آب روی حوله، کم‌کم کشیده می‌شن و تموم می‌شن. "
                "جمع‌بندی: soak up یعنی جذب کردن، و با tears یعنی کم‌کم از غم گذشتن."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "on the up — رو به بالا، در گفتار",
            "focus": "colloquial",
            "lineIds": ["line-53"],
            "noteFa": "on the up یعنی رو به بهبود، در حال بهتر شدن. this idiom بیشتر در گفتار بریتانیایی و در متن‌های ورزشی و اقتصادی می‌آید؛ در جملهٔ آهنگ با from the way down ترکیب شده تا مسیرِ کاملِ افت و بازگشت را نشان دهد.",
            "examples": [
                {"text": "Her business is on the up.", "meaningFa": "کارش رو به بهبود است."},
                {"text": "He's been on the up since last year.", "meaningFa": "از سال گذشته رو به بالا بوده."},
            ],
            "links": {"lexemeIds": ["en:up", "en:down", "en:way"], "idiomIds": ["upward"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "on the up یعنی چه؟",
                    "explainFa": "on the up یعنی رو به بهبود و در حال بهتر شدن.",
                    "options": [
                        {"id": "o-1", "text": "رو به بهبود"},
                        {"id": "o-2", "text": "در اوجِ بدبختی"},
                        {"id": "o-3", "text": "بالا رفتن از پله"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این آهنگ، on the up با افت گذشته مقایسه می‌شود؟",
                    "explainFa": "بله: on the up from the way down، یعنی از افت به سمت بالا.",
                    "statement": "خط «On the up from the way down» مسیرِ افت و بازگشت را با هم نشان می‌دهد.",
                    "answer": True,
                },
            ],
            "scriptFa": (
                "خطِ On the up from the way down رو ببین. "
                "on the up یه اصطلاحِ گفتاریه و معنی‌اش اینه: رو به بهبود، در حال بهتر شدن. "
                "دقت کن up اینجا به معنیِ بالا رفتنِ فیزیکی نیست. "
                "مثل این جمله: Her business is on the up یعنی کارش رو به بهبوده. "
                "یا He's been on the up since last year یعنی از سال گذشته رو به بالا بوده. "
                "این اصطلاح بیشتر در گفتار بریتانیایی و در متن‌های ورزشی و اقتصادی دیده می‌شه. "
                "توی آمریکایی، on the rise یا on the mend رو بیشتر می‌شنوی. "
                "ولی معنی همه یکی‌ست: از یه وضع بد داره بهتر می‌شه. "
                "حالا چرا این خط قشنگه؟ چون on the up from the way down. "
                "یعنی از همون پایین‌ترین نقطه، داره می‌ره بالا. "
                "این ترکیب، مسیرِ کامل رو نشون می‌ده: اول افت، بعد بازگشت. "
                "مثال سوم: The team is on the up after a bad season یعنی تیم بعد از یه فصلِ بد رو به بهبوده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که on the up رو با on top قاطی می‌کنن. "
                "on top یعنی در اوج و بهترین، ولی on the up یعنی در مسیرِ بهتر شدن. "
                "فرقش مهمه: یکی نتیجه‌ست، یکی حرکته. "
                "یه نکتهٔ ظریف: way down یعنی خیلی پایین، ته دره. "
                "پس from the way down یعنی از همون ته. "
                "و همین که خواننده می‌گه on the up، یعنی هنوز بالای قله نیست، ولی مسیرش درسته. "
                "جمع‌بندی: on the up یعنی رو به بهبود، و این خط مسیرِ افت و بازگشت را در سه کلمه می‌گوید."
            ),
        },
    ],
}
