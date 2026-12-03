# پرامپت ایجنت اندروید: یکسان‌کردن شناسهٔ دسته‌های ری‌تاک با جیسون‌های محتوا

> این فایل را کامل به ایجنتی بدهید که روی ریپوی `khodehydro/reedance-android` کار می‌کند. همهٔ مسیرها، شماره‌خط‌ها و مقادیر از شاخهٔ `arena/52f06eda-reedance-android` در کامیت `5e313c9` برداشته شده‌اند (نسخهٔ 0.1.4، versionCode 5). اگر شماره‌خط‌ها جابه‌جا شده‌اند، با جست‌وجوی متن پیدایشان کن.

---

## نقش و هدف

تو ایجنت اندروید Reedance هستی. محتوای ری‌تاک در ریپوی `khodehydro/reetalk-docs` نوشته می‌شود. Reedance Studio همان جیسون را ایمپورت می‌کند و `categoryId` آن را **بدون تغییر** در `dialogue.json` بسته می‌گذارد.

نصب‌کنندهٔ اندروید هم شرط می‌کند `categoryId` داخل بسته با شناسهٔ موضوع در کاتالوگ اپ برابر باشد (`ReeTalkInstaller.kt` خط 127):

```kotlin
require(d.s("dialogueId") == spec.id && d.s("categoryId") == spec.categoryId && d.s("targetLanguage") == spec.language)
```

`spec.categoryId` همان `topics[].id` در فایل `android/app/src/main/assets/reetalk_catalog.json` است (`ReeTalkCatalog.kt` خط 64).

**مشکل:** از پنج موضوعی که جیسون دارند، فقط موضوع ۱ با کاتالوگ جور است. بستهٔ هر سناریو در موضوع‌های ۲ تا ۵ دانلود می‌شود، ولی در `validateReeTalk` رد می‌شود و هرگز نصب نمی‌شود. استودیو این خطا را نمی‌بیند، چون کاتالوگ اندروید را ندارد.

**تصمیم:** مرجع شناسهٔ دسته **جیسون‌های ریپوی محتوا** است. کاتالوگ اندروید باید با آن‌ها یکی شود، نه برعکس.

---

## مرجع

- ریپو: `khodehydro/reetalk-docs`، شاخهٔ `arena/d700467a-reetalk-docs`، کامیت `4ab67cc5cb2ded932768ace7ea6948620c5d1b45`. این همان مقداری است که در کاتالوگ فعلی با نام `packageManifestSourceRevision` ثبت شده.
- مسیر جیسون‌ها: `سناریو/انگلیسی/<NN - نام موضوع>/<NN - نام سناریو>.json`. پوشهٔ `سناریو/انگلیسی/manifest/` مانیفست است، نه جیسون محتوا؛ آن را نخوان.
- در هر جیسون: `dialogueId` الگوی `en-tTT-sSS` دارد و `TT` همان `topics[].code` کاتالوگ است (مثلاً `t02`).
- من (ایجنت استودیو) هر ۶۰ جیسون را بررسی کردم:
  - همهٔ ۱۲ سناریوی هر موضوع `categoryId` یکسانی دارند؛
  - بقیهٔ قواعد `validateReeTalk` (توکن‌ها، تعداد نوبت، سقف‌ها، `locale`) را هم پاس می‌کنند؛
  - تنها ناسازگاری با اندروید همین شناسهٔ دسته است.

---

## جدول دقیق تغییر

| `code` | شناسهٔ فعلی کاتالوگ | شناسهٔ درست (از جیسون‌ها) | وضعیت |
| --- | --- | --- | --- |
| `t01` | `introductions` | `introductions` | بدون تغییر |
| `t02` | `family-friends` | `family-and-friends` | **تغییر** |
| `t03` | `daily-life` | `daily-life-and-habits` | **تغییر** |
| `t04` | `housing` | `housing-and-rent` | **تغییر** |
| `t05` | `food-restaurants` | `food-and-restaurants` | **تغییر** |
| `t06`…`t30` | شناسه‌های فعلی | هنوز جیسونی ندارند | **دست نزن** |

