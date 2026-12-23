# مصادر نصوص الأحاديث · Hadith source texts

> هذا المجلد يحفظ النصوص المعتمدة كما هي في الطبعة المختارة. لا يُضمَّن في التطبيق، ومنه تُكتب مسودات البطاقات.
> This folder holds the verified texts exactly as printed in the chosen edition. It is never bundled into the app; card drafts are produced from it.

---

## بالعربية

### كيف تملأ ملف المصدر
أنشئ ملفًا باسم `nawawi-<رقم الحديث>.md` (مثل `nawawi-3.md`) بهذا الشكل:

```
---
id: nawawi-3
source: رواه البخاري ومسلم
edition: اسم الطبعة، الجزء/الصفحة
---
النص الكامل للحديث بالتشكيل، كما هو في الطبعة
```

- **`id`**: رقم الحديث في الأربعين النووية (١–٤٢)، ويطابق اسم الملف.
- **`source`**: سطر التخريج مختصرًا (يُفضَّل ألا يتجاوز ٦٠ حرفًا).
- **`edition`**: الطبعة التي نُقل منها النص، مع الجزء والصفحة.
- **النص**: من الراوي إلى آخر الحديث، **منقولًا من الطبعة نفسها**.

### قواعد لا استثناء فيها
1. **انقل النص من الطبعة، ولا تكتبه من الحفظ أبدًا.** ولا يُطلب من الذكاء الاصطناعي كتابة نص الحديث.
2. لا يغيّر أي برنامج النص: الأدوات تقسّمه إلى بطاقات بمواضع الكلمات فقط. التغيير الآلي الوحيد هو توحيد المسافات.
3. قبل كتابة المسودة يُفحص النص: الحروف اللاتينية والأرقام والتطويل (ـ) والحروف الخفية والأقواس أو علامات التنصيص غير المتوازنة **تمنع** المسودة. أما قلة التشكيل واختلاف طريقة كتابة «صلى الله عليه وسلم» والكلمات المكررة فهي **تنبيهات** فقط.

### الخطوات
1. أضف ملف المصدر هنا.
2. شغّل `npm run content:draft -- nawawi-3` لإنشاء المسودة.
3. راجع المسودة في شاشة المراجعة (`npm run dev` ثم `#/review`)، وصحّح، واعتمد كل بطاقة، ثم علّم الحديث «مراجَعًا».
4. `npm run content:status` يعرض حالة الأحاديث الاثنين والأربعين.

---

## English

### How to fill a source file
Create `nawawi-<n>.md` (e.g. `nawawi-3.md`):

```
---
id: nawawi-3
source: رواه البخاري ومسلم
edition: <edition name, volume/page>
---
<the full vocalized text, exactly as in the edition>
```

- **`id`**: the hadith's number in al-Arbaʿīn al-Nawawiyya (1–42); it must match the file name.
- **`source`**: the short takhrij line (ideally 60 characters or fewer).
- **`edition`**: the edition the text was copied from, with volume/page.
- **Text**: from the narrator to the end of the hadith, **copied from that edition**.

### Non-negotiable rules
1. **Copy the text from the edition, never from memory.** The AI is never asked to write hadith text.
2. No tool changes the text: cards are cut at word positions only. The only automatic change is whitespace normalization.
3. Before drafting, the text is checked. Latin letters or digits, tatweel (ـ), invisible characters and unbalanced «» or ( ) **block** the draft. Low tashkeel coverage, mixed spellings of «صلى الله عليه وسلم» and words repeated twice in a row are **warnings** only.

### Steps
1. Add the source file here.
2. Run `npm run content:draft -- nawawi-3` to create the draft.
3. Review it in the review screen (`npm run dev`, then `#/review`): fix, approve every card, then mark the hadith reviewed.
4. `npm run content:status` shows the status of all 42 hadiths.
