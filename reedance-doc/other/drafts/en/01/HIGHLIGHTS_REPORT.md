# گزارش «مهم‌ها» — Selena Gomez / en/01

**نسخهٔ سند اصول به‌کاررفته:** `reedance/en/01/HIGHLIGHT_PRINCIPLES_FA.md` — **نسخهٔ 1** (۲۰۲۶-۱۲-۰۷).
**ابزار اعتبارسنج:** Reedance Studio **1.0.27**، شاخهٔ `arena/0bd4efcc-reedance-desktop` (commit `d95f205`) — `other/scripts/validate-draft.ts`.
**تاریخ اجرا:** ۲۰۲۶-۱۲-۰۷ (UTC) · **دامنه:** هر ۱۶ جیسون موجود در `drafts/`.
**نتیجه:** `validate:draft --strict --baseline` برای **۱۶ از ۱۶** فایل پاس شد؛ صفر ERROR، صفر QUALITY، `changedLines=0` در همه.

---

## ۱. روش

1. سند اصول یک‌بار نوشته و **جدا** کامیت شد (فاز ۱).
2. برای هر واژه، امتیازِ وزن‌دارِ اصل ۲٫۱ با بسامدِ واقعیِ `wordfreq` (مقیاس Zipf، فهرست Exquisite Corpus) و شمارشِ واقعیِ `lyrics[].tokens[].lexemeId` محاسبه شد؛ در جیسون فقط حاصل نهایی رفت.
3. کارت‌های گرامر/اصطلاح/جمله با معیارهای اصل ۳ و ۴ غربال شدند: «نکتهٔ شعری» و تصویرِ شاعرانهٔ یک‌بارمصرف کنار رفت.
4. فقط کلید `highlights` **بعد از `questions`** اضافه شد؛ هیچ id، متن، ترجمه، کارت، ترتیب بخش یا فهرست دیگری تغییر نکرد (diff فقط افزودنی است: ۱۶ فایل، ۱۶۰۰ خط افزوده، ۰ خط حذف‌شده).
5. تعدادِ «بار» در هر دلیل با شمارشِ واقعیِ توکن‌ها **ماشینی بررسی شد**؛ صفر اختلاف.

قواعد رعایت‌شده: چهار فهرست اختیاری، هیچ فهرست خالی، هیچ ارجاع تکراری (درون هر فهرست و میان همهٔ فهرست‌های همان آهنگ)، هر دلیل فارسی و انگلیسی (هر دو ≤ ۲۵۶ کاراکتر، در عمل ≤ ۱۲۰)، همهٔ لغت‌ها در سطرِ انگلیسیِ آهنگ شنیده می‌شوند، هیچ لغتِ حرف تعریف/حرف ندا/اسم خاص انتخاب نشد.

---

## ۲. جدول همهٔ آهنگ‌ها

«لغات کل → مهم» یعنی تعداد کارت‌های `vocabulary` آهنگ در برابر تعداد اعضای `highlights.vocabulary`. آمار ستون آخر همان قالبِ `5w/2g/1i/1s` خروجی `--json` است.