ساختار موضوع‌ها بین `en`، `es` و `tr` مشترک است. پس شناسهٔ تازه برای هر سه زبان معتبر است و نباید برای هر زبان جدا شود.

---

## کارهایی که باید انجام بدهی

### ۱. کاتالوگ: فقط `topics[].id` چهار موضوع

در `android/app/src/main/assets/reetalk_catalog.json` فقط مقدار `"id"` همان چهار آبجکت `topics[]` با `code` برابر `t02`، `t03`، `t04` و `t05` را طبق جدول عوض کن.

- **دست نزن:** `code`، `titleFa`، `titleEn`، `scenarios[]`، `languages`، کل `scenarioMetadata` (لینک‌ها، حجم، هش و نسخهٔ پین‌شدهٔ ۱۲ بستهٔ موضوع ۱)، `topicMetadata` و ترتیب موضوع‌ها.
- یک فیلد سطح‌بالای تازه اضافه کن تا منبع شناسه‌ها ثبت شود:

  ```json
  "categoryIdSourceRevision": "4ab67cc5cb2ded932768ace7ea6948620c5d1b45"
  ```

  `loadReeTalkTopics` کلیدهای ناشناخته را نادیده می‌گیرد، پس این فیلد اثری روی اجرا ندارد.
- قالب‌بندی فایل را حفظ کن (همان تورفتگی و ترتیب کلیدها) تا diff فقط همین چهار خط و فیلد تازه باشد.

### ۲. کد Kotlin: تغییری لازم نیست

خودم بررسی کرده‌ام. این‌ها را عوض نکن:

- **بررسی سخت‌گیرانهٔ نصب‌کننده (خط 127) را نگه دار.** این شرط درست است و فقط داده‌اش غلط بود. آن را شل نکن و `categoryId` را از بررسی حذف نکن.
- **مسیر نصب بستهٔ نصب‌شده به موضوع وابسته نیست.** مسیر `filesDir/reetalk/<dialogueId>-<sha256>` است، پس بسته‌های نصب‌شدهٔ موضوع ۱ دست‌نخورده می‌مانند.
- **هیچ داده‌ای روی گوشی با شناسهٔ موضوع ذخیره نمی‌شود.** هیچ کلیدی در `data/*` نیست؛ `ReeTalkCatalogScreen` اندیس نگه می‌دارد، نه شناسه. پس مهاجرت داده لازم نیست.
- **مسیرهای CDN (`/reetalk/en/01/...`) و آدرس کاورها عددی‌اند.** با این تغییر عوض نمی‌شوند.
- شناسهٔ موضوع در UI فقط کلید `LazyRow`/`LazyColumn` است. شناسه‌های تازه هم یکتا هستند.

اگر هنگام جست‌وجو جایی پیدا کردی که شناسهٔ موضوع را ثابت در کد نوشته باشد، آن را هم مطابق جدول عوض کن و در گزارش بنویس. (در `5e313c9` تنها جای ثابت، تست `ReeTalkCardAudioTest` با `introductions` است که تغییر نمی‌کند.)

### ۳. تست پایتون در `scripts/test_assets.py`

یک تست تازه به کلاس `AssetTests` اضافه کن، مثلاً `test_reetalk_catalog_category_ids_match_content_repo`. تست باید این‌ها را چک کند:

1. نگاشت پین‌شده دقیقاً برقرار باشد:
   ```python
   EXPECTED = {
       "t01": "introductions",
       "t02": "family-and-friends",
       "t03": "daily-life-and-habits",
       "t04": "housing-and-rent",
       "t05": "food-and-restaurants",
   }
   ```
   برای هر `code` در `EXPECTED`، `topics[].id` با همان `code` برابر مقدار جدول باشد.
