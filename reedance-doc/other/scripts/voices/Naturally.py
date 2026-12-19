# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Naturally (Selena Gomez & The Scene)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "naturally و natural — قید و صفت در یک خط",
            "focus": "mistake",
            "lineIds": ["line-2", "line-20"],
            "noteFa": "naturally قید است و فعل را توصیف می‌کند: it comes naturally. natural صفت است و پیش از اسم می‌آید یا بعد از فعل be: a natural smile، it's natural. فارسی‌زبان‌ها اغلب این دو را یکی می‌گیرند و در جای هم به کار می‌برند.",
            "examples": [
                {"text": "She sings naturally.", "meaningFa": "او به‌طور طبیعی می‌خواند."},
                {"text": "This is a natural smile.", "meaningFa": "این یک لبخند طبیعی است."},
            ],
            "links": {"lexemeIds": ["en:naturally", "en:intuitive"], "grammarIds": ["adverb-adjective"]},
            "checks": [
                {
                    "type": "blank",
                    "questionFa": "کدام شکل در جای قید درست است؟",
                    "explainFa": "قیدِ نحوهٔ فعل naturally است؛ natural صفت است.",
                    "text": "It comes ___ to her.",
                    "answers": ["naturally"],
                    "options": ["naturally", "natural", "nature"],
                },
                {
                    "type": "choice",
                    "questionFa": "کدام جمله صفت را درست به کار برده؟",
                    "explainFa": "natural صفت است و پیش از اسم می‌آید: a natural smile.",
                    "options": [
                        {"id": "o-1", "text": "She has a natural smile."},
                        {"id": "o-2", "text": "She has a naturally smile."},
                        {"id": "o-3", "text": "She has a smile natural."},
                    ],
                    "correctId": "o-1",
                },
            ],
            "scriptFa": (
                "خطِ It's all your own and I can tell it comes naturally رو ببین. "
                "کلمهٔ naturally اینجا قیده. "
                "قید یعنی چیزی که فعل رو توصیف می‌کنه: come چطور اتفاق می‌افته؟ naturally، یعنی خودبه‌خود و بی‌زحمت. "
                "ولی صفتش natural هست و جای کاملاً متفاوتی می‌نشینه. "
                "natural قبل از اسم می‌آد یا بعد از فعل be: a natural smile یا it's natural. "
                "مثال‌های تازه: She sings naturally یعنی به‌طور طبیعی می‌خونه. "
                "و This is a natural smile یعنی این یه لبخندِ طبیعیه. "
                "ببین که در اولی naturally بعد از فعله و در دومی natural قبل از اسم. "
                "دقت کن یه صفتِ دیگه هم توی همین آهنگ هست: intuitive. "
                "It's intuitive, you don't have to try. "
                "intuitive صفته، پس نمی‌گیم it comes intuitive. اگه بخوای قید بسازی، می‌شه intuitively، ولی خیلی کم به کار می‌ره. "
                "این خودش یه درس مهمه: بعضی صفت‌ها قیدِ رایج ندارن و به جاشون عبارتِ دیگه‌ای می‌نشینه. "
                "اشتباه رایج فارسی‌زبان‌ها این مخصوصاً توی کلمه‌های -ly شدیده. "
                "چون فارسی یه صفت داره و هم قید هم صفت رو با اون می‌سازه: «طبیعی». "
                "ولی انگلیسی دو تا کلمه داره و جای هرکدوم ثابته. "
                "پس یاد بگیر: بعد از فعل، naturally. قبل از اسم یا بعد از be، natural. "
                "یه نکتهٔ ظریف: naturally یه معنی دوم هم داره: طبعاً، بدیهیه. "
                "مثل Naturally, I said yes یعنی طبعاً گفتم بله. "
                "اینجا naturally اول جمله می‌آد و نظرِ گوینده رو می‌گه. "
                "پس این خط رو این‌طور بخون: مالِ خودِ توئه و می‌فهمم که خودبه‌خود می‌آد. "
                "جمع‌بندی: naturally قید است و فعل را توصیف می‌کند، و natural صفت است و پیش از اسم می‌آید."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "You are the thunder and I am the lightning — دو نیمهٔ یک نیرو",
            "focus": "meaning",
            "lineIds": ["line-10", "line-24"],
            "noteFa": "thunder و lightning با هم یک پدیده‌اند: یکی صدا، یکی نور. خواننده خودش را lightning می‌گذارد، یعنی نور و جرقه، و طرف مقابل را thunder، یعنی صدا و قدرت. پس منظور این نیست که یکی بهتر است؛ یعنی دو نفر مکمل هم‌اند.",
            "examples": [
                {"text": "We're like thunder and lightning.", "meaningFa": "ما مثل رعد و برقیم؛ مکمل و پرسروصدا."},
                {"text": "She's the lightning, he's the thunder.", "meaningFa": "او جرقه است و او رعد."},
            ],
            "links": {"lexemeIds": ["en:thunder", "en:lightning", "en:force"], "idiomIds": ["thunder-lightning"], "grammarIds": ["be-linking", "meaning-metaphors"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "thunder و lightning چه رابطه‌ای دارند؟",
                    "explainFa": "هر دو یک پدیده‌اند: یکی صدا و یکی نور؛ مکمل هم.",
                    "options": [
                        {"id": "o-1", "text": "دو نیمهٔ یک پدیده و مکمل هم"},
                        {"id": "o-2", "text": "دو چیزِ کاملاً بی‌ربط"},
                        {"id": "o-3", "text": "دو دشمن در طبیعت"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در این خط، خواننده خودش را thunder می‌داند؟",
                    "explainFa": "نه: You are the thunder and I am the lightning؛ او lightning است.",
                    "statement": "خواننده خودش را thunder معرفی می‌کند.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این خط رو بشنو. You are the thunder and I am the lightning. "
                "thunder یعنی رعد، یعنی صدا. lightning یعنی برق، یعنی نور. "
                "و نکته اینجاست: این دو تا یه پدیدهٔ واحدن. یکی صدا، یکی نور؛ همیشه با هم میان. "
                "پس خواننده نمی‌گه یکی بهتره. داره می‌گه ما دو نیمهٔ یک نیروییم. "
                "و دقت کن تقسیم کار چیه: طرف مقابل thunder، یعنی قدرت و صدا. خودش lightning، یعنی جرقه و نور. "
                "پس اون کسی‌ست که فضا رو پر می‌کنه، و خواننده کسی‌ست که همه‌چیز رو روشن می‌کنه. "
                "مثال‌های تازه: We're like thunder and lightning یعنی ما مثل رعد و برقیم؛ مکمل و پرسروصدا. "
                "یا She's the lightning, he's the thunder یعنی اون جرقه‌ست و اون رعد. "
                "دقت کن lightning همیشه بدون s و غیرقابل‌شمارشه. "
                "پس نمی‌گیم a lightning. می‌گیم lightning یا a flash of lightning. "
                "thunder هم همین‌طور: a clap of thunder، نه a thunder. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که thunder رو «رعد و برق» ترجمه می‌کنن و بعد lightning رو هم همون می‌گیرن. "
                "در فارسی یه ترکیب داریم، در انگلیسی دو کلمهٔ جدا. "
                "پس اگه می‌خوای پدیدهٔ کامل رو بگی، thunder and lightning. "
                "یه نکتهٔ ظریف: توی همین آهنگ، تصویرِ بعدی هم همونه: When we collide, sparks fly. "
                "جرقه هم مالِ برقه. پس کلِ بند یه میدانِ نیرو می‌سازه. "
                "و force of nature هم که قبلاً اومده، همون فکره: یه نیروی طبیعی و مهارنشدنی. "
                "جمع‌بندی: thunder و lightning دو نیمهٔ یک نیرو هستند و خواننده خودش را نور و جرقه می‌داند."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "don't have to try — لازم نیست، نه ممنوع است",
            "focus": "mistake",
            "lineIds": ["line-4", "line-5"],
            "noteFa": "don't have to یعنی لازم نیست؛ mustn't یعنی ممنوع است. در «you don't have to try» یعنی زور زدن لازم نیست، نه اینکه تلاش ممنوع باشد. این تفاوت در فارسی هر دو با «نباید» گفته می‌شود و همین، منبع اشتباه است.",
            "examples": [
                {"text": "You don't have to bring anything.", "meaningFa": "لازم نیست چیزی بیاوری."},
                {"text": "You mustn't tell anyone.", "meaningFa": "نباید به کسی بگویی."},
            ],
            "links": {"lexemeIds": ["en:try", "en:mean", "en:intuitive"], "sentenceIds": ["no-need-to-try"], "grammarIds": ["no-obligation"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "don't have to چه معنایی دارد؟",
                    "explainFa": "don't have to یعنی لازم نیست؛ mustn't یعنی ممنوع است.",
                    "options": [
                        {"id": "o-1", "text": "لازم نیست"},
                        {"id": "o-2", "text": "ممنوع است"},
                        {"id": "o-3", "text": "حتماً باید"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "برای «لازم نیست چیزی بیاوری» کامل کن.",
                    "explainFa": "برای رفعِ اجبار از don't have to استفاده می‌کنیم.",
                    "text": "You don't ___ to bring anything.",
                    "answers": ["have"],
                    "options": ["have", "must", "need"],
                },
            ],
            "scriptFa": (
                "خطِ You follow what you feel inside, it's intuitive, you don't have to try رو ببین. "
                "don't have to یه نکتهٔ خیلی مهم داره که تقریباً همه اولش اشتباه می‌کنن. "
                "معنی‌اش اینه: لازم نیست. نه اینکه ممنوعه. "
                "پس you don't have to try یعنی لازم نیست زور بزنی، نه اینکه تلاش کردن ممنوعه. "
                "این تفاوت با mustn't خیلی مهمه. "
                "mustn't یعنی نباید، ممنوع است. "
                "مثال‌های تازه: You don't have to bring anything یعنی لازم نیست چیزی بیاری. "
                "و You mustn't tell anyone یعنی نباید به کسی بگی. "
                "ببین که جملة اول هیچ خطری نداره، ولی جملهٔ دوم یه ممنوعیتِ جدیه. "
                "در فارسی هر دو رو با «نباید» می‌گیم و همین باعث می‌شه قاطی بشن. "
                "پس یه راه ساده: اگه می‌خوای بگی اجبار نیست، don't have to. اگه می‌خوای بگی ممنوعه، mustn't. "
                "یه ساختار سوم هم هست که خیلی رایجه: don't need to. "
                "You don't need to worry یعنی لازم نیست نگران باشی. "
                "این با don't have to تقریباً یکی‌ست و توی گفتار بیشتر شنیده می‌شه. "
                "دقت کن needn't هم هست، ولی خیلی رسمیه و در آمریکایی کمتر به کار می‌ره. "
                "حالا چرا این خط قشنگه؟ چون جمله داره می‌گه عشق و طبیعی بودن، زور نمی‌خواد. "
                "و یه نکتهٔ ریز: have to خودش یعنی مجبور بودن. پس don't have to دقیقاً یعنی مجبور نیستی. "
                "همین کلمهٔ have، توی mustn't هیچ جایی نداره؛ برای همین دو تا ساختار اصلاً به هم شبیه نیستن. "
                "و همین «لازم نیست زور بزنی» با کلِ پیامِ آهنگ جور درمی‌آد. "
                "جمع‌بندی: don't have to یعنی لازم نیست و mustn't یعنی ممنوع؛ در این خط، زور زدن لازم نیست."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "it's meant to be — تقدیر در یک عبارت",
            "focus": "meaning",
            "lineIds": ["line-13"],
            "noteFa": "be meant to be یعنی قرار و تقدیر بر این بوده که اتفاق بیفتد؛ برای رابطه یعنی «قسمت بوده». meant اسم مفعولِ mean است، پس معنایش «قرار شده» است، نه «معنی شده». همین ساختار با meant to do هم می‌آید و آنجا معنی «قرار است» می‌دهد.",
            "examples": [
                {"text": "Maybe it's just meant to be.", "meaningFa": "شاید واقعاً قسمت است."},
                {"text": "This button is meant to open the door.", "meaningFa": "این دکمه قرار است در را باز کند."},
            ],
            "links": {"lexemeIds": ["en:mean", "en:everything"], "idiomIds": ["meant-to-be"], "grammarIds": ["be-meant-to-be", "infinitive-choose"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "it's meant to be دربارهٔ رابطه یعنی چه؟",
                    "explainFa": "یعنی قرار و تقدیر بر این بوده؛ قسمت بوده.",
                    "options": [
                        {"id": "o-1", "text": "قسمت بوده و مقدر شده"},
                        {"id": "o-2", "text": "معنی‌اش مشخص نیست"},
                        {"id": "o-3", "text": "به‌زودی تمام می‌شود"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با معنای «قرار است» کامل کن.",
                    "explainFa": "be meant to + فعل: قرار است.",
                    "text": "This button is meant ___ open the door.",
                    "answers": ["to"],
                    "options": ["to", "for", "that"],
                },
            ],
            "scriptFa": (
                "خطِ When you know it's meant to be رو ببین. "
                "meant شکلِ گذشته و اسم مفعولِ mean هست، ولی معنی‌اش اینجا «معنی شده» نیست. "
                "be meant to be یه اصطلاحه و معنی‌اش اینه: قرار و تقدیر بر این بوده که اتفاق بیفته. "
                "برای رابطه، دقیقاً معنیِ «قسمت بوده» می‌ده. "
                "پس it's meant to be یعنی قراره باشه، قسمت شده. "
                "دقت کن همین meant یه ساختار دیگه هم داره: be meant to + فعل. "
                "اینجا معنی‌اش «قرار است که» هست، یعنی کارِ اصلیِ چیزی. "
                "مثال‌های تازه: Maybe it's just meant to be یعنی شاید واقعاً قسمت باشه. "
                "و This button is meant to open the door یعنی این دکمه قراره در رو باز کنه. "
                "ببین که در اولی meant to be خودش یه اصطلاحِ کاملِ، ولی در دومی meant to + فعل اومده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که meant to be رو کلمه به کلمه ترجمه می‌کنن: «معنی شده که باشد». "
                "این جمله در فارسی بی‌معنیه، ولی در انگلیسی کاملاً رایجه. "
                "پس یاد بگیر که meant دو معنی داره: یکی «قرار و تقدیر» و یکی «قرار است که». "
                "یه نکتهٔ ظریف: توی این آهنگ، meant to be با naturally هم‌خانواده‌ست. "
                "هر دو یه چیز رو می‌گن: این رابطه با زور ساخته نشده، خودبه‌خود اتفاق افتاده. "
                "و همین، حسِ آرامش و اطمینان رو می‌سازه. "
                "یه مثال سوم: They were meant for each other یعنی اونا برای هم ساخته شدن. "
                "اینجا meant for به جای meant to be اومده، ولی همون فکرِ تقدیر رو داره. "
                "جمع‌بندی: it's meant to be یعنی قسمت بوده، و be meant to + فعل یعنی قرار است که."
            ),
        },
    ],
}
