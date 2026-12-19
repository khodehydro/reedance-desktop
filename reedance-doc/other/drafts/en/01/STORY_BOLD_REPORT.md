# گزارش Bold داستان — `en/01` (Selena Gomez)

> پرامپت: `other/docs/prompts/CONTENT_STORY_BOLD_PROMPT_FA.md` · دامنه: `reedance/en/01` (۱۶ آهنگ) · Studio 1.0.33 (`07a965b`)
> اعتبارسنجی: `node --import tsx other/scripts/validate-draft.ts reedance/en/01 --strict --baseline /tmp/orig-en-01`

## ۱. نتیجه

| مورد | قبل | بعد |
| --- | --- | --- |
| توکن داستانِ وصل‌شده (`lexemeId` دارد) | ۲۵۹۶ | **۲۷۳۶** (+۱۴۰) |
| توکن داستانِ تازه‌وصل‌شده | ۰ | **۱۴۰** |
| توکن داستانِ عمداً بی‌پیوند | — | ۴۲ (همه هم‌نویس/واژهٔ دیگر — بخش ۴) |
| QUALITY `… has no lexemeId — it will not be bold in the story` | ۴۷ | **۲** |
| QUALITY `… which no song-language lyric token links` | ۰ | **۰** |
| QUALITY `… is not found in the line text` | ۰ | **۰** |
| ERROR | ۰ | **۰** |
| `changedLines` | — | **۰** (همهٔ ۱۶ فایل) |

از ۴۷ QUALITYِ اولیه، ۴۵ مورد رفع شد. دو موردِ باقی‌مانده هم‌نویسِ واقعی‌اند و وصل نکردنشان خواستهٔ خودِ پرامپت است (بخش ۵).

## ۲. جدول آهنگ‌ها

| آهنگ | `songId` | واژه‌های آهنگ | `storySongWords` قبل ← بعد | توکن تازه‌وصل‌شده | پیوند برداشته/اصلاح‌شده | اعتبارسنج |
| --- | --- | --- | --- | --- | --- | --- |
| A Year Without Rain | `selena-gomez-a-year-without-rain` | 103 | 99/103 (219 bold) → 100/103 (226 bold) | 7 | ۰ | ✓ pass (strict) |
| Come & Get It | `selena-gomez-come-get-it` | 77 | 62/77 (168 bold) → 62/77 (171 bold) | 3 | ۰ | ✓ pass (strict) |
| It Ain't Me (with Selena Gomez) | `selena-gomez-it-ain-t-me-with-selena-gomez` | 71 | 45/71 (105 bold) → 48/71 (121 bold) | 16 | ۰ | ✓ pass (strict) |
| Kill Em With Kindness | `selena-gomez-kill-em-with-kindness` | 60 | 55/60 (135 bold) → 55/60 (139 bold) | 4 | ۰ | ✓ pass (strict) |
| Let Me Get Me | `selena-gomez-let-me-get-me` | 78 | 63/78 (142 bold) → 65/78 (148 bold) | 6 | ۰ | ✓ pass (strict) |
| Look At Her Now | `selena-gomez-look-at-her-now` | 90 | 80/90 (225 bold) → 82/90 (235 bold) | 10 | ۰ | ✓ pass (strict) |
| Lose You To Love Me | `selena-gomez-lose-you-to-love-me` | 79 | 64/79 (135 bold) → 66/79 (141 bold) | 6 | ۰ | ✓ pass (strict) |
| My Mind & Me | `selena-gomez-my-mind-me` | 90 | 73/90 (198 bold) → 75/90 (215 bold) | 17 | ۰ | ✓ pass (strict) |
| Naturally | `selena-gomez-naturally` | 62 | 58/62 (152 bold) → 58/62 (153 bold) | 1 | ۰ | ✓ pass (strict) |
| People You Know | `selena-gomez-people-you-know` | 61 | 54/61 (137 bold) → 55/61 (142 bold) | 5 | ۰ | ✓ pass (strict) |
| Rare | `selena-gomez-rare` | 78 | 60/78 (166 bold) → 60/78 (177 bold) | 11 | ۰ | ✓ pass (strict) |
| Round & Round | `selena-gomez-round-round` | 87 | 74/87 (194 bold) → 75/87 (202 bold) | 8 | ۰ | ✓ pass (strict) |
| Selfish Love (with Selena Gomez) | `selena-gomez-selfish-love-with-selena-gomez` | 35 | 29/35 (65 bold) → 30/35 (69 bold) | 4 | ۰ | ✓ pass (strict) |
| Single Soon | `selena-gomez-single-soon` | 79 | 72/79 (189 bold) → 73/79 (212 bold) | 23 | ۰ | ✓ pass (strict) |
| Who Says | `selena-gomez-who-says` | 88 | 72/88 (206 bold) → 76/88 (218 bold) | 12 | ۰ | ✓ pass (strict) |
| Younger And Hotter Than Me | `selena-gomez-younger-and-hotter-than-me` | 74 | 60/74 (160 bold) → 60/74 (167 bold) | 7 | ۰ | ✓ pass (strict) |