| نام آهنگ | `songId` | سطح | لغات کل → مهم | گرامر کل → مهم | اصطلاح کل → مهم | جمله کل → مهم | آمار highlights | نتیجهٔ اعتبارسنج |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A Year Without Rain | `selena-gomez-a-year-without-rain` | B2 | 103 → 10 | 27 → 3 | 20 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Come & Get It | `selena-gomez-come-get-it` | B2 | 77 → 10 | 25 → 3 | 14 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| It Ain't Me (with Selena Gomez) | `selena-gomez-it-ain-t-me-with-selena-gomez` | B2 | 71 → 10 | 20 → 3 | 9 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Kill Em With Kindness | `selena-gomez-kill-em-with-kindness` | B2 | 60 → 10 | 22 → 3 | 12 → 3 | 4 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Let Me Get Me | `selena-gomez-let-me-get-me` | B2 | 78 → 10 | 19 → 3 | 8 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Look At Her Now | `selena-gomez-look-at-her-now` | B2 | 90 → 10 | 30 → 3 | 16 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Lose You To Love Me | `selena-gomez-lose-you-to-love-me` | B2 | 79 → 10 | 26 → 3 | 16 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| My Mind & Me | `selena-gomez-my-mind-me` | B2 | 90 → 10 | 25 → 3 | 16 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Naturally | `selena-gomez-naturally` | B2 | 62 → 10 | 20 → 3 | 12 → 3 | 4 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| People You Know | `selena-gomez-people-you-know` | B2 | 61 → 10 | 23 → 3 | 13 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Rare | `selena-gomez-rare` | B2 | 78 → 10 | 26 → 3 | 16 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Round & Round | `selena-gomez-round-round` | B2 | 87 → 10 | 27 → 3 | 16 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Selfish Love (with Selena Gomez) | `selena-gomez-selfish-love-with-selena-gomez` | B2 | 35 → 10 | 16 → 3 | 6 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Single Soon | `selena-gomez-single-soon` | B1 | 79 → 10 | 25 → 3 | 14 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Who Says | `selena-gomez-who-says` | B2 | 88 → 10 | 24 → 3 | 15 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| Younger And Hotter Than Me | `selena-gomez-younger-and-hotter-than-me` | B2 | 74 → 10 | 19 → 3 | 6 → 3 | 3 → 2 | 10w/3g/3i/2s | ✓ strict + baseline؛ changedLines=0 |
| **جمع** | — | — | **۱۲۱۲ → ۱۶۰** | **۳۷۴ → ۴۸** | **۲۰۹ → ۴۸** | **۵۰ → ۳۲** | ۱۶ × `10w/3g/3i/2s` | **۱۶/۱۶ پاس** |

در هر آهنگ سهمِ لغت‌های مهم بین **۱۱٪ (Naturally، ۱۰/۶۲) تا ۲۹٪ (Selfish Love، ۱۰/۳۵)** است؛ هیچ آهنگی به سقفِ ۴۰٪ نزدیک نمی‌شود. حداقلِ پروفایل (۵ لغت، ۱ گرامر) رعایت شده و هر آهنگ دقیقاً در هدفِ ویرایشی (۵ تا ۱۰ لغت، ۱ تا ۳ گرامر، ۰ تا ۳ اصطلاح، ۰ تا ۳ جمله) است.

---

## ۳. انتخاب‌ها به ترتیب (شناسه + دلیل فارسی)

### A Year Without Rain
- **لغت:** `en:without` — حرف اضافهٔ پرکاربردِ «بدونِ»؛ نقطهٔ طلاییِ بسامد و در آهنگ ۱۴ بار. · `en:need` — فعلِ روزمرهٔ نیاز. · `en:survive` — فعلِ پرکاربردِ دوام آوردن؛ ۴ بار. · `en:hear` — فعلِ پایهٔ شنیدن. · `en:side` — واژهٔ پایه در by my side. · `en:miss` — دو معنای روزمرهٔ دلتنگ شدن/از دست دادن. · `en:mind` — اسمِ پرکاربرد در in my mind. · `en:matter` — هم‌آیندیِ no matter what. · `en:again` — قیدِ پرکاربردِ تکرار. · `en:explain` — فعلِ توضیح دادن.
- **گرامر:** `present-continuous` (الگوی گفتارِ اکنون) · `can-and-negation` · `future-will`.
- **اصطلاح:** `cant-help-it` · `by-side` · `no-matter`.
- **جمله:** `need-beside` · `glad-found`.

### Come & Get It
- **لغت:** `en:ready` (۲۴ بار) · `en:wait` · `en:want` · `en:stop` · `en:leave` · `en:hate` · `en:show` · `en:maybe` · `en:yet` · `en:worry`.
- **گرامر:** `time-clauses` (when/whenever، ۲۲ بار) · `future-will` · `can-negation`.
- **اصطلاح:** `come-get` · `open-invitation` · `no-regrets`.
- **جمله:** `ready-pattern` · `let-pattern`.

### It Ain't Me (with Selena Gomez)
- **لغت:** `en:enough` · `en:stay` · `en:alone` · `en:drive` · `en:sleep` · `en:wake` · `en:eye` · `en:morning` (۵ بار) · `en:memory` · `en:behind`.
- **گرامر:** `future` · `when` (۴ بار) · `past` (was/were + ing).
- **اصطلاح:** `agree` (see eye to eye) · `own` (on your own) · `mature` (grow up).
- **جمله:** `boundary` · `no-know`.

