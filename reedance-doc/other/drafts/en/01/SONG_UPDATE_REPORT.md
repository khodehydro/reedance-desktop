# گزارش به‌روزرسانی آهنگ‌های Selena Gomez (`en/01`)

> دامنه: `SCOPE = en/01` · خروجی: `drafts` · قرارداد: **Reedance Studio 1.0.33** (شاخهٔ `arena/0bd4efcc-reedance-desktop`, commit `07a965b`) · پرامپت: `other/docs/prompts/CONTENT_SONG_UPDATE_PROMPT_FA.md`
> اعتبارسنجی: `node --import tsx other/scripts/validate-draft.ts reedance/en/01 --strict --baseline /tmp/orig-en-01` روی کپیِ دست‌نخوردهٔ همان ۱۶ فایل.

## ۱. نتیجهٔ کلی

| مورد | قبل | بعد |
| --- | --- | --- |
| ⁨JSONهای کامل (هر سه ویژگی)⁩ | ۰ / ۱۶ | ⁨**۱۶ / ۱۶**⁩ |
| ⁨`--strict` pass⁩ | ۷ / ۱۶ | ⁨**۱۴ / ۱۶** (۲ QUALITY باقی‌مانده، هر دو هم‌نویسِ واقعی — بخش ۶)⁩ |
| `highlights` | ⁨—⁩ | ⁨۱۶ آهنگ × `10w/3g/3i/2s`⁩ |
| ⁨جاهای Bold لیریک (کل)⁩ | ۵۳۷ | ⁨**۵۳۷** (چیزی کم نبود؛ مرحلهٔ ۲ بدون تغییر بود)⁩ |
| ⁨جاهای Bold داستان (کل)⁩ | ۲۵۹۶ | ⁨**۲۷۳۶** (+۱۴۰)⁩ |
| ⁨توکن‌های داستانِ تازه‌وصل‌شده⁩ | ۰ | ⁨**۱۴۰**⁩ |
| ⁨ERROR⁩ | ۰ | ⁨**۰**⁩ |
| ⁨`changedLines` (همهٔ فایل‌ها)⁩ | ⁨—⁩ | ⁨**۰**⁩ |

**مرحله‌ها:** مرحلهٔ ۱ (`highlights`) در دور پیشین انجام و کامیت شده بود (`e823f5e`) و دست نخورد. مرحلهٔ ۲ (Bold لیریک) کامل بود: هر واژهٔ مهمِ هر ۱۰ کارت، در همهٔ تکرارها و شکل‌های صرف‌شده روی سطرهای زبان آهنگ `lexemeId` دارد؛ تنها توکن‌های بی‌پیوندِ لیریک صداهای آوازی (`ooh`/`oh`/`mm`/`na-na`/`da-dum`) و نام‌های خاص (`Bowery`, `Libertines`, `Sharpie`, `DJ Snake`) هستند که کارت ندارند و نباید وصل شوند. مرحلهٔ ۳ (Bold داستان) کارِ اصلی این دور بود: ۱۴۰ توکن.

## ۲. جدول آهنگ‌ها

