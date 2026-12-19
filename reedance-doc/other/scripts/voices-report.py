# -*- coding: utf-8 -*-
"""Build reedance/en/01/VOICES_REPORT.md from the drafts themselves (SONG_VOICES_FA.md §11.4)."""
import glob
import io
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRAFTS = os.path.join(ROOT, "drafts", "en", "01")
OUT = os.path.join(DRAFTS, "VOICES_REPORT.md")

# One sentence per box: what the other tabs already give, and what this box adds.
WHY = {
    "A Year Without Rain": [
        "تب اصطلاح‌ها فقط معنیِ «دستِ خودم نیست» را می‌دهد؛ باکس سه ساختار (it، ing و but) و ترجمهٔ غلطِ «نمی‌توانم کمک کنم» را اضافه می‌کند.",
        "گرامر الگوی no matter what I do را در یک خط نام می‌برد؛ باکس کلِ الگو با who/where/how، حذفِ do و اشتباهِ no matter about را می‌آورد.",
        "گرامر simile-like فقط وجود تشبیه را می‌گوید؛ باکس like + اسم را از like + جمله جدا می‌کند و تفاوتش با as … as را نشان می‌دهد.",
        "گرامر gonna-existential و informal-forms را جدا و کوتاه آورده؛ باکس قاعدهٔ صوتی را صریح می‌کند (gonna بدون to، حذف g) و با یک سؤال شنیدنی می‌سنجد.",
    ],
    "Come & Get It": [
        "تب اصطلاح‌ها معنیِ عاشقانهٔ come and get it را دارد؛ باکس کاربردِ روزمرهٔ آن در خانه و تلفظِ چسبیدهٔ and را اضافه می‌کند.",
        "گرامر فقط می‌گوید ain't شکلِ گفتاریِ am not/isn't است؛ باکس gotta را اضافه می‌کند، فرقِ ain't gotta با mustn't را می‌گوید و نفیِ دوبلِ همان آهنگ را توضیح می‌دهد.",
        "گرامر بندِ زمان را کلی توضیح می‌دهد؛ باکس قاعدهٔ حالِ ساده بعد از once و تفاوتِ آن با when را روشن می‌کند.",
        "گرامر too-infinitives را نام می‌برد؛ باکس معنای «آن‌قدر … که نمی‌شود»، نقشِ not و تفاوت با very را می‌آموزد.",
    ],
    "It Ain't Me (with Selena Gomez)": [
        "گرامر auxiliaries فقط who's gonna را فهرست می‌کند؛ باکس gonna + فعل ساده و گذرِ پرسش سوم به حال استمراری را توضیح می‌دهد.",
        "تب اصطلاح‌ها ترجمهٔ dark side of the morning را دارد؛ باکس می‌گوید چرا صبح اینجا نشانهٔ شروعِ خوب نیست و چه ساعتی از شبانه‌روز است.",
        "تب اصطلاح‌ها «به ستوه آمدن» را می‌دهد؛ باکس I had enough (روایتِ گذشته) را از I've had enough (عصبانیتِ الان) جدا می‌کند.",
        "گرامر neat را فقط «ویسکیِ خالی» ترجمه می‌کند؛ باکس on the rocks و straight up را اضافه می‌کند و کاربردِ سفارش در بار را می‌آموزد.",
    ],
    "Kill Em With Kindness": [
        "تب اصطلاح‌ها معنیِ اصطلاح را می‌دهد؛ باکس استعاره را باز می‌کند، می‌گوید 'em به چه کسی برمی‌گردد و چرا خشونتی در کار نیست.",
        "گرامر phrasal-particles هر دو فعل را فقط نام می‌برد؛ باکس ذره‌ها را با put on می‌سنجد و غلطِ put down the fire را نشان می‌دهد.",
        "گرامر everyday-spacing قاعده را در یک خط می‌گوید؛ باکس آزمونِ صفت/قید را با مثال‌های تازه و کاربرد در ایمیل تمرین می‌کند.",
        "تب اصطلاح‌ها «وقت کم آوردن» را دارد؛ باکس دو ساختارِ run out of X و time is running out را از هم جدا می‌کند و of را تثبیت می‌کند.",
    ],
    "Let Me Get Me": [
        "گرامر self-reference ساختار را فقط نام می‌برد؛ باکس نقشِ دو me و معنای get me (آسیب زدن) را روشن می‌کند.",
        "گرامر let-rest را فهرست می‌کند؛ باکس let + مفعول + فعل ساده را با allow … to مقایسه می‌کند و کاربردِ روزمره می‌دهد.",
        "تب اصطلاح‌ها for once را ترجمه می‌کند؛ باکس بارِ عاطفیِ آن را از one time جدا می‌کند و just this once را اضافه می‌کند.",
        "تب اصطلاح‌ها heart را فقط ترجمه می‌کند؛ باکس کاربردِ تحت‌اللفظی (پلیور) و استعاری (زندگی) را با هم نشان می‌دهد و قاعدهٔ خط تیره را می‌گوید.",
    ],
    "Look At Her Now": [
        "تب اصطلاح‌ها dodge a bullet را ترجمه می‌کند؛ باکس استعاره را باز می‌کند و جفتِ sad/glad را در همان جمله توضیح می‌دهد.",
        "گرامر until-ellipsis این حذف را نام می‌برد؛ باکس قاعده را صریح می‌کند و هم‌خوانیِ فعل کمکی (wasn't/doesn't) را می‌آموزد.",
        "تب اصطلاح‌ها soak up the tears را ترجمه می‌کند؛ باکس معنای تحت‌اللفظی (حوله، آفتاب، اطلاعات) را اضافه می‌کند.",
        "تب اصطلاح‌ها on the up را «رو به بهبود» می‌دهد؛ باکس ثبتِ گفتاریِ آن و تفاوتش با on top را روشن می‌کند.",
    ],
    "Lose You To Love Me": [
        "گرامر need-purpose ساختار را در یک خط دارد؛ باکس نقشِ دو to (یکی مالِ need، یکی هدف) را از هم جدا می‌کند.",
        "تب اصطلاح‌ها خوش‌بینیِ غیرواقعی را می‌دهد؛ باکس all distorted و ساختارِ through را اضافه می‌کند.",
        "گرامر let-bare فقط حذفِ to را می‌گوید؛ باکس تقابلِ you let it burn با I let it burn و اثرِ آن بر داستان را توضیح می‌دهد.",
        "تب اصطلاح‌ها in the thick of healing را ترجمه می‌کند؛ باکس ساختارِ of + اسم، of it و تفاوتِ thick با hard را می‌آموزد.",
    ],
    "My Mind & Me": [
        "گرامر feel-heard ساختار را نام می‌برد؛ باکس feel seen/understood/respect و تفاوتِ hear me با feel heard را اضافه می‌کند.",
        "تب اصطلاح‌ها معنیِ پنهان کردن را می‌دهد؛ باکس می‌گوید انگلیسی «میز» می‌گوید نه «فرش» و جفتش با hide in the glory را نشان می‌دهد.",
        "تب اصطلاح‌ها burden را ترجمه می‌کند؛ باکس قاعدهٔ a burden و زنجیرهٔ آن با add to concern را روشن می‌کند.",
        "گرامر get-hard-infinitive را فهرست می‌کند؛ باکس get + صفت را از get along جدا می‌کند و تغییرِ تدریجی را توضیح می‌دهد.",
    ],
    "Naturally": [
        "گرامر adverb-adjective تفاوت را کلی می‌گوید؛ باکس جای هر کدام را با مثال تازه تثبیت می‌کند و intuitive را (که قیدِ رایج ندارد) اضافه می‌کند.",
        "تب اصطلاح‌ها هر دو واژه را ترجمه می‌کند؛ باکس غیرقابل‌شمارش بودنشان و پیوندشان با sparks fly و force of nature را نشان می‌دهد.",
        "گرامر no-obligation فقط ساختار را دارد؛ باکس تفاوتِ don't have to با mustn't و don't need to را می‌آموزد.",
        "گرامر be-meant-to-be را فهرست می‌کند؛ باکس meant to + فعل («قرار است») و معنای «قسمت بوده» را از هم جدا می‌کند.",
    ],
    "People You Know": [
        "گرامر countability فقط people را نام می‌برد؛ باکس جمع بودنِ آن و حذفِ فعل در people you don't را با هم توضیح می‌دهد.",
        "تب اصطلاح‌ها on fire را ترجمه می‌کند؛ باکس قوسِ آتش تا خاکستر (ashes and dust) و کاربردِ آن برای تیم و اجرا را اضافه می‌کند.",
        "گرامر wish-could را فهرست می‌کند؛ باکس wish I had را برای پشیمانیِ گذشته اضافه می‌کند و تفاوتشان را روشن می‌کند.",
        "گرامر what-cleft ساختار را نام می‌برد؛ باکس نقشِ the most و کاربردِ تأکیدیِ آن در مکالمه را می‌آموزد.",
    ],
    "Rare": [
        "گرامر have-it-all فقط پیوندِ دو خط را می‌گوید؛ باکس حذفِ فعل بعد از to را با سه مثال تازه (I'd love to، I'm not planning to) جا می‌اندازد.",
        "تب اصطلاح‌ها burn toast را ترجمه می‌کند؛ باکس تضادِ آن با آرزوهای بلند و نگاهِ بیرونیِ saw را توضیح می‌دهد.",
        "گرامر comparative-too فقط too + صفت را می‌گوید؛ باکس جفت‌های کمینهٔ too/very و ساختارِ too … to را می‌آموزد.",
        "تب اصطلاح‌ها call you baby را ترجمه می‌کند؛ باکس قاعدهٔ بدونِ as بودنِ call + مفعول + اسم و تفاوتش با call به معنیِ تلفن زدن را می‌دهد.",
        "گرامر count-reasons و future-nested دو ساختار را جدا دارند؛ باکس make در برابر let، فعلِ بدون to و این نکته که در make me cry چه کسی گریه می‌کند را یک‌جا می‌آورد.",
    ],
    "Round & Round": [
        "گرامر got-object-ing و get-adjective را جدا فهرست کرده؛ باکس دو ساختارِ get را کنار هم می‌گذارد و تفاوتشان با make را نشان می‌دهد.",
        "گرامر act-like فقط ساختار را نام می‌برد؛ باکس ترتیبِ عادیِ جمله بعد از like و خانوادهٔ feel/look/sound like را اضافه می‌کند.",
        "گرامر love-formula این عبارت را فهرست می‌کند؛ باکس ریشهٔ بازیِ گلبرگ‌چینی و حذفِ do you را توضیح می‌دهد.",
        "تب اصطلاح‌ها push aside را ترجمه می‌کند؛ باکس حرف اضافهٔ to، تفاوتش با put و تقابلش با bring 'em back را می‌آموزد.",
    ],
    "Selfish Love (with Selena Gomez)": [
        "تب اصطلاح‌ها got me thinking را «به فکر انداختن» ترجمه می‌کند؛ باکس ساختارِ get + مفعول + ing، تفاوتش با make و فرقِ آن با have got را می‌دهد.",
        "گرامر habitual-be این be را فقط نام می‌برد؛ باکس می‌گوید در نثر معیار با always یا keep + ing گفته می‌شود و در نامهٔ رسمی جایی ندارد.",
        "گرامر questions فقط پرسش با does را فهرست می‌کند؛ باکس حذفِ s را با مثال تازه تثبیت می‌کند و می‌گوید کِی اصلاً do لازم نیست.",
        "گرامر time-place این عبارت را در فهرست دارد؛ with this/that و جفت‌شدنش با still را باکس روشن می‌کند.",
    ],
    "Single Soon": [
        "گرامر future-going-to فقط I'ma را فهرست می‌کند؛ باکس I'ma = I'm gonna، نبودِ to و اثرِ تکرارِ سه‌باره را توضیح می‌دهد.",
        "گرامر high-maintenance واژه را نام می‌برد؛ باکس هشدارِ توهین‌آمیز بودنش، worth a try بدونِ to و low-maintenance را اضافه می‌کند.",
        "تب اصطلاح‌ها break the news را ترجمه می‌کند؛ باکس حرف اضافهٔ to و تفاوتش با in the news را می‌آموزد.",
        "گرامر should-questions ساختار را دارد؛ باکس نبودِ do و to، و کاربردِ تصمیم‌گیریِ Should I را تمرین می‌کند.",
        "گرامر phrasal-particles دو فعل را فقط نام می‌برد؛ باکس قاعدهٔ جدا شدنی با ضمیر (try it on) و تفاوتِ صوتیِ dress/shoes را می‌آموزد.",
    ],
    "Who Says": [
        "گرامر subject-questions فقط ساختار پرسش از فاعل را دارد؛ باکس نقشِ ردِ ادعا، نبودِ do و تفاوتِ who says با who said را نشان می‌دهد.",
        "گرامر such-no-only به no + اسم اشاره دارد؛ باکس تفاوتِ آن با not a را با سه جملهٔ تازه و قاطعیتش را روشن می‌کند.",
        "گرامر keep-ing را فهرست می‌کند؛ باکس white out (اصلاحِ کاغذ و استعارهٔ محوِ حقیقت)، املای whitin' و تفاوتش با wipe out را می‌دهد.",
        "تب اصطلاح‌ها استعدادِ خام را ترجمه می‌کند؛ باکس نقشِ آن به‌عنوان جوابِ تحقیر، who are you to judge و گونهٔ rough diamond را اضافه می‌کند.",
    ],
    "Younger And Hotter Than Me": [
        "تب اصطلاح‌ها not getting any younger را ترجمه می‌کند؛ باکس get + مقایسه‌ای و حذفِ فعل پس از seem to را توضیح می‌دهد.",
        "گرامر wish فقط الگو را نام می‌برد؛ باکس گذشته بعد از wish، تفاوتِ never با didn't و wish I had را می‌آموزد.",
        "تب اصطلاح‌ها in my head را ترجمه می‌کند؛ باکس تفاوتش با on my mind و should have moved on را روشن می‌کند.",
        "گرامر pronouns/question به else اشاره‌ای ندارد؛ باکس جای else بعد از someone/nothing/what و زنجیرهٔ سه‌بارهٔ آهنگ را می‌آموزد.",
    ],
}


