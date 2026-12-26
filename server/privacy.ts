/** `GET /privacy`: the privacy policy (Arabic first, then English). Static, no tracking. */

/** Replace with the owner's contact email before publishing the app. */
export const PRIVACY_CONTACT_PLACEHOLDER = '[OWNER CONTACT EMAIL: to be added before release]';

export const PRIVACY_POLICY_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>سياسة الخصوصية لتطبيق سراج الحديث</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #14172b; color: #faeccb; font: 16px/1.8 system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  h1, h2 { color: #f2b857; line-height: 1.4; }
  h1 { font-size: 1.6rem; } h2 { font-size: 1.2rem; margin-top: 2rem; }
  section + section { border-top: 1px solid rgba(242,184,87,.25); margin-top: 2.5rem; padding-top: 1.5rem; }
  .en { direction: ltr; text-align: left; }
  .contact { background: rgba(242,184,87,.12); border: 1px dashed #f2b857; padding: 2px 8px; border-radius: 6px; }
  p.updated { color: #989ec2; font-size: .9rem; }
</style>
</head>
<body>
<main>
<section lang="ar">
  <h1>سياسة الخصوصية لتطبيق سراج الحديث</h1>
  <p class="updated">آخر تحديث: 2026</p>
  <h2>التسجيلات الصوتية</h2>
  <p>عند استخدام «التسميع الصوتي» يُرسل تسجيل صوتك إلى خادم التطبيق لغرض واحد فقط: تقييم تسميعك للحديث. يُعالَج التسجيل في الذاكرة ثم يُتخلَّص منه فورًا، ولا يُحفظ أبدًا. ولا يُحتفظ بالنص المستخرج من التسجيل.</p>
  <p>يستعين الخادم في تحويل الصوت إلى نص بخدمة Google Gemini، ولا يُرسل إليها شيء غير التسجيل نفسه.</p>
  <h2>تقدّمك في الحفظ</h2>
  <p>يبقى تقدّمك وإعداداتك على جهازك فقط، ولا تُرسل إلى أي خادم. ويمكنك تصدير نسخة احتياطية منه في ملف تختار أنت أين تحفظه ومع من تشاركه، ولا يصل هذا الملف إلينا.</p>
  <h2>لا حسابات ولا تتبّع</h2>
  <p>لا يتطلّب التطبيق حسابًا، ولا يعرض إعلانات، ولا يستخدم أدوات تحليل أو تتبّع.</p>
  <h2>معرّف الجهاز المجهول</h2>
  <p>يُنشئ التطبيق عند أول تشغيل معرّفًا عشوائيًا مجهولًا لا يرتبط بهويتك ولا يحوي أي بيانات شخصية، ويُرسل مع طلبات التسميع الصوتي فقط لتطبيق الحدّ اليومي لعدد مرات التسميع.</p>
  <h2>التواصل</h2>
  <p>لأي سؤال عن الخصوصية: <span class="contact">${PRIVACY_CONTACT_PLACEHOLDER}</span></p>
</section>
<section class="en" lang="en" dir="ltr">
  <h1>Siraj al-Hadith privacy policy</h1>
  <h2>Voice recordings</h2>
  <p>When you use voice recitation, your recording is sent to the app's server for one purpose only: grading your recitation of the hadith. It is processed in memory and discarded immediately; recordings are never stored. Transcripts are not kept.</p>
  <p>The server uses Google Gemini to transcribe the audio; nothing but the recording itself is sent to it.</p>
  <h2>Your progress</h2>
  <p>Your progress and settings stay on your device. They are never sent to a server. You can export a backup of your progress as a file; you choose where to keep it, and it never reaches us.</p>
  <h2>No accounts, no tracking</h2>
  <p>The app has no accounts, no ads, no analytics and no tracking.</p>
  <h2>Anonymous device id</h2>
  <p>On first launch the app creates a random, anonymous id that contains no personal data. It is sent with recitation requests only, to apply the daily recitation limit.</p>
  <h2>Contact</h2>
  <p>Privacy questions: <span class="contact">${PRIVACY_CONTACT_PLACEHOLDER}</span></p>
</section>
</main>
</body>
</html>
`;