## ۳. جزئیات هر آهنگ

### A Year Without Rain

`songId`: `selena-gomez-a-year-without-rain` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 37 ← 37 · `storySongWords`: 99/103 (219 bold) ← 100/103 (226 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | makes | `en:make` |
| `story-1-4` | can | `en:can` |
| `story-3-5` | can | `en:can` |
| `story-4-3` | can | `en:can` |
| `story-5-8` | can | `en:can` |
| `story-6-4` | have | `en:have-auxiliary` |
| `story-6-7` | can | `en:can` |

### Come & Get It

`songId`: `selena-gomez-come-get-it` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 36 ← 36 · `storySongWords`: 62/77 (168 bold) ← 62/77 (171 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-4` | being | `en:be` |
| `story-1-8` | hiding | `en:hide` |
| `story-4-4` | has | `en:have-auxiliary` |

### It Ain't Me (with Selena Gomez)

`songId`: `selena-gomez-it-ain-t-me-with-selena-gomez` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 20 ← 20 · `storySongWords`: 45/71 (105 bold) ← 48/71 (121 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | had | `en:have` |
| `story-1-4` | had | `en:have` |
| `story-1-4` | drunk | `en:drunk` |
| `story-1-6` | had | `en:have` |
| `story-2-1` | had | `en:have` |
| `story-2-2` | wanted | `en:want` |
| `story-3-6` | had | `en:have` |
| `story-4-4` | had | `en:have` |
| `story-4-7` | had | `en:have` |
| `story-5-4` | had | `en:have` |
| `story-5-5` | had | `en:have` |
| `story-5-5` | dreamed | `en:dream` |
| `story-5-5` | neat | `en:neat` |
| `story-6-1` | sleep. | `en:sleep` |
| `story-3-1` | did | `en:do-aux` |
| `story-4-7` | taken | `en:take` |

### Kill Em With Kindness

`songId`: `selena-gomez-kill-em-with-kindness` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 34 ← 34 · `storySongWords`: 55/60 (135 bold) ← 55/60 (139 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-7` | to | `en:to` |
| `story-2-8` | fight, | `en:fight` |
| `story-3-5` | to | `en:to` |
| `story-4-6` | to | `en:to` |

### Let Me Get Me

`songId`: `selena-gomez-let-me-get-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 29 ← 29 · `storySongWords`: 63/78 (142 bold) ← 65/78 (148 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-4-6` | being | `en:be` |
| `story-2-6` | had | `en:have-auxiliary` |
| `story-3-3` | had | `en:have-auxiliary` |
| `story-4-2` | did | `en:do-aux` |
| `story-5-3` | did | `en:do-aux` |
| `story-5-5` | had | `en:have-auxiliary` |

### Look At Her Now

`songId`: `selena-gomez-look-at-her-now` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 19 ← 19 · `storySongWords`: 80/90 (225 bold) ← 82/90 (235 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | looked | `en:look` |
| `story-2-1` | trust | `en:trust` |
| `story-4-1` | things | `en:thing` |
| `story-4-2` | being | `en:be` |
| `story-3-5` | did | `en:do-aux` |
| `story-4-1` | does, | `en:do-aux` |
| `story-4-2` | are | `en:be` |
| `story-4-2` | is | `en:be` |
| `story-5-1` | did | `en:do-aux` |
| `story-6-1` | did | `en:do-aux` |

### Lose You To Love Me

`songId`: `selena-gomez-lose-you-to-love-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 27 ← 27 · `storySongWords`: 64/79 (135 bold) ← 66/79 (141 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-1` | makes | `en:make` |
| `story-2-3` | because | `en:because` |
| `story-2-6` | love | `en:love` |
| `story-6-6` | would | `en:would` |
| `story-2-6` | making | `en:make` |
| `story-6-8` | losing | `en:lose` |

### My Mind & Me

`songId`: `selena-gomez-my-mind-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 26 ← 26 · `storySongWords`: 73/90 (198 bold) ← 75/90 (215 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-5` | stories | `en:story` |
| `story-2-3` | do | `en:do` |
| `story-2-6` | can | `en:can` |
| `story-3-4` | can | `en:can` |
| `story-4-1` | can | `en:can` |
| `story-4-5` | knows | `en:know` |
| `story-4-5` | feeling | `en:feel` |
| `story-5-4` | change. | `en:change` |
| `story-5-6` | do | `en:do` |
| `story-5-8` | can | `en:can` |
| `story-6-5` | knows | `en:know` |
| `story-6-6` | can | `en:can` |
| `story-1-3` | felt | `en:feel` |
| `story-1-7` | does | `en:do` |
| `story-4-5` | does | `en:do` |
| `story-5-3` | felt | `en:feel` |
| `story-6-2` | does | `en:do` |

### Naturally

`songId`: `selena-gomez-naturally` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 57 ← 57 · `storySongWords`: 58/62 (152 bold) ← 58/62 (153 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-1` | being | `en:be` |

### People You Know

`songId`: `selena-gomez-people-you-know` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 27 ← 27 · `storySongWords`: 54/61 (137 bold) ← 55/61 (142 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-1` | do. | `en:do-auxiliary` |
| `story-3-2` | are | `en:be` |
| `story-3-7` | did | `en:do-auxiliary` |
| `story-5-2` | more | `en:much` |
| `story-5-4` | done | `en:do-auxiliary` |

### Rare

`songId`: `selena-gomez-rare` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 48 ← 48 · `storySongWords`: 60/78 (166 bold) ← 60/78 (177 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-1` | doing | `en:do` |
| `story-2-2` | does | `en:do` |
| `story-2-3` | does | `en:do` |
| `story-2-3` | making | `en:make` |
| `story-2-5` | had | `en:have-auxiliary` |
| `story-2-8` | did | `en:do` |
| `story-3-8` | had | `en:have-auxiliary` |
| `story-4-4` | felt | `en:feel` |
| `story-5-2` | has | `en:have-auxiliary` |
| `story-5-5` | does | `en:do` |
| `story-6-2` | has | `en:have` |

### Round & Round

`songId`: `selena-gomez-round-round` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 21 ← 21 · `storySongWords`: 74/87 (194 bold) ← 75/87 (202 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-3` | be | `en:be` |
| `story-2-5` | have | `en:have-auxiliary` |
| `story-4-4` | closer | `en:close` |
| `story-5-2` | Be | `en:be` |
| `story-2-4` | does | `en:do` |
| `story-3-4` | has | `en:have-auxiliary` |
| `story-3-8` | does | `en:do` |
| `story-6-2` | has | `en:have-auxiliary` |

### Selfish Love (with Selena Gomez)

`songId`: `selena-gomez-selfish-love-with-selena-gomez` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 35 ← 35 · `storySongWords`: 29/35 (65 bold) ← 30/35 (69 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-2` | over | `en:over` |
| `story-1-4` | did | `en:do-aux` |
| `story-3-5` | did | `en:do-aux` |
| `story-4-6` | did | `en:do-aux` |

### Single Soon

`songId`: `selena-gomez-single-soon` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 66 ← 66 · `storySongWords`: 72/79 (189 bold) ← 73/79 (212 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-6` | to | `en:to` |
| `story-1-8` | to | `en:to` |
| `story-2-2` | pockets. | `en:pocket` |
| `story-2-8` | single | `en:single` |
| `story-3-1` | to | `en:to` |
| `story-3-2` | to | `en:to` |
| `story-3-5` | to | `en:to` |
| `story-3-6` | to | `en:to` |
| `story-4-2` | to | `en:to` |
| `story-4-3` | to | `en:to` |
| `story-4-6` | to | `en:to` |
| `story-4-7` | to | `en:to` |
| `story-4-8` | to | `en:to` |
| `story-5-5` | to | `en:to` |
| `story-5-7` | well, | `en:well` |
| `story-5-8` | to | `en:to` |
| `story-6-7` | to | `en:to` |
| `story-1-5` | does | `en:do` |
| `story-1-6` | does | `en:do` |
| `story-1-7` | has | `en:have` |
| `story-1-8` | does | `en:do` |
| `story-2-4` | has | `en:have` |
| `story-3-8` | does | `en:do` |

### Who Says

`songId`: `selena-gomez-who-says` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 38 ← 38 · `storySongWords`: 72/88 (206 bold) ← 76/88 (218 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | about | `en:about` |
| `story-2-6` | will | `en:will` |
| `story-2-7` | about | `en:about` |
| `story-4-3` | Do | `en:do` |
| `story-4-6` | about | `en:about` |
| `story-4-6` | working | `en:work` |
| `story-4-7` | about | `en:about` |
| `story-3-1` | seen. | `en:see` |
| `story-3-7` | better | `en:good` |
| `story-4-2` | does | `en:do` |
| `story-5-6` | does | `en:do` |
| `story-5-7` | has | `en:have-auxiliary` |

### Younger And Hotter Than Me

`songId`: `selena-gomez-younger-and-hotter-than-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 17 ← 17 · `storySongWords`: 60/74 (160 bold) ← 60/74 (167 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-4-8` | looked | `en:look` |
| `story-6-1` | looking | `en:look` |
| `story-1-2` | had | `en:have-auxiliary` |
| `story-1-4` | had | `en:have-auxiliary` |
| `story-1-7` | had | `en:have-auxiliary` |
| `story-2-7` | had | `en:have-auxiliary` |
| `story-5-2` | had | `en:have-auxiliary` |


## ۴. موارد مرزی — توکن‌هایی که عمداً وصل نشدند

قاعده: وصل فقط برای **همان سرواژهٔ کارت** (با هر معنایش، شامل شکل‌های صرفی). هم‌نویس، واژهٔ مشتق و کارتِ بیگانه وصل نمی‌شود.

### A Year Without Rain

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-5-5` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |
| `story-5-1` | lives | — | «lives» فعلِ live (زندگی کردن/سکونت داشتن) است؛ کارت `en:life` اسم است |

### Come & Get It

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-2` | evening | `en:even` | «evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even» |
| `story-5-1` | evening | `en:even` | «evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even» |
| `story-5-5` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |
| `story-5-5` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |

### It Ain't Me (with Selena Gomez)

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-2-6` | driver | `en:drive` | اسمِ فاعلی «driver» (راننده) واژهٔ دیگری است، نه فعل «drive» |

### Kill Em With Kindness

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-6` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |
| `story-2-2` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |

### Let Me Get Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-2-8` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |

### Look At Her Now

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-5-4` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |
| `story-5-4` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |

### Lose You To Love Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-2` | maker. | `en:make` | «maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است |
| `story-1-8` | maker | `en:make` | «maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است |
| `story-1-8` | liked | `en:like` | اینجا «liked» فعل است (دوست داشت)؛ کارت `en:like` حرف اضافه/حرف ربط است |
| `story-3-7` | maker. | `en:make` | «maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است |
| `story-4-2` | maker, | `en:make` | «maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است |
| `story-5-1` | used | `en:us` | «used» (استفاده کرد) فعلِ use است؛ کارت `en:us` ضمیر است |
| `story-5-7` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |
| `story-5-7` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |

### My Mind & Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-4-7` | like | `en:like` | اینجا «like» فعل است (would like = خواستن)؛ کارت `en:like` حرف اضافه/حرف ربط است |

### Naturally

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-5-1` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |

### Rare

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-1` | evening | `en:even` | «evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even» |
| `story-3-2` | evening. | `en:even` | «evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even» |

### Selfish Love (with Selena Gomez)

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-3-3` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |

### Single Soon

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-3` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-1-8` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-2-1` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-2-2` | tear | `en:tear` | «tear» در داستان «پاره‌شدگی» است؛ کارت `en:tear` اشکِ چشم است |
| `story-2-2` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |
| `story-3-2` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-3-5` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-4-1` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-4-2` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-4-2` | her. | `en:he` | possessive form, not the pronoun card |
| `story-4-5` | her. | `en:he` | possessive form, not the pronoun card |
| `story-4-6` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-5-2` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |
| `story-6-5` | her | `en:he` | «her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده |

### Who Says

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-2-4` | its | `en:it` | «its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it` |
| `story-3-5` | Its | `en:it` | possessive form, not the pronoun card |

### Younger And Hotter Than Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-4-5` | as | `en:a` | «as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است |


## ۵. دو QUALITY باقی‌مانده

| آهنگ | QUALITY | دلیل |
| --- | --- | --- |
| Single Soon | `"tear" (story-2-2) is the song word "en:tear" but has no lexemeId` | کارت `en:tear` «اشک» است؛ داستان: `There is a tear in one of its pockets` (پارگی). |
| My Mind & Me | `"like" (story-4-7) is the song word "en:like" but has no lexemeId` | کارت `en:like` حرف اضافه است؛ داستان: `if she would like a quiet minute` (فعلِ خواستن). |

گزینه‌ها (به‌همراه پیشنهاد) در `SONG_UPDATE_REPORT.md` بخش ۶ آمده است. پیشنهاد: همین‌طور بماند.

## ۶. داستان‌هایی با بیش از ۴۰٪ Bold

A Year Without Rain (۵۲.۹٪)، Look At Her Now (۵۱.۴٪)، Who Says (۴۸.۷٪)، Single Soon (۴۷.۳٪)، My Mind & Me (۴۷.۰٪)، Come & Get It (۴۶.۷٪)، Younger And Hotter Than Me (۴۶.۰٪)، Round & Round (۴۴.۷٪)، Naturally (۴۳.۷٪). دلیل: واژه‌های پرکاربرد (`be`، `do`، `have`، `the`، `I`، `you`) کارت دارند و در لیریک شنیده می‌شوند، پس طبق قاعده Bold می‌شوند. هیچ آهنگی «واژهٔ آهنگِ کم» نداشت که نیاز به بازنویسی داشته باشد.

## ۷. توکن‌هایی که در متن سطر پیدا نمی‌شوند

هیچ (`is not found in the line text` صفر است).

## ۸. واژه‌های لیریک بدون کارت

`Bowery`، `Libertines`، `Sharpie`، `X`، `DJ`، `Snake` و صداهای آوازی. کارت نساختم؛ فقط گزارش شد.

## ۹. QUALITYهای غیرمرتبطِ از قبل موجود

هیچ QUALITY دیگری (غیر از ۴۷ موردِ بالا) در این ۱۶ فایل نبود.