2. شناسه‌های قدیمی `family-friends`، `daily-life`، `housing` و `food-restaurants` دیگر در کاتالوگ نباشند.
3. همهٔ ۳۰ شناسه یکتا باشند و با regex استودیو بخوانند: `^[a-z0-9]+(?:-[a-z0-9]+)*$`، حداکثر ۶۴ کاراکتر. همهٔ `code`ها یکتا و به شکل `t\d\d` باشند.
4. هر کلید `scenarioMetadata` (مثل `en-t01-s01`) به یک `code` و یک `scenarios[].code` موجود اشاره کند، و زبانش در `languages` باشد.
5. `categoryIdSourceRevision` یک هش ۴۰ کاراکتری hex باشد.

این تست را در CI به اینترنت وابسته نکن؛ فقط از همان نگاشت پین‌شده استفاده کن.

> **یادداشت CI:** در `5e313c9` اجرای `python scripts/test_assets.py` از قبل ۴۱ تست قرمز دارد (ادعاهای قدیمی UI، نه این تغییر). تو مسئول آن‌ها نیستی، ولی تعداد خطا نباید بیشتر شود. تست تازه باید سبز باشد. با این دستور جدا اجرایش کن و خروجی را در گزارش بگذار:
> `python scripts/test_assets.py AssetTests.test_reetalk_catalog_category_ids_match_content_repo`

### ۴. تست واحد Kotlin

در `android/app/src/test/java/com/hydro/reedance/ReeTalkCardAudioTest.kt` (یا یک فایل تازه کنار آن) تستی اضافه کن که نشان دهد این خطا برطرف شده:

- سند نمونهٔ همان فایل را با `"dialogueId":"en-t02-s01"` و `"categoryId":"family-and-friends"` بساز.
- با `ReeTalkPackSpec("en-t02-s01", "family-and-friends", "en", "", 1, "", 1)` باید `validateReeTalk` بدون خطا رد شود.
- با شناسهٔ قدیمی `ReeTalkPackSpec("en-t02-s01", "family-friends", ...)` باید `IllegalArgumentException` بدهد. یعنی بررسی سخت‌گیرانه سر جایش است.

اگر کمکی تابع خواندن کاتالوگ بدون `Context` داری یا راحت می‌سازی، یک تست هم اضافه کن که `assets/reetalk_catalog.json` را بخواند و `topics[code=t02].id == "family-and-friends"` را چک کند. این اختیاری است.

### ۵. بررسی یک‌باره در برابر خود جیسون‌ها (محلی، نه در CI)

قبل از کامیت، ریپوی محتوا را clone کن و این بررسی را اجرا کن. خروجی‌اش را در گزارش بگذار:

```bash
git clone --depth 1 -b arena/d700467a-reetalk-docs https://github.com/khodehydro/reetalk-docs.git /tmp/reetalk-docs
python3 - <<'EOF'
import glob, json
catalog = json.load(open("android/app/src/main/assets/reetalk_catalog.json", encoding="utf-8"))
by_code = {t["code"]: t["id"] for t in catalog["topics"]}
seen, bad = {}, []
for path in sorted(glob.glob("/tmp/reetalk-docs/سناریو/**/*.json", recursive=True)):
    if "/manifest/" in path:
        continue
    d = json.load(open(path, encoding="utf-8"))
    if d.get("contentType") != "reetalk":
        continue
    code = d["dialogueId"].split("-")[1]
    seen.setdefault(code, set()).add(d["categoryId"])
    if by_code.get(code) != d["categoryId"]:
        bad.append((d["dialogueId"], d["categoryId"], by_code.get(code)))
print("topics with content:", {k: sorted(v) for k, v in sorted(seen.items())})
print("mismatches:", len(bad), bad[:5])
assert all(len(v) == 1 for v in seen.values()), "one topic has more than one categoryId in the content repo"
assert not bad
print("OK")
EOF
```

