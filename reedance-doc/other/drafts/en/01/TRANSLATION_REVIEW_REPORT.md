# گزارش بازبینیِ ترجمهٔ لیریک — en/01 (Selena Gomez)

> تاریخ: ۲۰۲۶-۱۲-۰۷ · دامنه: هر ۱۶ فایلِ `reedance/en/01` (۸۳۷ سطر) · روش: `other/docs/prompts/LYRIC_TRANSLATION_PROMPT_FA.md` (تولید) + `other/docs/prompts/LYRIC_TRANSLATION_REVIEW_PROMPT_FA.md` (بازبینی)

## ۱. نتیجه

| مورد | مقدار |
| --- | --- |
| سطرهای بازبینی‌شده | ۸۳۷ (همه، نه نمونه) |
| سطرهای اصلاح‌شده | **۱۳۶** |
| آهنگ با اصلاح | ۱۵ از ۱۶ (Younger And Hotter Than Me دست‌نخورده ماند) |
| `verdict` کلی | `fixed` |
| `changedLines` | **۰** در همهٔ ۱۶ فایل (هیچ `text`/`tokens`/`id` عوض نشد) |
| اعتبارسنج | `14/16 draft(s) pass (strict)` — همان دو QUALITY از پیش موجود در `story` |

## ۲. دسته‌بندیِ خطاها

| # | نوع | نمونه (انگلیسی ← ترجمهٔ قبل ← ترجمهٔ بعد) |
| --- | --- | --- |
| ۱ | **جهت/فاعل** | `I won't let me get me` ← «نمی‌ذارم خودم حالِ خودمو بگیرم» ← «نمی‌ذارم خودم باعث بشم خراب بشم» |
| ۲ | **معنیِ اصطلاح** | `people can go from people you know` ← «آدم‌ها عوض می‌شن» ← «آدم‌ها می‌تونن دور بشن» |
| ۳ | **کلمهٔ چندمعنا** | `Love me, or love me not` ← «دوستش دارم، دوستش ندارم» ← «دوسم داره یا نداره» |
| ۴ | **زمان/وجه فعل** | `Put out the fire before igniting` ← «قبل از این‌که آتیشش بزنه» ← «قبل از این‌که شعله‌ور بشه» |
| ۵ | **افزودنِ معنا** | «دو تا نیروی مکمل»، «خطاب عاطفی»، «واکنشِ بی‌خیالی»، «دردسرِ خودش» |
| ۶ | **فارسیِ کتابی** | «یه‌دونه‌ای، تنها» ← «کلاً تنهایی»، «می‌آیم» ← «کنار نمی‌آییم» |
| ۷ | **معنیِ معکوس/ناقص** | `Didn't you know I'm hard to find?` ← «نمی‌دونستی پیدا کردنم سخته؟» (درست بود، دست نخورد) / `you knock it` ← «بدش بگی» ← «مسخره‌ش کنی» |
| ۸ | **املای آوا** | `م‌م` ← `مم`، `آها` ← `آه-ها`، `ها آ` ← `ها-آه` |
| ۹ | **نیم‌فاصله/فاصله** | `این‌ کاری` ← `این کاری`، `میاد` ← `میاد` |

## ۳. آنچه عمداً تغییر نکرد

- **آواها** («اووه-اووه»، «نا-نا-نا-نا»، «مم-مم-مم») — از دورِ قبل درست بودند.
- **سطرهای تکرارشده** — همان ترجمه در همهٔ تکرارها.
- **۳ سطرِ اردو/پنجابیِ `Come & Get It`** — فقط `translationFa`‌شان با فارسیِ محاوره هم‌راستا شد؛ `text` و `language` دست نخورد.
- **`Younger And Hotter Than Me`** — هر ۳۱ سطر پاس شد.

## ۴. چطور بازتولید می‌شود

```bash
python3 other/scripts/apply-text-patch.py reedance/en/01 patch.json --dry-run   # اول گزارش
python3 other/scripts/apply-text-patch.py reedance/en/01 patch.json
node --import tsx other/scripts/validate-draft.ts "<abs>/reedance/en/01" --strict --baseline <baseline>
```

`apply-text-patch.py` فقط `translationFa`/`translationEn` سطرها و فیلدهای متنیِ کارت‌ها را می‌پذیرد؛ `text`, `tokens`, `id`, `lexemeId`, `lineId` را نمی‌تواند عوض کند — یعنی این بازبینی از نظر ساختاری بی‌خطر است.