### Kill Em With Kindness
- **لغت:** `en:kindness` (۱۵ بار) · `en:fight` · `en:put` · `en:piece` · `en:chase` · `en:win` · `en:war` · `en:ever` · `en:anger` · `en:before`.
- **گرامر:** `no-obligation` (don't have to در برابر mustn't) · `present-simple` · `relative-preposition`.
- **اصطلاح:** `go-ahead` · `run-out-of-time` · `in-anger`.
- **جمله:** `time-warning` · `you-know-it`.

### Let Me Get Me
- **لغت:** `en:mind` · `en:heart` (۵ بار) · `en:guess` · `en:rest` · `en:body` · `en:tired` (۵ بار) · `en:turn` · `en:relief` · `en:while` · `en:try`.
- **گرامر:** `perfect` (have been + ing با for months) · `commands` · `let-rest`.
- **اصطلاح:** `go` (let go) · `one` (for once) · `down` (get me down).
- **جمله:** `sentence-1` · `sentence-3`.

### Look At Her Now
- **لغت:** `en:watch` · `en:trust` · `en:problem` · `en:human` · `en:moment` · `en:summer` · `en:woman` · `en:wild` · `en:tear` (اشک) · `en:level`.
- **گرامر:** `find-out` · `future-condition` (only if) · `take-time`.
- **اصطلاح:** `fall-in-love` · `bullet-avoided` (dodge a bullet) · `of-course`.
- **جمله:** `sentence-choice` · `sentence-trajectory`.

### Lose You To Love Me
- **لغت:** `en:lose` (۷ بار) · `en:need` (۱۰ بار) · `en:promise` · `en:adore` · `en:sign` · `en:ignore` · `en:deserve` · `en:heal` · `en:replace` · `en:easy`.
- **گرامر:** `let-bare` · `would-habit` · `make-think`.
- **اصطلاح:** `promise-world-phrase` · `find-self` · `give-everything`.
- **جمله:** `sentence-self` · `sentence-belief`.

### My Mind & Me
- **لغت:** `en:mind` (۱۱ بار) · `en:try` · `en:sometimes` · `en:change` · `en:break` · `en:talk` · `en:story` · `en:person` · `en:add` · `en:already`.
- **گرامر:** `get-hard-infinitive` (it gets hard to breathe) · `nominal-ing` · `if-sharing`.
- **اصطلاح:** `get-harmony` (get along) · `sweep-conceal` · `burden-metaphor`.
- **جمله:** `sentence-hope` · `sentence-heard`.

### Naturally
- **لغت:** `en:naturally` (۳۴ بار) · `en:mean` · `en:everything` (۸ بار) · `en:way` · `en:choose` · `en:express` · `en:force` · `en:energy` · `en:inside` · `en:breath`.
- **گرامر:** `no-obligation` · `embedded-how` · `be-meant-to-be`.
- **اصطلاح:** `come-naturally` · `take-breath-away` · `meant-to-be`.
- **جمله:** `no-need-to-try` · `to-me-exciting`.

### People You Know
- **لغت:** `en:wish` · `en:enough` · `en:close` (صمیمی، ۶ بار) · `en:hurt` (۶ بار) · `en:water` · `en:taste` · `en:leave` · `en:many` · `en:still` · `en:side`.
- **گرامر:** `used-to` · `wish-could` · `what-cleft`.
- **اصطلاح:** `enough-is-enough` · `other-side` · `take-back`.
- **جمله:** `wish-pattern` · `never-limit`.