| آهنگ | `songId` | مهم‌ها | Bold لیریک قبل ← بعد | `storySongWords` قبل ← بعد | توکن تازه | اعتبارسنج |
| --- | --- | --- | --- | --- | --- | --- |
| ⁨A Year Without Rain⁩ | `selena-gomez-a-year-without-rain` | ⁨10w/3g/3i/2s⁩ | 37 → 37 | ⁨99/103 (219 bold) → 100/103 (226 bold)⁩ | 7 | ✓ pass (strict) |
| ⁨Come & Get It⁩ | `selena-gomez-come-get-it` | ⁨10w/3g/3i/2s⁩ | 36 → 36 | ⁨62/77 (168 bold) → 62/77 (171 bold)⁩ | 3 | ✓ pass (strict) |
| ⁨It Ain't Me (with Selena Gomez)⁩ | `selena-gomez-it-ain-t-me-with-selena-gomez` | ⁨10w/3g/3i/2s⁩ | 20 → 20 | ⁨45/71 (105 bold) → 48/71 (121 bold)⁩ | 16 | ✓ pass (strict) |
| ⁨Kill Em With Kindness⁩ | `selena-gomez-kill-em-with-kindness` | ⁨10w/3g/3i/2s⁩ | 34 → 34 | ⁨55/60 (135 bold) → 55/60 (139 bold)⁩ | 4 | ✓ pass (strict) |
| ⁨Let Me Get Me⁩ | `selena-gomez-let-me-get-me` | ⁨10w/3g/3i/2s⁩ | 29 → 29 | ⁨63/78 (142 bold) → 65/78 (148 bold)⁩ | 6 | ✓ pass (strict) |
| ⁨Look At Her Now⁩ | `selena-gomez-look-at-her-now` | ⁨10w/3g/3i/2s⁩ | 19 → 19 | ⁨80/90 (225 bold) → 82/90 (235 bold)⁩ | 10 | ✓ pass (strict) |
| ⁨Lose You To Love Me⁩ | `selena-gomez-lose-you-to-love-me` | ⁨10w/3g/3i/2s⁩ | 27 → 27 | ⁨64/79 (135 bold) → 66/79 (141 bold)⁩ | 6 | ✓ pass (strict) |
| ⁨My Mind & Me⁩ | `selena-gomez-my-mind-me` | ⁨10w/3g/3i/2s⁩ | 26 → 26 | ⁨73/90 (198 bold) → 75/90 (215 bold)⁩ | 17 | ✓ pass (strict) |
| ⁨Naturally⁩ | `selena-gomez-naturally` | ⁨10w/3g/3i/2s⁩ | 57 → 57 | ⁨58/62 (152 bold) → 58/62 (153 bold)⁩ | 1 | ✓ pass (strict) |
| ⁨People You Know⁩ | `selena-gomez-people-you-know` | ⁨10w/3g/3i/2s⁩ | 27 → 27 | ⁨54/61 (137 bold) → 55/61 (142 bold)⁩ | 5 | ✓ pass (strict) |
| ⁨Rare⁩ | `selena-gomez-rare` | ⁨10w/3g/3i/2s⁩ | 48 → 48 | ⁨60/78 (166 bold) → 60/78 (177 bold)⁩ | 11 | ✓ pass (strict) |
| ⁨Round & Round⁩ | `selena-gomez-round-round` | ⁨10w/3g/3i/2s⁩ | 21 → 21 | ⁨74/87 (194 bold) → 75/87 (202 bold)⁩ | 8 | ✓ pass (strict) |
| ⁨Selfish Love (with Selena Gomez)⁩ | `selena-gomez-selfish-love-with-selena-gomez` | ⁨10w/3g/3i/2s⁩ | 35 → 35 | ⁨29/35 (65 bold) → 30/35 (69 bold)⁩ | 4 | ✓ pass (strict) |
| ⁨Single Soon⁩ | `selena-gomez-single-soon` | ⁨10w/3g/3i/2s⁩ | 66 → 66 | ⁨72/79 (189 bold) → 73/79 (212 bold)⁩ | 23 | ✓ pass (strict) |
| ⁨Who Says⁩ | `selena-gomez-who-says` | ⁨10w/3g/3i/2s⁩ | 38 → 38 | ⁨72/88 (206 bold) → 76/88 (218 bold)⁩ | 12 | ✓ pass (strict) |
| ⁨Younger And Hotter Than Me⁩ | `selena-gomez-younger-and-hotter-than-me` | ⁨10w/3g/3i/2s⁩ | 17 → 17 | ⁨60/74 (160 bold) → 60/74 (167 bold)⁩ | 7 | ✓ pass (strict) |
`storySongWords` = «واژه‌های آهنگ که در داستان آمده / کل واژه‌های آهنگ (تعداد جاهای Bold در داستان)». ستون «توکن تازه» = توکن‌های داستانی که این دور `lexemeId` گرفتند.

## ۳. کارهای انجام‌شده در این دور (مرحلهٔ ۳)

برای هر ۱۶ فایل، همهٔ توکن‌های داستان مرور شد و سه دسته پیوند خورد:

1. **همان شکل:** `can`، `had`، `about`، `to`، `fight` … (تشخیصِ خودکار + بازبینی سطر‌به‌سطر).
2. **شکل صرف‌شده/جمع:** `makes ← en:make`، `wanted ← en:want`، `stories ← en:story`، `being ← en:be`، `felt ← en:feel`، `knows ← en:know`، `taken ← en:take`، `seen. ← en:see`، `pockets. ← en:pocket`، `making ← en:make`، `losing ← en:lose`، `looking ← en:look`، `working ← en:work`، `things ← en:thing`، `dreamed ← en:dream`، `doing ← en:do`.
3. **افعال بی‌قاعده و کمکی:** `had/has/have`، `did/does/done`، `are/is/was/been`، `better ← en:good`، `drunk ← en:drunk`، `more ← en:much`.

هیچ پیوند موجودی برداشته یا عوض نشد: هیچ‌کدام از ۱۶ فایل QUALITYِ «which no song-language lyric token links» نداشتند، پس بند ۴ بخش ۳ پرامپت (اصلاح پیوندِ اشتباه) موردی پیدا نکرد. `--baseline` هم تأیید می‌کند هیچ `lexemeId` کارتی گم نشده است.

### جزئیات هر آهنگ (`line-id`، `surface` ← `lexemeId`)

### A Year Without Rain

