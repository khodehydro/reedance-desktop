# -*- coding: utf-8 -*-
"""ویس‌های مدرس برای Younger And Hotter Than Me (Selena Gomez)."""

VOICES = {
    "version": 1,
    "teacher": {"nameFa": "سارا", "gender": "woman"},
    "boxes": [
        {
            "id": "v-1",
            "titleFa": "not getting any younger — یک ساختارِ کامل برای سن",
            "focus": "usage",
            "lineIds": ["line-14", "line-15"],
            "noteFa": "not getting any younger یعنی دارد پیرتر می‌شود؛ در فارسی «جوان‌تر نمی‌شود». این ساختار همیشگی است و جزو عبارات ثابت حساب می‌شود. در خط بعد، But your girlfriends seem to با حذفِ get any younger آمده تا تکرارش نباشد.",
            "examples": [
                {"text": "Come on, we're not getting any younger.", "meaningFa": "بیا دیگه، ما داریم پیرتر می‌شویم."},
                {"text": "I'm not getting any younger, so I travel now.", "meaningFa": "هر روز پیرتر می‌شوم، پس الان سفر می‌کنم."},
            ],
            "links": {"lexemeIds": ["en:young", "en:get", "en:seem"], "idiomIds": ["age"], "grammarIds": ["comparison", "seem-to-ellipsis"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "not getting any younger یعنی چه؟",
                    "explainFa": "یعنی دارد پیرتر می‌شود؛ جوان‌تر نمی‌شود.",
                    "options": [
                        {"id": "o-1", "text": "دیگر جوان‌تر نمی‌شوم و دارم پیرتر می‌شوم"},
                        {"id": "o-2", "text": "همیشه جوان می‌مانم"},
                        {"id": "o-3", "text": "کسی مرا جوان نمی‌بیند"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "در خط بعد، فعل کامل تکرار شده است؟",
                    "explainFa": "نه: but your girlfriends seem to؛ ادامهٔ get any younger حذف شده.",
                    "statement": "در خط «But your girlfriends seem to»، فعلِ کامل دوباره نوشته شده است.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "این دو خط رو با هم ببین. We're not gettin' any younger. But your girlfriends seem to. "
                "عبارتِ not getting any younger یه ساختارِ ثابته و معنی‌اش اینه: دارم پیرتر می‌شم، دیگه جوان‌تر نمی‌شم. "
                "در فارسی دقیقاً همین رو می‌گیم: «جوان‌تر که نمی‌شیم». "
                "دقت کن get اینجا به معنی گرفتن نیست؛ با صفتِ مقایسه‌ای، معنیِ تغییر می‌ده. "
                "پس get younger یعنی جوان‌تر شدن، و با not یعنی دیگه جوان‌تر نمی‌شه. "
                "مثال‌های تازه: Come on, we're not getting any younger یعنی بیا دیگه، ما داریم پیرتر می‌شیم. "
                "یا I'm not getting any younger, so I travel now یعنی هر روز پیرتر می‌شم، پس الان سفر می‌کنم. "
                "حالا خط دوم چرا این‌قدر تیزه؟ "
                "چون می‌گه But your girlfriends seem to. "
                "یعنی دوست‌دخترهات به نظر می‌رسه که جوان‌تر می‌شن. "
                "و اینجا کلِ فعلِ get any younger حذف شده، چون از قبل معلومه. "
                "seem to اینجا همون نقشِ «به نظر می‌رسه» رو داره، و to آخر جمله منتظر یه فعلِ حذف‌شده‌ست. "
                "همین حذف، جمله رو کوتاه و طعنه‌آمیز می‌کنه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که این عبارت رو کلمه به کلمه ترجمه می‌کنن: «هیچ جوان‌تر نمی‌گیریم». "
                "این در فارسی بی‌معنیه. پس معنیِ کلی رو یاد بگیر. "
                "یه نکتهٔ ظریف: any اینجا یعنی «هیچ»، و با مقایسه‌ای می‌آد: not any younger، not any better. "
                "پس این ساختار رو می‌تونی با هر صفتِ مقایسه‌ای به کار ببری. "
                "جمع‌بندی: not getting any younger یعنی پیرتر شدن، و seem to در خط بعد با حذفِ فعل تکرار نمی‌شود."
            ),
        },
        {
            "id": "v-2",
            "titleFa": "Wish I never loved you — wish با گذشتهٔ ساده",
            "focus": "usage",
            "lineIds": ["line-13", "line-23"],
            "noteFa": "wish I never loved you یعنی کاش هیچ‌وقت عاشقت نمی‌شدم. بعد از wish فعل به گذشته می‌رود، حتی وقتی دربارهٔ گذشته حرف می‌زنیم. never جای not در این جمله می‌نشیند تا حسرت را کامل‌تر کند. همین الگو با wish I had … هم برای پشیمانی عمیق‌تر می‌آید.",
            "examples": [
                {"text": "I wish I never met him.", "meaningFa": "کاش هیچ‌وقت او را نمی‌شناختم."},
                {"text": "I wish I had listened.", "meaningFa": "کاش گوش داده بودم."},
            ],
            "links": {"lexemeIds": ["en:wish", "en:never", "en:love"], "grammarIds": ["wish", "wish-regret-prose"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "بعد از wish دربارهٔ گذشته کدام زمان می‌آید؟",
                    "explainFa": "بعد از wish فعل یک قدم به گذشته می‌رود: loved، met.",
                    "options": [
                        {"id": "o-1", "text": "گذشته: wish I never loved you"},
                        {"id": "o-2", "text": "حال: wish I never love you"},
                        {"id": "o-3", "text": "آینده: wish I will never love you"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "با همین الگو کامل کن.",
                    "explainFa": "بعد از wish فعل گذشته می‌آید: never met.",
                    "text": "I wish I never ___ him.",
                    "answers": ["met"],
                    "options": ["met", "meet", "meeting"],
                },
            ],
            "scriptFa": (
                "خطِ Wish I never loved you رو ببین. "
                "wish یعنی کاش، و اینجا جمله یه حسرت رو می‌گه: کاش هیچ‌وقت عاشقت نمی‌شدم. "
                "نکتهٔ گرامریش اینه: بعد از wish دربارهٔ گذشته، فعل به گذشته می‌ره. "
                "پس loved، نه love. "
                "این یه قدمِ عقب رفتن از واقعیته: واقعیت اینه که عاشق شدم، ولی آرزو اینه که نشده بود. "
                "مثال‌های تازه: I wish I never met him یعنی کاش هیچ‌وقت نمی‌شناختمش. "
                "یا I wish I had listened یعنی کاش گوش داده بودم. "
                "ببین که در دومی از had استفاده شده؛ اون برای پشیمانیِ عمیق‌تره، وقتی می‌خوای بگی کاش کاری کرده بودم که نکردم. "
                "خط دوم آهنگ هم دوباره همین رو تکرار می‌کنه، چون این حسرت هستهٔ آهنگه. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که بعد از wish فعل حال می‌آرن: I wish I never love you. "
                "این غلطه، چون wish همیشه یه فاصله از واقعیت لازم داره و اون فاصله با گذشته ساخته می‌شه. "
                "یه نکتهٔ ظریف: never اینجا جای not رو گرفته و تأکیدش بیشتره. "
                "wish I didn't love you یعنی کاش الان دوستت نداشتم؛ ولی wish I never loved you یعنی کاش از اول هیچ‌وقت عاشق نمی‌شدم. "
                "این دو تا یه چیز نیستن. "
                "پس این خط رو این‌طور بخون: کاش هیچ‌وقت عاشقت نمی‌شدم. "
                "و یه ساختار سوم که خیلی رایجه: wish I could go back یعنی کاش می‌تونستم برگردم. "
                "اینجا could دربارهٔ تواناییه، نه گذشته؛ پس نمی‌شه گفت wish I can go back. "
                "یه مثال سوم: I wish we had more time یعنی کاش وقتِ بیشتری داشتیم. "
                "پس بعد از wish همیشه یه قدم از واقعیت فاصله می‌گیریم: حال رو گذشته، گذشته رو گذشتهٔ کامل. "
                "جمع‌بندی: بعد از wish فعل گذشته می‌آید، و never تأکیدِ حسرت را از not بیشتر می‌کند."
            ),
        },
        {
            "id": "v-3",
            "titleFa": "Is it all in my head? — پرسشی که جواب ندارد",
            "focus": "meaning",
            "lineIds": ["line-19", "line-20"],
            "noteFa": "in my head یعنی «در ذهنِ من»، یعنی چیزی که فقط تصور و توهم است. پرسش is it all in my head یعنی آیا همه‌اش ساختهٔ ذهنِ من است؟ این با on my mind فرق دارد که یعنی چیزی فکرم را مشغول کرده. اینجا خواننده به حسادتِ خودش شک می‌کند.",
            "examples": [
                {"text": "Maybe it's all in my head.", "meaningFa": "شاید همه‌اش ساختهٔ ذهن من است."},
                {"text": "You've been on my mind all day.", "meaningFa": "تمام روز فکرم پیش تو بوده."},
            ],
            "links": {"lexemeIds": ["en:head", "en:all", "en:movie"], "idiomIds": ["mind"], "grammarIds": ["head", "question"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "in my head یعنی چه؟",
                    "explainFa": "in my head یعنی در ذهن من، یعنی تصور و توهم؛ نه on my mind.",
                    "options": [
                        {"id": "o-1", "text": "در ذهن من، تصورِ من"},
                        {"id": "o-2", "text": "روی سرم"},
                        {"id": "o-3", "text": "در فکرم مشغول"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "truefalse",
                    "questionFa": "on my mind و in my head دقیقاً یک معنی دارند؟",
                    "explainFa": "نه: on my mind یعنی مشغولِ فکرم؛ in my head یعنی در تصور و توهم.",
                    "statement": "عبارت‌های on my mind و in my head کاملاً هم‌معنی هستند.",
                    "answer": False,
                },
            ],
            "scriptFa": (
                "خطِ Is it all in my head? و بعد Should have moved on instead رو ببین. "
                "in my head یعنی در ذهنِ من، یعنی چیزی که فقط تصور و توهمه. "
                "پس is it all in my head یعنی آیا همه‌اش ساختهٔ ذهنِ منه؟ "
                "و همین پرسش، نکتهٔ اصلی این بنده: خواننده نمی‌دونه حسادتش واقعیه یا نه. "
                "دقت کن این با on my mind فرق داره. "
                "on my mind یعنی چیزی فکرم رو مشغول کرده: You've been on my mind all day. "
                "ولی in my head یعنی چیزی وجود خارجی نداره و فقط توی تصوره. "
                "مثال‌های تازه: Maybe it's all in my head یعنی شاید همه‌اش ساختهٔ ذهنم باشه. "
                "یا I think I'm imagining it, it's all in my head یعنی فکر می‌کنم دارم تصور می‌کنم، همه‌اش توی ذهنمه. "
                "ببین که در همه‌شون یه شک به خودِ ادراک هست. "
                "حالا خطِ بعدی: Should have moved on instead. "
                "should have + اسم مفعول یعنی باید کاری رو می‌کردم که نکردم. "
                "پس should have moved on یعنی باید رد می‌شدم و ادامه می‌دادم. "
                "و instead یعنی به جاش. "
                "پس کلِ جمله: به جاش باید رد می‌شدم و ادامه می‌دادم. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که in my head رو با «توی سرم» ترجمه می‌کنن و بعد فکر می‌کنن دربارهٔ دردِ فیزیکیه. "
                "در این بافت، کاملاً ذهنیه. "
                "یه نکتهٔ ظریف: این پرسش جواب نمی‌خواد. خواننده داره با خودش حرف می‌زنه، نه با کسی که جواب بده. "
                "جمع‌بندی: in my head یعنی ساختهٔ ذهن، و should have moved on یعنی باید رد می‌شدم و نکردم."
            ),
        },
        {
            "id": "v-4",
            "titleFa": "someone else — «یک نفرِ دیگر»، با else",
            "focus": "usage",
            "lineIds": ["line-26", "line-27", "line-28"],
            "noteFa": "someone else یعنی کسِ دیگری، غیر از کسی که قبلاً گفته شد. else بعد از کلمه‌های someone، anyone، nothing و what می‌آید و همیشه آخر می‌نشیند: someone else، نه else someone. در این خط سه بار تکرار شده و آدم‌ها را به یک زنجیره تبدیل می‌کند.",
            "examples": [
                {"text": "Is there someone else?", "meaningFa": "کسی دیگر هم هست؟"},
                {"text": "Nothing else matters.", "meaningFa": "چیز دیگری مهم نیست."},
            ],
            "links": {"lexemeIds": ["en:someone", "en:else"], "grammarIds": ["question", "pronouns"]},
            "checks": [
                {
                    "type": "choice",
                    "questionFa": "ترتیبِ درست کدام است؟",
                    "explainFa": "else بعد از someone می‌آید: someone else.",
                    "options": [
                        {"id": "o-1", "text": "someone else"},
                        {"id": "o-2", "text": "else someone"},
                        {"id": "o-3", "text": "someone others"},
                    ],
                    "correctId": "o-1",
                },
                {
                    "type": "blank",
                    "questionFa": "همین الگو را کامل کن.",
                    "explainFa": "else بعد از nothing می‌آید.",
                    "text": "Nothing ___ matters.",
                    "answers": ["else"],
                    "options": ["else", "other", "more"],
                },
            ],
            "scriptFa": (
                "این سه خط رو با هم ببین. Someone else. Was I someone else? Now you are someone else. "
                "someone else یعنی کسِ دیگری، غیر از کسی که قبلاً گفته شد. "
                "و نکتهٔ گرامریش اینه که else بعد از someone می‌آد، نه قبلش. "
                "پس می‌گیم someone else، نه else someone. "
                "همین قاعده برای anyone، nothing، what و everywhere هم هست: anything else، nothing else، what else، everywhere else. "
                "مثال‌های تازه: Is there someone else یعنی کسی دیگه هم هست؟ "
                "یا Nothing else matters یعنی چیز دیگه‌ای مهم نیست. "
                "یا Do you want anything else یعنی چیز دیگه‌ای می‌خوای؟ "
                "ببین که در همه‌شون else آخر اومده. "
                "حالا چرا این خط سه بار تکرار شده؟ "
                "چون داره یه زنجیره می‌سازه: یه نفرِ دیگه، آیا من هم یه نفرِ دیگه بودم، حالا تو یه نفرِ دیگه شدی. "
                "و همین تکرار، حسِ گم شدنِ هویت رو می‌ده. "
                "اشتباه رایج فارسی‌زبان‌ها اینه که else رو با other قاطی می‌کنن. "
                "other قبل از اسم می‌آد: another person، other people. "
                "ولی else بعد از ضمیرهای نامعین می‌آد. "
                "پس نمی‌گیم someone other. "
                "یه نکتهٔ ظریف: someone else می‌تونه دربارهٔ رقیبِ عاطفی هم باشه، مثل خطِ اول این بند. "
                "و همین معنی، حسادتِ آهنگ رو می‌سازه. "
                "یه مثال سوم: Somebody else answered the phone یعنی یه نفرِ دیگه گوشی رو برداشت. "
                "اینجا هم else بعد از somebody اومده و همون قاعده رو نگه داشته. "
                "جمع‌بندی: else بعد از someone و nothing و what می‌آید و همیشه آخر می‌نشیند."
            ),
        },
    ],
}