### Rare
- **لغت:** `en:rare` (۱۴ بار) · `en:care` · `en:feel` (۹ بار) · `en:reason` · `en:recognize` · `en:special` (۶ بار) · `en:fair` · `en:wait` · `en:enough` · `en:bet` (I'll bet).
- **گرامر:** `present-perfect` · `why-do` · `feels-like`.
- **اصطلاح:** `be-there` · `have-all` · `hard-find`.
- **جمله:** `sentence-limits` · `sentence-boundary`.

### Round & Round
- **لغت:** `en:feel` · `en:miss` (۴ بار) · `en:stop` (۴ بار) · `en:need` · `en:pick` · `en:bring` · `en:watch` · `en:try` · `en:stand` · `en:whisper`.
- **گرامر:** `future-going-to` · `stop-ing` · `got-object-ing`.
- **اصطلاح:** `fall-for` · `push-aside` · `tell-lies`.
- **جمله:** `sentence-heart` · `sentence-inconsistency`.

### Selfish Love (with Selena Gomez)
- **لغت:** `en:care` (۸ بار) · `en:trust` (۴ بار) · `en:jealous` (۴ بار) · `en:selfish` · `en:think` · `en:like` · `en:make` · `en:still` · `en:rush` · `en:crush`.
- **گرامر:** `causative` (get + مفعول + ing) · `questions` (does + فاعل + پایه) · `like-ing`.
- **اصطلاح:** `other` (somebody else) · `small` (a little crush) · `time` (all this time).
- **جمله:** `sentence-1` · `sentence-3`.

### Single Soon
- **لغت:** `en:soon` (۲۲ بار) · `en:single` (۲۲ بار) · `en:pick` · `en:try` · `en:break` (break the news) · `en:stay` · `en:blame` · `en:reason` · `en:worth` · `en:almost`.
- **گرامر:** `be-and-future` · `should-questions` · `phrasal-particles`.
- **اصطلاح:** `break-news` · `worth-a-try` · `be-mess`.
- **جمله:** `sentence-phone` · `sentence-next`.

### Who Says
- **لغت:** `en:worth` (۴ بار) · `en:beauty` (۷ بار) · `en:beautiful` (۱۱ بار) · `en:trust` · `en:judge` · `en:price` · `en:truth` · `en:test` · `en:enough` · `en:pretty`.
- **گرامر:** `subject-questions` (Who says?) · `have-got` · `causative-make`.
- **اصطلاح:** `worth-it` · `come-on` · `diamond-rough`.
- **جمله:** `sentence-identity` · `sentence-request`.

### Younger And Hotter Than Me
- **لغت:** `en:young` (۴ بار) · `en:wish` · `en:seem` · `en:instead` · `en:different` · `en:wear` · `en:party` · `en:speak` · `en:myself` · `en:than`.
- **گرامر:** `habit` (used to) · `comparison` · `regret` (should have + p.p.).
- **اصطلاح:** `past` (move on) · `mind` (in my head) · `age` (not getting any younger).
- **جمله:** `sentence-2` (Is it all in my head?) · `sentence-1`.

---

## ۴. موارد مرزی (انتخاب نشدند، ولی نزدیک بودند)

| آهنگ | مورد | چرا نه |
| --- | --- | --- |
| همه | کارت‌های «نکتهٔ شعری» (`initial-like-fragment`، `missing-have`، `crashing-frame`، `going-fragment` و…) | اصل ۳: برای فهمِ همین متن لازم‌اند، الگوی قابل تعمیم نیستند. |
| A Year Without Rain | `present-simple` | اصل ۳: پیش‌نیاز است، ولی همین آهنگ سه ساختارِ گویاتر دارد؛ با سقفِ ۳ نگه داشته نشد. |
| همه | `pronouns` (فهرستِ کامل ضمایر) | اصل ۲٫۲ و ۳: مرجعِ جدولی است، نه آموزشِ یک الگوی تازه؛ ضمیرها هم مهم نمی‌شوند. |
| A Year Without Rain | `in-love` (I'm in love) | اصل ۴٫۱: عبارت واقعی است، ولی `by-side` و `no-matter` و `cant-help-it` کاربردپذیرترند. |
| A Year Without Rain | `en:always`، `en:know`، `en:world` | اصل ۲٫۲/۲٫۳: بسامدِ بسیار بالا (Zipf ≥ ۵٫۷) یعنی کاربرِ B2 بلد است. |
| Come & Get It | `on-standby`، `hate-love`، `im-yours` | اصل ۴٫۱: تصویرِ همین متن یا ترکیبِ یک‌بارمصرف‌اند. |
| Come & Get It | `en:because`، `en:come`، `en:day` | اصل ۲٫۳: پایهٔ سطح A1؛ کاربر B2 بلد است. |
| It Ain't Me | `en:high`، `en:along`، `en:have` | اصل ۲٫۳: کارتِ پایه؛ یا کاربردِ آهنگ با کارتِ اصطلاح (`limit`) پوشش داده شده. |
| It Ain't Me | `limit` (have enough)، `guide` (walk you through) | اصل ۴٫۱: `agree`/`own`/`mature` رایج‌تر و کوتاه‌ترند. |
| Kill Em With Kindness | `kill-with-kindness`، `metaphor-kindness` | اصل ۴٫۱: عنوان/استعارهٔ همین آهنگ است، نه عبارتِ گفتاری. |
| Kill Em With Kindness | `en:world`، `en:place`، `en:nasty` | اصل ۲٫۳: یا خیلی پایه، یا (nasty) نادر و بارِ معناییِ خاص. |
| Let Me Get Me | `mask` (wear camouflage)، `spiral` (this spiral) | اصل ۴٫۱: توصیفِ سطر است، نه اصطلاحِ قابلِ استفاده. |
| Let Me Get Me | `en:like`، `en:move`، `en:every` | اصل ۲٫۲/۲٫۳: واژهٔ ساختاری یا پایه. |
| Look At Her Now | `past` (grammar)، `round-metaphor`-like تصویرها | اصل ۳: کارتِ روایتِ گذشته با «همین آهنگ» گره خورده است؛ `find-out` گویاتر بود. |
| Look At Her Now | `each-other`، `shiny-relation` | اصل ۴٫۱: `each other` ساده و پایه است؛ `shiny` تصویرِ همین متن. |
| Lose You To Love Me | `fall-deceived` (fall for it)، `priority` (put you first) | اصل ۴٫۱: در فهرستِ ۳تایی جا نشد؛ `promise the world` رایج‌تر است. |
| My Mind & Me | `wanna-tryna`، `hear-story`، `hide-glory` | اصل ۳/۴٫۱: صورتِ گفتاریِ خاص یا تصویرِ همین آهنگ. |
| Naturally | `your-own`، `can-tell` | اصل ۴٫۱: خوب‌اند ولی `come naturally` و `takes my breath away` و `it's meant to be` رایج‌ترند. |
| Naturally | `en:know`، `en:time`، `en:own` | اصل ۲٫۲/۲٫۳: ساختاری یا پایه. |
| People You Know | `flow-water`، `leave-dry` | اصل ۴٫۱: استعارهٔ همین آهنگ. |
| People You Know | `past-continuous` | اصل ۳: با سقفِ ۳، `used-to` / `wish-could` / `what-cleft` کاربردی‌ترند. |
| Rare | `distant-from`، `call-baby` | اصل ۴٫۱: تصویرِ همین متن یا خطاب. |
| Rare | `en:act`، `en:call`، `en:always` | اصل ۲٫۳: پایه؛ کاربر B2 بلد است. |
| Round & Round | `round-cycle`، `act-unfamiliar` | اصل ۴٫۱: بازیِ واژگانی/تصویرِ همین آهنگ. |
| Selfish Love | `wonder` (get me thinking)، `excitement` (a little rush) | اصل ۴٫۱: `somebody else` / `a little crush` / `all this time` کاربردپذیرترند. |
| Selfish Love | `en:little`، `en:get`، `en:here` | اصل ۲٫۳: پایه (get هم در گرامرِ `causative` آمده). |
| Single Soon | `on-the-phone`، `leave-note` | اصل ۴٫۱: خوب‌اند ولی `break the news` / `worth a try` / `be a mess` رایج‌ترند. |
| Who Says | `comes-to` (when it comes to me)، `beauty-queen` | اصل ۴٫۱: اولی خوب است ولی در فهرستِ ۳تایی جا نشد؛ دومی تصویرِ مسابقهٔ زیبایی است. |
| Younger And Hotter Than Me | `leash` (on your leash) | اصل ۴٫۱: استعارهٔ همین متن، نه عبارتِ روزمره. |
| Younger And Hotter Than Me | `search` (look for) | اصل ۴٫۱: `look for` ساده و پایه است؛ `move on` گویاتر. |

---

## ۵. کارت‌های مهمی که در جیسون نبودند (و ساخته نشدند)

اصلِ «هیچ کارتی ساخته نشود» رعایت شد. دو بررسیِ ماشینی انجام شد و نتیجه‌اش این است که در این پوشه **هیچ واژهٔ پرکاربردِ بی‌کارتی وجود ندارد**:

1. هر توکنِ بی‌`lexemeId` در سطرهای انگلیسی با فهرست بسامد سنجیده شد؛ هیچ واژهٔ محتوایی با Zipf ≥ ۵٫۰ بی‌کارت نمانده است (تنها مواردِ بی‌کارت، آواهای `Oh`/`Yeah`/`X` هستند که طبقِ اصل ۲٫۲ اصلاً مهم نمی‌شوند).
2. هر `lexemeId`ی که در توکن‌های آهنگ استفاده شده، کارتِ متناظر در همان جیسون دارد (`tokens-with-id-but-no-card = ∅` در همهٔ ۱۶ فایل).

مواردِ ثبت‌شده **فقط دربارهٔ کارتِ اختصاصی نیستند، بلکه دربارهٔ نبودِ کارتِ ساختاری‌اند**؛ برای همین هیچ‌کدام با ساختنِ کارتِ تازه «حل» نمی‌شوند و نیازمندِ تصمیمِ جداگانه‌اند:

| آهنگ | کمبود | توضیح |
| --- | --- | --- |
| It Ain't Me | کارتِ گرامرِ حالِ ساده (`present-simple`) | آهنگ `enough`، `highest`، `eye` و `leave` دارد ولی کارتِ مستقلِ حالِ ساده ندارد؛ به‌جایش `past`/`when`/`future` انتخاب شد. |
| Let Me Get Me | کارتِ گرامرِ حالِ ساده | به‌جایش `perfect`/`commands`/`let-rest` انتخاب شد. |
| Naturally | کارتِ گرامرِ حالِ ساده | به‌جایش `no-obligation`/`embedded-how`/`be-meant-to-be`. |
| Selfish Love | کارتِ گرامرِ حالِ ساده | به‌جایش `causative`/`questions`/`like-ing`. |
| A Year Without Rain / Look At Her Now / My Mind & Me / Rare / Round & Round / Who Says / Younger And Hotter Than Me | کارتِ «حالِ ساده» یا «ماضیِ ساده» به‌عنوان کارتِ مستقل | در این آهنگ‌ها ساختار زیرِ کارت‌های دیگری (`auxiliaries`، `past-narrative`، `habit`) آموزش داده می‌شود؛ کارتِ تازه ساخته نشد. |

اگر صاحبِ پروژه بخواهد این شکاف پر شود، باید در تولیدِ محتوای همان آهنگ‌ها کارتِ مستقلِ `present-simple` / `past-simple` اضافه شود؛ این تسک طبقِ قرارداد فقط `highlights` را اضافه می‌کند.

---

## ۶. QUALITYهای غیرِ `highlights`

هیچ‌کدام وجود ندارد: خروجیِ اجرای پایه (پیش از این تسک) تنها یک QUALITY داشت و آن هم `highlights is missing` بود. همهٔ هشدارهای پوشش (`lineSheets` ۸۰٪ به بالا، `lexemeCoverage` ۸۹٪ به بالا، `relatedWords`) از قبل پاس بودند و این تسک به آن‌ها دست نزد.

---

## ۷. بازتولید بررسی

```sh
git clone --branch arena/0bd4efcc-reedance-desktop --depth 1 \
  https://github.com/khodehydro/reedance-desktop /tmp/reedance-desktop
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm --prefix /tmp/reedance-desktop ci

# «قبل»: نسخهٔ پیش از این تغییر
mkdir -p /tmp/orig-en-01 && cp -R reedance/en/01/. /tmp/orig-en-01/
npm --prefix /tmp/reedance-desktop run validate:draft -- /tmp/orig-en-01

# «بعد»: نسخهٔ فعلی
npm --prefix /tmp/reedance-desktop run validate:draft -- \
  "$PWD/reedance/en/01" --strict --baseline /tmp/orig-en-01
```

نتیجهٔ اجرا: `16/16 draft(s) pass (strict)`؛ در همهٔ ۱۶ فایل `highlights=10w/3g/3i/2s` و `changedLines=0`.

---

## ۸. قدمِ بعدی (خارج از دامنهٔ این تسک)

1. `docs/interop/SONG_HIGHLIGHTS_FA.md` §۴: **پیش‌فرضِ انتشارِ «مهم‌ها» در تنظیماتِ استودیو خاموش است.** تا وقتی اپراتور آن را روشن نکند، این انتخاب در `.rdpack`/`lesson.json` نوشته نمی‌شود و صفحهٔ پخش فقط درسِ کامل را می‌بیند. برای دیده‌شدن در اپ، گزینهٔ «انتشار «مهم‌ها» در بستهٔ آهنگ» باید روشن شود.
2. اپ اندروید باید ابتدا fragment را در schema خودش ادغام و منتشر کند (۰.۱.۵ و پایین‌تر درسی با `highlights` را نصب نمی‌کنند).