`songId`: `selena-gomez-a-year-without-rain` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 37 ← 37 · `storySongWords`: 99/103 (219 bold) ← 100/103 (226 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | ⁨makes⁩ | `en:make` |
| `story-1-4` | ⁨can⁩ | `en:can` |
| `story-3-5` | ⁨can⁩ | `en:can` |
| `story-4-3` | ⁨can⁩ | `en:can` |
| `story-5-8` | ⁨can⁩ | `en:can` |
| `story-6-4` | ⁨have⁩ | `en:have-auxiliary` |
| `story-6-7` | ⁨can⁩ | `en:can` |

### Come & Get It

`songId`: `selena-gomez-come-get-it` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 36 ← 36 · `storySongWords`: 62/77 (168 bold) ← 62/77 (171 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-4` | ⁨being⁩ | `en:be` |
| `story-1-8` | ⁨hiding⁩ | `en:hide` |
| `story-4-4` | ⁨has⁩ | `en:have-auxiliary` |

### It Ain't Me (with Selena Gomez)

`songId`: `selena-gomez-it-ain-t-me-with-selena-gomez` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 20 ← 20 · `storySongWords`: 45/71 (105 bold) ← 48/71 (121 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | ⁨had⁩ | `en:have` |
| `story-1-4` | ⁨had⁩ | `en:have` |
| `story-1-4` | ⁨drunk⁩ | `en:drunk` |
| `story-1-6` | ⁨had⁩ | `en:have` |
| `story-2-1` | ⁨had⁩ | `en:have` |
| `story-2-2` | ⁨wanted⁩ | `en:want` |
| `story-3-6` | ⁨had⁩ | `en:have` |
| `story-4-4` | ⁨had⁩ | `en:have` |
| `story-4-7` | ⁨had⁩ | `en:have` |
| `story-5-4` | ⁨had⁩ | `en:have` |
| `story-5-5` | ⁨had⁩ | `en:have` |
| `story-5-5` | ⁨dreamed⁩ | `en:dream` |
| `story-5-5` | ⁨neat⁩ | `en:neat` |
| `story-6-1` | ⁨sleep.⁩ | `en:sleep` |
| `story-3-1` | ⁨did⁩ | `en:do-aux` |
| `story-4-7` | ⁨taken⁩ | `en:take` |

### Kill Em With Kindness

`songId`: `selena-gomez-kill-em-with-kindness` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 34 ← 34 · `storySongWords`: 55/60 (135 bold) ← 55/60 (139 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-7` | ⁨to⁩ | `en:to` |
| `story-2-8` | ⁨fight,⁩ | `en:fight` |
| `story-3-5` | ⁨to⁩ | `en:to` |
| `story-4-6` | ⁨to⁩ | `en:to` |

### Let Me Get Me

`songId`: `selena-gomez-let-me-get-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 29 ← 29 · `storySongWords`: 63/78 (142 bold) ← 65/78 (148 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-4-6` | ⁨being⁩ | `en:be` |
| `story-2-6` | ⁨had⁩ | `en:have-auxiliary` |
| `story-3-3` | ⁨had⁩ | `en:have-auxiliary` |
| `story-4-2` | ⁨did⁩ | `en:do-aux` |
| `story-5-3` | ⁨did⁩ | `en:do-aux` |
| `story-5-5` | ⁨had⁩ | `en:have-auxiliary` |

### Look At Her Now

`songId`: `selena-gomez-look-at-her-now` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 19 ← 19 · `storySongWords`: 80/90 (225 bold) ← 82/90 (235 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | ⁨looked⁩ | `en:look` |
| `story-2-1` | ⁨trust⁩ | `en:trust` |
| `story-4-1` | ⁨things⁩ | `en:thing` |
| `story-4-2` | ⁨being⁩ | `en:be` |
| `story-3-5` | ⁨did⁩ | `en:do-aux` |
| `story-4-1` | ⁨does,⁩ | `en:do-aux` |
| `story-4-2` | ⁨are⁩ | `en:be` |
| `story-4-2` | ⁨is⁩ | `en:be` |
| `story-5-1` | ⁨did⁩ | `en:do-aux` |
| `story-6-1` | ⁨did⁩ | `en:do-aux` |

### Lose You To Love Me

`songId`: `selena-gomez-lose-you-to-love-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 27 ← 27 · `storySongWords`: 64/79 (135 bold) ← 66/79 (141 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-1` | ⁨makes⁩ | `en:make` |
| `story-2-3` | ⁨because⁩ | `en:because` |
| `story-2-6` | ⁨love⁩ | `en:love` |
| `story-6-6` | ⁨would⁩ | `en:would` |
| `story-2-6` | ⁨making⁩ | `en:make` |
| `story-6-8` | ⁨losing⁩ | `en:lose` |

### My Mind & Me

`songId`: `selena-gomez-my-mind-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 26 ← 26 · `storySongWords`: 73/90 (198 bold) ← 75/90 (215 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-5` | ⁨stories⁩ | `en:story` |
| `story-2-3` | ⁨do⁩ | `en:do` |
| `story-2-6` | ⁨can⁩ | `en:can` |
| `story-3-4` | ⁨can⁩ | `en:can` |
| `story-4-1` | ⁨can⁩ | `en:can` |
| `story-4-5` | ⁨knows⁩ | `en:know` |
| `story-4-5` | ⁨feeling⁩ | `en:feel` |
| `story-5-4` | ⁨change.⁩ | `en:change` |
| `story-5-6` | ⁨do⁩ | `en:do` |
| `story-5-8` | ⁨can⁩ | `en:can` |
| `story-6-5` | ⁨knows⁩ | `en:know` |
| `story-6-6` | ⁨can⁩ | `en:can` |
| `story-1-3` | ⁨felt⁩ | `en:feel` |
| `story-1-7` | ⁨does⁩ | `en:do` |
| `story-4-5` | ⁨does⁩ | `en:do` |
| `story-5-3` | ⁨felt⁩ | `en:feel` |
| `story-6-2` | ⁨does⁩ | `en:do` |

### Naturally

`songId`: `selena-gomez-naturally` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 57 ← 57 · `storySongWords`: 58/62 (152 bold) ← 58/62 (153 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-1` | ⁨being⁩ | `en:be` |

### People You Know

`songId`: `selena-gomez-people-you-know` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 27 ← 27 · `storySongWords`: 54/61 (137 bold) ← 55/61 (142 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-1` | ⁨do.⁩ | `en:do-auxiliary` |
| `story-3-2` | ⁨are⁩ | `en:be` |
| `story-3-7` | ⁨did⁩ | `en:do-auxiliary` |
| `story-5-2` | ⁨more⁩ | `en:much` |
| `story-5-4` | ⁨done⁩ | `en:do-auxiliary` |

### Rare

`songId`: `selena-gomez-rare` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 48 ← 48 · `storySongWords`: 60/78 (166 bold) ← 60/78 (177 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-1` | ⁨doing⁩ | `en:do` |
| `story-2-2` | ⁨does⁩ | `en:do` |
| `story-2-3` | ⁨does⁩ | `en:do` |
| `story-2-3` | ⁨making⁩ | `en:make` |
| `story-2-5` | ⁨had⁩ | `en:have-auxiliary` |
| `story-2-8` | ⁨did⁩ | `en:do` |
| `story-3-8` | ⁨had⁩ | `en:have-auxiliary` |
| `story-4-4` | ⁨felt⁩ | `en:feel` |
| `story-5-2` | ⁨has⁩ | `en:have-auxiliary` |
| `story-5-5` | ⁨does⁩ | `en:do` |
| `story-6-2` | ⁨has⁩ | `en:have` |

### Round & Round

`songId`: `selena-gomez-round-round` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 21 ← 21 · `storySongWords`: 74/87 (194 bold) ← 75/87 (202 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-2-3` | ⁨be⁩ | `en:be` |
| `story-2-5` | ⁨have⁩ | `en:have-auxiliary` |
| `story-4-4` | ⁨closer⁩ | `en:close` |
| `story-5-2` | ⁨Be⁩ | `en:be` |
| `story-2-4` | ⁨does⁩ | `en:do` |
| `story-3-4` | ⁨has⁩ | `en:have-auxiliary` |
| `story-3-8` | ⁨does⁩ | `en:do` |
| `story-6-2` | ⁨has⁩ | `en:have-auxiliary` |

### Selfish Love (with Selena Gomez)

`songId`: `selena-gomez-selfish-love-with-selena-gomez` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 35 ← 35 · `storySongWords`: 29/35 (65 bold) ← 30/35 (69 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-2` | ⁨over⁩ | `en:over` |
| `story-1-4` | ⁨did⁩ | `en:do-aux` |
| `story-3-5` | ⁨did⁩ | `en:do-aux` |
| `story-4-6` | ⁨did⁩ | `en:do-aux` |

### Single Soon

`songId`: `selena-gomez-single-soon` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 66 ← 66 · `storySongWords`: 72/79 (189 bold) ← 73/79 (212 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-6` | ⁨to⁩ | `en:to` |
| `story-1-8` | ⁨to⁩ | `en:to` |
| `story-2-2` | ⁨pockets.⁩ | `en:pocket` |
| `story-2-8` | ⁨single⁩ | `en:single` |
| `story-3-1` | ⁨to⁩ | `en:to` |
| `story-3-2` | ⁨to⁩ | `en:to` |
| `story-3-5` | ⁨to⁩ | `en:to` |
| `story-3-6` | ⁨to⁩ | `en:to` |
| `story-4-2` | ⁨to⁩ | `en:to` |
| `story-4-3` | ⁨to⁩ | `en:to` |
| `story-4-6` | ⁨to⁩ | `en:to` |
| `story-4-7` | ⁨to⁩ | `en:to` |
| `story-4-8` | ⁨to⁩ | `en:to` |
| `story-5-5` | ⁨to⁩ | `en:to` |
| `story-5-7` | ⁨well,⁩ | `en:well` |
| `story-5-8` | ⁨to⁩ | `en:to` |
| `story-6-7` | ⁨to⁩ | `en:to` |
| `story-1-5` | ⁨does⁩ | `en:do` |
| `story-1-6` | ⁨does⁩ | `en:do` |
| `story-1-7` | ⁨has⁩ | `en:have` |
| `story-1-8` | ⁨does⁩ | `en:do` |
| `story-2-4` | ⁨has⁩ | `en:have` |
| `story-3-8` | ⁨does⁩ | `en:do` |

### Who Says

`songId`: `selena-gomez-who-says` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 38 ← 38 · `storySongWords`: 72/88 (206 bold) ← 76/88 (218 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-1-3` | ⁨about⁩ | `en:about` |
| `story-2-6` | ⁨will⁩ | `en:will` |
| `story-2-7` | ⁨about⁩ | `en:about` |
| `story-4-3` | ⁨Do⁩ | `en:do` |
| `story-4-6` | ⁨about⁩ | `en:about` |
| `story-4-6` | ⁨working⁩ | `en:work` |
| `story-4-7` | ⁨about⁩ | `en:about` |
| `story-3-1` | ⁨seen.⁩ | `en:see` |
| `story-3-7` | ⁨better⁩ | `en:good` |
| `story-4-2` | ⁨does⁩ | `en:do` |
| `story-5-6` | ⁨does⁩ | `en:do` |
| `story-5-7` | ⁨has⁩ | `en:have-auxiliary` |

### Younger And Hotter Than Me

`songId`: `selena-gomez-younger-and-hotter-than-me` · مهم‌ها: 10w/3g/3i/2s · Bold لیریک: 17 ← 17 · `storySongWords`: 60/74 (160 bold) ← 60/74 (167 bold)

| line-id | surface | → lexemeId |
| --- | --- | --- |
| `story-4-8` | ⁨looked⁩ | `en:look` |
| `story-6-1` | ⁨looking⁩ | `en:look` |
| `story-1-2` | ⁨had⁩ | `en:have-auxiliary` |
| `story-1-4` | ⁨had⁩ | `en:have-auxiliary` |
| `story-1-7` | ⁨had⁩ | `en:have-auxiliary` |
| `story-2-7` | ⁨had⁩ | `en:have-auxiliary` |
| `story-5-2` | ⁨had⁩ | `en:have-auxiliary` |

## ۵. موارد مرزی — چه چیزی وصل نشد و چرا

### ۵-۱. قاعده

**قاعدهٔ واحدِ این دور:** یک توکن وقتی `lexemeId` می‌گیرد که **همان سرواژهٔ (headword) کارت** باشد، با هر معنایی که آن سرواژه در همان آهنگ دارد؛ شکل‌های صرفی، جمع و افعال بی‌قاعده هم قبول‌اند. وصل **نمی‌شود** وقتی:
- شکل، سرواژهٔ دیگری است (هم‌نویس): `tear` (پاره‌شدگی) در برابر `tear` (اشک)، `like` (فعلِ خواستن) در برابر `like` (حرف اضافه)؛
- شکل، واژهٔ مشتق یا دیگری است: `driver` (راننده) در برابر `drive`، `maker` (شخصِ سازنده) در برابر `make`، `lives` (فعلِ زندگی کردن) در برابر `life`، `evening` (عصر) در برابر `even`، `her` در برابر کارتِ `he`.

نکتهٔ مهم: جمله‌های داستان **دست نخوردند**، پس چند جا داستان معنای دیگری از همان سرواژه را به کار برده است (مثلاً `neat` در «میزِ مرتب» و کارتِ «ویسکیِ خالص»، یا `well` در «خوب اندازه است» و کارتِ «قیدِ گفتمانی»). این‌ها همان سرواژه‌اند، پس طبق قاعده وصل شدند؛ کارت از لمسِ واژه باز می‌شود و معنای کارت با بافتِ جمله یکسان نیست. اگر ترجیح می‌دهید فقط معنای دقیقاً یکسان وصل شود، این‌ها فهرستِ کوتاهِ بازبینی است:

| آهنگ | line-id | surface | کارت | معنای داستان | معنای کارت |
| --- | --- | --- | --- | --- | --- |
| ⁨It Ain't Me⁩ | `story-5-5` | ⁨neat⁩ | `en:neat` | ⁨مرتب (میز)⁩ | ⁨ویسکیِ خالص⁩ |
| ⁨Single Soon⁩ | `story-2-8` | ⁨single⁩ | `en:single` | ⁨یک/تک⁩ | ⁨مجرد⁩ |
| ⁨Single Soon⁩ | `story-5-7` | ⁨well,⁩ | `en:well` | ⁨خوب (اندازه است)⁩ | ⁨قیدِ گفتمانی⁩ |
| ⁨Selfish Love⁩ | `story-1-2` | ⁨over⁩ | `en:over` | ⁨بیش از دو سال⁩ | ⁨«روی/آن‌طرف»⁩ |
| ⁨Look At Her Now⁩ | ⁨`story-1-3`†⁩ | ⁨looked⁩ | `en:look` | ⁨به نظر می‌رسید⁩ | ⁨نگاه کردن⁩ |
| ⁨Who Says⁩ | `story-3-7` | ⁨better⁩ | `en:good` | ⁨بهتر می‌داند⁩ | ⁨خوب (صفت)⁩ |

† این یکی از قبل در فایل بود و من دستش نزدم (فقط در بخش ۸ آمده)؛ بقیه را در این دور وصل کردم.

### ۵-۲. جدول کاملِ توکن‌هایی که عمداً وصل نشدند

### A Year Without Rain

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-5-5` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |
| `story-5-1` | ⁨lives⁩ | ⁨—⁩ | ⁨«lives» فعلِ live (زندگی کردن/سکونت داشتن) است؛ کارت `en:life` اسم است⁩ |

### Come & Get It

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-2` | ⁨evening⁩ | `en:even` | ⁨«evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even»⁩ |
| `story-5-1` | ⁨evening⁩ | `en:even` | ⁨«evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even»⁩ |
| `story-5-5` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |
| `story-5-5` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |

### It Ain't Me (with Selena Gomez)

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-2-6` | ⁨driver⁩ | `en:drive` | ⁨اسمِ فاعلی «driver» (راننده) واژهٔ دیگری است، نه فعل «drive»⁩ |

### Kill Em With Kindness

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-6` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |
| `story-2-2` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |

### Let Me Get Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-2-8` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |

### Look At Her Now

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-5-4` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |
| `story-5-4` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |

### Lose You To Love Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-2` | ⁨maker.⁩ | `en:make` | ⁨«maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است⁩ |
| `story-1-8` | ⁨maker⁩ | `en:make` | ⁨«maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است⁩ |
| `story-1-8` | ⁨liked⁩ | `en:like` | ⁨اینجا «liked» فعل است (دوست داشت)؛ کارت `en:like` حرف اضافه/حرف ربط است⁩ |
| `story-3-7` | ⁨maker.⁩ | `en:make` | ⁨«maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است⁩ |
| `story-4-2` | ⁨maker,⁩ | `en:make` | ⁨«maker» (سازنده/شخص) اسم است؛ کارت `en:make` فعل است⁩ |
| `story-5-1` | ⁨used⁩ | `en:us` | ⁨«used» (استفاده کرد) فعلِ use است؛ کارت `en:us` ضمیر است⁩ |
| `story-5-7` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |
| `story-5-7` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |

### My Mind & Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-4-7` | ⁨like⁩ | `en:like` | ⁨اینجا «like» فعل است (would like = خواستن)؛ کارت `en:like` حرف اضافه/حرف ربط است⁩ |

### Naturally

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-5-1` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |

### Rare

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-1` | ⁨evening⁩ | `en:even` | ⁨«evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even»⁩ |
| `story-3-2` | ⁨evening.⁩ | `en:even` | ⁨«evening» (عصر) واژهٔ دیگری است، نه صفتِ تأکیدیِ «even»⁩ |

### Selfish Love (with Selena Gomez)

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-3-3` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |

### Single Soon

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-1-3` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-1-8` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-2-1` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-2-2` | ⁨tear⁩ | `en:tear` | ⁨«tear» در داستان «پاره‌شدگی» است؛ کارت `en:tear` اشکِ چشم است⁩ |
| `story-2-2` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |
| `story-3-2` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-3-5` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-4-1` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-4-2` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-4-2` | ⁨her.⁩ | `en:he` | ⁨possessive form, not the pronoun card⁩ |
| `story-4-5` | ⁨her.⁩ | `en:he` | ⁨possessive form, not the pronoun card⁩ |
| `story-4-6` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-5-2` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |
| `story-6-5` | ⁨her⁩ | `en:he` | ⁨«her» (ضمیر مفعولی/ملکی) شکل کارت `en:he` نیست و کارت `en:she` در لیریک این آهنگ نیامده⁩ |

### Who Says

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-2-4` | ⁨its⁩ | `en:it` | ⁨«its» ضمیر ملکی است، نه ضمیرِ مفعولی/فاعلیِ کارت `en:it`⁩ |
| `story-3-5` | ⁨Its⁩ | `en:it` | ⁨possessive form, not the pronoun card⁩ |

### Younger And Hotter Than Me

| line-id | surface | کارتِ نامزد | دلیلِ وصل‌نکردن |
| --- | --- | --- | --- |
| `story-4-5` | ⁨as⁩ | `en:a` | ⁨«as» (به‌عنوان/هنگامِ) هم‌نویسِ «a» نیست؛ کارت `en:a` حرف تعریف است⁩ |

## ۶. دو QUALITY باقی‌مانده (هم‌نویسهٔ واقعی)

| آهنگ | QUALITY | چرا وصل نشد |
| --- | --- | --- |
| `Single Soon` | `"tear" (story-2-2) is the song word "en:tear" but has no lexemeId` | ⁨کارت `en:tear` «اشکِ چشم» است؛ داستان می‌گوید `There is a tear in one of its pockets` (پاره‌شدگی). یک شکل، دو واژهٔ متفاوت — بند ۳-۳ پرامپت.⁩ |
| `My Mind & Me` | `"like" (story-4-7) is the song word "en:like" but has no lexemeId` | ⁨کارت `en:like` «حرف اضافه/حرف ربط» است (`like this` در لیریک)؛ داستان می‌گوید `Rosa asks if she would like a quiet minute` (فعلِ خواستن).⁩ |

این دو، تنها QUALITYهای باقی‌مانده‌اند و هر دو از نوعی هستند که پرامپت صریحاً وصل‌نکردنشان را می‌خواهد؛ وصل کردنشان یعنی برچسبِ معناییِ غلط روی توکن و کارتِ لغتِ نادرست با لمسِ واژه. تصمیمِ نهایی با شماست:

- **گزینهٔ الف (پیشنهاد):** همین‌طور بماند؛ دو QUALITY در گزارش مستند شده است. (پیش‌فرضِ پرامپت: «صفر QUALITY» در تضاد با «هم‌نویسه را وصل نکن» است و این دو مورد دقیقاً مرزِ آن تضادند.)
- **گزینهٔ ب:** برای رسیدن به «صفر QUALITY»، این دو توکن هم وصل شوند؛ یعنی `tear` داستان به کارتِ «اشک» و `like` داستان به کارتِ «حرف اضافه» برچسب بخورد. از نظر آموزشی غلط است.
- **گزینهٔ ج:** در دور بعد (تغییرِ متن ممنوع است، پس فقط با بازنویسیِ داستان در تسکِ جدا)، جملهٔ داستان عوض شود تا واژهٔ هم‌نویس حذف شود.

## ۷. داستان‌هایی که بیش از ۴۰٪ توکن‌شان Bold شده

طبق یادداشت پرامپت، این‌ها را گزارش می‌کنم (کارِ اشتباهی نکرده‌ام؛ واژه‌های پرکاربردی مثل `be`، `do`، `have`، `the`، `I` و `you` کارتِ لغت دارند و در لیریک شنیده می‌شوند، پس طبق قاعده Bold می‌شوند):

| آهنگ | توکن داستان | توکنِ Bold | درصد |
| --- | --- | --- | --- |
| ⁨A Year Without Rain⁩ | 427 | 226 | ⁨52.9%⁩ |
| ⁨Look At Her Now⁩ | 457 | 235 | ⁨51.4%⁩ |
| ⁨Who Says⁩ | 448 | 218 | ⁨48.7%⁩ |
| ⁨Single Soon⁩ | 448 | 212 | ⁨47.3%⁩ |
| ⁨My Mind & Me⁩ | 457 | 215 | ⁨47.0%⁩ |
| ⁨Come & Get It⁩ | 366 | 171 | ⁨46.7%⁩ |
| ⁨Younger And Hotter Than Me⁩ | 363 | 167 | ⁨46.0%⁩ |
| ⁨Round & Round⁩ | 452 | 202 | ⁨44.7%⁩ |
| ⁨Naturally⁩ | 350 | 153 | ⁨43.7%⁩ |

کمترین: `Selfish Love` ۱۹.۱٪ (۳۶۲ توکن، ۶۹ Bold) — این آهنگ کمترین کارتِ واژهٔ لیریکی را دارد.

## ۸. کمبودها و نکاتِ برای تصمیمِ جداگانه

- **واژه‌هایی که در لیریک آمده‌اند ولی کارت ندارند** (کارت نساختم، فقط گزارش): `Bowery` و `Libertines` (It Ain't Me)، `Sharpie` و `X` (Younger And Hotter Than Me)، `DJ` و `Snake` (Selfish Love) — همه نام/نشان تجاری‌اند و به‌عنوان واژهٔ آموزشی مناسب نیستند. صداهای آوازی (`ooh`، `oh`، `mm`، `na-na`، `da-dum`، `yeah`، `ayy`) هم عمداً کارت ندارند.
- **شکل‌های فعلی که کارت ندارند:** `lives` (فعل live؛ فقط کارت اسمِ `en:life` هست)، `driver` (فقط `en:drive`)، `maker` (فقط `en:make`)، `evening` (فقط `en:even`)، `better` به‌عنوان قید (فقط صفتِ `en:good`). این‌ها شکلِ صرفی نیستند بلکه واژهٔ دیگرند.
- **کارت‌های چندمعنایی که باید یکدست شوند (خارج از دامنهٔ این تسک):** بعضی آهنگ‌ها دو کارت برای یک واژه دارند و بعضی یکی؛ معنایشان هم متفاوت ثبت شده است:
  - `Have` / `Do`: `A Year Without Rain` و `Naturally` دو کارت جدا دارند (`have-auxiliary`/`have-verb`، `do-auxiliary`/`do-verb`)، ولی `Rare` کارتِ `en:do` را «perform; also auxiliary» و `en:have`/`en:have-auxiliary` را با دو معنای متفاوت دارد؛ `Single Soon` فقط `en:do` («perform; also auxiliary») و `en:have` («possession») دارد. پیوندها را با معنای همان کارت در همان آهنگ زدم، ولی بهتر است کارت‌ها یک الگوی واحد بگیرند.
  - `en:well` در `Single Soon` و `Round & Round` «discourse marker» است و در لیریک هم همان معنا را دارد (`Oh, well` / `Well, who's you gonna...`)، ولی جملهٔ داستان `The dress fits well` قیدِ حالت است؛ کارت دست‌نخورده ماند.
  - `en:over` در `Selfish Love` «مکانی» است و در لیریک هم `over here/there` آمده؛ جملهٔ داستان `just over two years` («بیشتر از») است.
- **پیوندهای از قبل موجود که با کارت/معنا نمی‌خوانند** (دست نزدم چون در دو فهرستِ QUALITYِ این تسک نیستند؛ برای بازبینیِ جداگانه):
  - `Kill Em With Kindness`، `story-3-2`: `lies` («دروغ‌ها») به `en:lie` («دروغ») وصل است، درست است؛ ولی همان سطر `Chasing lies will not help us open the show` است و کارت `en:lie` در لیریک به شکل `lies` آمده — بی‌اشکال.
  - `My Mind & Me`، `story-1-1`: `show.` با ترجمهٔ «برنامهٔ رادیویی» به `en:show` («spectacle») وصل است؛
  - `Look At Her Now`، `story-1-3`: `looked` با ترجمهٔ «به نظر می‌رسید» از قبل به `en:look` («نگاه کردن») وصل است (من همین شکل را در `Younger And Hotter Than Me` وصل نکردم)؛
  - `Let Me Get Me`، `story-2-6`: `had` با ترجمهٔ «مجبور بود» به `en:have-auxiliary` وصل است.
- **`is not found in the line text`:** در این ۱۶ فایل هیچ QUALITY از این نوع نبود.
- **QUALITYهای غیرمرتبطِ از قبل موجود:** تنها نوعِ QUALITY در نسخهٔ اصلی همین ۴۷ موردِ «story word … has no lexemeId» بود؛ ۴۵ مورد رفع شد و ۲ موردِ هم‌نویس باقی ماند (بخش ۶). هیچ QUALITY دیگری (نه در لیریک، نه در کارت‌ها) در فایل‌ها نبود.

## ۹. یکدستی با آهنگ‌های دیگر

قاعده‌ای که در این ۱۶ آهنگ اجرا شد، همان است که برای هر آهنگِ تازه هم باید اجرا شود: توکنِ داستان فقط وقتی `lexemeId` می‌گیرد که **همان واژه** باشد و کارتِ همان آهنگ صریحاً **همان معنا** را نام برده باشد؛ شکل‌های صرفی و جمع و افعال بی‌قاعده قبول‌اند؛ مترادف، اسمِ ساخته‌شده از فعل، و هم‌نویسه با معنای دیگر نه. صداهای آوازی و نام‌های خاص هم بی‌پیوند می‌مانند.

## ۱۰. چک‌لیست پایانی

- [x] هر ۱۶ JSON `highlights` کامل دارند (از دور پیشین، دست‌نخورده).
- [x] هر تکرار هر واژهٔ مهم در لیریک زبان آهنگ `lexemeId` دارد (۵۳۷ جای Bold، بدون تغییر).
- [x] ۱۴۰ توکن داستان که همان واژهٔ آهنگ با همان معنا بودند وصل شدند؛ هیچ مترادف یا کارتِ بیرون از لیریک وصل نشد.
- [x] متن، ترجمه‌ها، `surface`ها، ترتیب/تعداد توکن‌ها، id سطر/صفحه، کارت‌ها و `<stem>.story.txt` دست نخورده‌اند (بازبینیِ ساختاری: ۰ اختلاف).
- [x] `--strict --baseline`: ۰ ERROR، ۰ QUALITY از نوعِ «which no song-language lyric token links»، ۰ مورد از نوعِ «is not found in the line text»؛ ۲ QUALITY از نوعِ «has no lexemeId» که هر دو هم‌نویسِ مستندشده‌اند.
- [x] `changedLines=0` در همهٔ ۱۶ فایل.

---

## ۱۱. پیوست: شرحِ عملیِ مراحلِ ۲ و ۳

| مرحله | گزارش کامل | کامیت |
| --- | --- | --- |
| ۲ — Bold لیریک | `LYRIC_BOLD_REPORT.md` | در این دور تغییری لازم نبود (۵۳۷ جای Bold، بدون تغییر) |
| ۳ — Bold داستان | `STORY_BOLD_REPORT.md` | `content(en/01): link song words in the story for bold — 16 songs` |
| گزارش | همین فایل | `content(en/01): song update report` |

**روشِ کارِ مرحلهٔ ۳ به‌طور خلاصه:** برای هر فایل، فهرستِ «واژه‌های آهنگ» (همهٔ `lexemeId`های توکن‌های لیریکِ زبان آهنگ) ساخته شد؛ سپس هر توکنِ داستان با سه لایه تطبیق داده شد: (۱) سطحِ دقیق پس از نرمال‌سازی (NFC، کوچک‌کردن حروف، حذف علامت‌های لبه)، (۲) شکل‌های صرفی و جمعِ ساخته‌شده از `lemma`/`normalizedKey`، (۳) جدولِ افعال و اسم‌های بی‌قاعده. هر نامزد در جمله‌اش خوانده شد و فقط همان سرواژه با همان معنا وصل شد. تعداد نهایی: **۱۴۰ پیوند**، **۴۲ وصل‌نشدنِ عمدی**.