انتظار: ۵ موضوع با جیسون (`t01`…`t05`)، `mismatches: 0` و `OK`.

### ۶. مستندات

- در `docs/interop/REETALK_PACKAGE_FA.md`، بخش «کاتالوگ فعلی اندروید (مرحلهٔ لینک)»، یک بند اضافه کن با این مضمون:
  - **قانون:** `topics[].id` باید دقیقاً برابر `categoryId` جیسون‌های همان موضوع در `reetalk-docs` باشد. نصب‌کننده بسته‌ای را که `categoryId` آن با کاتالوگ فرق کند رد می‌کند.
  - منبع فعلی در `categoryIdSourceRevision` ثبت است.
  - نگاشت `t01`…`t05` را بنویس.
  - برای `t06`…`t30`: وقتی جیسون موضوعی به ریپوی محتوا اضافه شد، **پیش از** پین‌کردن اولین بستهٔ آن، `topics[].id` را از جیسون بردار و `categoryIdSourceRevision` و تست پایتون را به‌روز کن.
- در `docs/STATUS.md` یک خط کوتاه دربارهٔ این اصلاح بنویس.

### ۷. نسخه

- اگر 0.1.4 (versionCode 5) هنوز منتشر نشده، این اصلاح را در همان نسخه بگذار و فقط `STATUS.md` را به‌روز کن.
- اگر منتشر شده، نسخه را به 0.1.5 / versionCode 6 ببر. از همان روال انتشار فعلی ریپو پیروی کن.

---

## کارهایی که نباید انجام بدهی

- جیسون‌ها یا هر فایلی در ریپوی `reetalk-docs` را تغییر نده. آن ریپو مرجع است.
- شناسهٔ `t06`…`t30` را حدس نزن و تغییر نده.
- بررسی `categoryId` در `validateReeTalk` را حذف یا شل نکن. نگاشت جایگزین یا «alias» برای شناسهٔ قدیمی هم نساز، چون هنوز بسته‌ای با شناسهٔ قدیمی وجود ندارد.
- پین‌های بستهٔ موضوع ۱ (`downloadUrl`، `downloadBytes`، `downloadSha256` و `contentVersionCode`) را عوض نکن.
- schema یا فرمت `dialogue.json` را عوض نکن. این فقط اصلاح داده‌ای کاتالوگ است.

---

## معیار پذیرش

- [ ] در `reetalk_catalog.json` فقط شناسهٔ `t02`…`t05` طبق جدول عوض شده و `categoryIdSourceRevision` اضافه شده؛ هیچ تغییر دیگری در diff نیست.
- [ ] تست تازهٔ `test_assets.py` سبز است و تعداد کل خطاهای `test_assets.py` بیشتر از ۴۱ نشده.
- [ ] تست Kotlin تازه نشان می‌دهد `family-and-friends` پذیرفته و `family-friends` رد می‌شود. اگر Gradle در محیط تو اجرا می‌شود، `:app:testDebugUnitTest` را اجرا کن و نتیجه را بنویس؛ اگر نمی‌شود، صریح بگو اجرا نشده.
- [ ] بررسی محلی بخش ۵ خروجی `OK` می‌دهد.
- [ ] `REETALK_PACKAGE_FA.md` و `STATUS.md` به‌روز شده‌اند.
- [ ] کامیت و push روی شاخهٔ کاری خودت.

## گزارش نهایی

در پایان کوتاه گزارش بده:

1. hash کامیت؛
2. diff فایل کاتالوگ (فقط خطوط تغییرکرده)؛
3. خروجی تست تازهٔ پایتون و تعداد کل خطاهای `test_assets.py`؛
4. وضعیت تست Kotlin (اجرا شد یا نه)؛
5. خروجی بررسی بخش ۵؛
6. نسخهٔ نهایی (`versionName` / `versionCode`).