def main():
    rows = []
    for path in sorted(glob.glob(os.path.join(DRAFTS, "*", "*.rddraft.json"))):
        draft = json.load(io.open(path, encoding="utf-8"))
        if "voices" not in draft:
            continue
        boxes = draft["voices"]["boxes"]
        chars = sum(len(box["scriptFa"]) for box in boxes)
        rows.append((draft["title"], boxes, chars))
    rows.sort(key=lambda row: row[0].lower())

    out = []
    out.append("# ویس‌های مدرس — ۱۶ پیش‌نویس `reedance/en/01`")
    out.append("")
    out.append(
        "این گزارش طبق `docs/interop/SONG_VOICES_FA.md` (بخش ۱۱٫۴) نوشته شده است. "
        "به هر ۱۶ فایل فقط کلید `voices` اضافه شد (نسخهٔ ۱)؛ هیچ بخش، متن، ترجمه یا شناسه‌ای تغییر نکرد و `class` دست نخورد. "
        "مدرس همهٔ آهنگ‌ها `{\"nameFa\": «سارا»، \"gender\": \"woman\"}` است، چون کاربر جنسیت و نام دیگری تعیین نکرد. "
        "هیچ `audio`، زمان یا مدیایی در پیش‌نویس‌ها نیست."
    )
    out.append("")
    out.append("## روش و اعتبارسنجی")
    out.append("")
    out.append("هر فایل با استودیوی ۱٫۰٫۴۸ (شاخهٔ `arena/0bd4efcc-reedance-desktop`) و دستور زیر سنجیده شد:")
    out.append("")
    out.append("```bash")
    out.append('npm run validate:draft -- "<draft>" --strict --require-voices --baseline "<original before the change>"')
    out.append("```")
    out.append("")
    out.append(
        "در همهٔ ۱۶ فایل، قواعد ویس‌ها (V1–V12 و W1–W8) **صفر خطا و صفر هشدار** دارند و آمار `voices=` در خروجی ظاهر می‌شود؛ `changedLines=0` هم نشان می‌دهد هیچ سطری از `lyrics` عوض نشده است. "
        "طول هر باکس بین ۱۱۷۰ تا ۱۵۳۰ حرف است (یعنی ۹۰ تا ۱۱۸ ثانیه با ۱۳ حرف در ثانیه، درست داخلِ بازهٔ هدفِ ۱۱۷۰ تا ۲۳۴۰ حرف و ۹۰ تا ۱۸۰ ثانیه) و کلِ هر آهنگ بین ۶:۰۱ و ۹:۲۲ می‌ماند، زیر سقفِ ۱۵ دقیقه. "
        "هر باکس ۲ سؤال دارد (در `Rare` باکس دوم ۳ سؤال)، هر سؤال فقط از همان `scriptFa` جواب‌پذیر است، و هیچ‌کدام صورتِ سؤال، جملهٔ مرتب‌کردنی یا جملهٔ جای خالیِ تب آزمون را کپی نمی‌کند (W6)."
    )
    out.append("")
    out.append("## جمع‌بندی")
    out.append("")
    out.append("| آهنگ | باکس | مدت برآوردی | حروف `scriptFa` | سؤال |")
    out.append("|---|---|---|---|---|")
    total_chars = 0
    for title, boxes, chars in rows:
        total_chars += chars
        secs = round(chars / 13)
        checks = sum(len(box["checks"]) for box in boxes)
        out.append("| %s | %d | %d:%02d | %d | %d |" % (title, len(boxes), secs // 60, secs % 60, chars, checks))
    secs = round(total_chars / 13)
    out.append(
        "| **مجموع** | **%d** | **%d:%02d** | **%d** | **%d** |"
        % (sum(len(b) for _, b, _ in rows), secs // 60, secs % 60, total_chars, sum(len(check["checks"]) for _, b, _ in rows for check in b))
    )
    out.append("")
    out.append("## آهنگ به آهنگ")
    out.append("")
    for title, boxes, chars in rows:
        secs = round(chars / 13)
        out.append("### %s" % title)
        out.append("")
        out.append(
            "`voices=` در اعتبارسنج: **%d باکس، ~%d:%02d** (مجموع %d حرف)."
            % (len(boxes), secs // 60, secs % 60, chars)
        )
        out.append("")
        out.append("| باکس | عنوان | `focus` | حروف | نوع سؤال‌ها | چرا تکراری نیست |")
        out.append("|---|---|---|---|---|---|")
        why = WHY[title]
        for box, reason in zip(boxes, why):
            types = "، ".join(check["type"] for check in box["checks"])
            out.append(
                "| %s | %s | `%s` | %d | %s | %s |"
                % (box["id"], box["titleFa"], box["focus"], len(box["scriptFa"]), types, reason)
            )
        out.append("")
    out.append("## هشدارهای باقی‌مانده")
    out.append("")
    out.append(
        "**هشدارهای ویس‌ها: صفر** در هر ۱۶ فایل. موارد زیر از تب‌های دیگر می‌آیند، پیش از این کار هم بودند و طبق بخش ۱۱٫۱ (فقط `voices` اضافه می‌شود) دست نخوردند:"
    )
    out.append("")
    out.append(
        "- `A Year Without Rain`: کلاسِ همین فایل (کارِ پیشینِ همین شاخه، نه این وظیفه) ۱۷ مورد کیفیت می‌گیرد: Q2 طولِ ۶٫۸ دقیقه در برابر بازهٔ قدیمیِ استودیو، و چند Q4 (فاصلهٔ کمِ سؤال‌ها)، Q5 (۱۳ مکث) و Q8 (نبودِ گامِ بازنویسی). در `origin/arena/e0836162-reedance-doc` پیش از دست‌زدنِ من هم دقیقاً همین ۱۷ مورد بود و فقط با قواعد کلاسِ نسخهٔ ۱٫۰٫۴۸ سنجیده می‌شود؛ `voices` این فایل تمیز است و بخش ۱۱٫۱ هر تغییری در `class` را ممنوع کرده است. برای رفعِ ریشه‌ای، پچِ `other/docs/patches/studio-class-v2.patch` (که این‌ها را با کلاسِ کوتاه هم‌خوان می‌کند) باید در استودیو اعمال شود."
    )
    out.append(
        "- `My Mind & Me`: یک واژهٔ داستان (`like` در صفحهٔ چهارم، خط هفتم) `lexemeId` ندارد و بولد نمی‌شود؛ همین هشدار در نسخهٔ اصلی هم هست."
    )
    out.append(
        "- `Single Soon`: یک واژهٔ داستان (`tear` در صفحهٔ دوم) `lexemeId` ندارد؛ همین هشدار در نسخهٔ اصلی هم هست."
    )
    out.append("")
    out.append(
        "این سه مورد بیرون از `voices` هستند و بخش ۱۱٫۱ هر تغییری بیرون از `voices` را ممنوع کرده، پس دست نخوردند. رفعِ ریشه‌ای‌شان دو کار جدا می‌خواهد: افزودن `lexemeId` به همان دو توکنِ داستان در `My Mind & Me` و `Single Soon`، و اعمالِ پچِ `other/docs/patches/studio-class-v2.patch` در استودیو تا کلاسِ کوتاهِ `A Year Without Rain` با قاعده‌های تازه سنجیده شود."
    )
    out.append("")
    with io.open(OUT, "w", encoding="utf-8", newline="\n") as handle:
        handle.write("\n".join(out))
    print("wrote", OUT, len(out), "lines")


if __name__ == "__main__":
    main()
