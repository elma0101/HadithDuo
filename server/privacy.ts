/** `GET /privacy` and `GET /delete` (Arabic first, then English). Static, no tracking. */

/** The owner's public contact address. */
export const PRIVACY_CONTACT = 'ibrahimelma0101@gmail.com';

const CONTACT_LINK = `<a dir="ltr" href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a>`;

const page = (title: string, arabic: string, english: string) => `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #14172b; color: #faeccb; font: 16px/1.8 system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif; }
  main { max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; }
  h1, h2, a { color: #f2b857; } h1, h2 { line-height: 1.4; }
  h1 { font-size: 1.6rem; } h2 { font-size: 1.2rem; margin-top: 2rem; }
  section + section { border-top: 1px solid rgba(242,184,87,.25); margin-top: 2.5rem; padding-top: 1.5rem; }
  .en { direction: ltr; text-align: left; }
  p.updated { color: #989ec2; font-size: .9rem; }
</style>
</head>
<body>
<main>
<section lang="ar">
${arabic}
</section>
<section class="en" lang="en" dir="ltr">
${english}
</section>
</main>
</body>
</html>
`;

export const PRIVACY_POLICY_HTML = page(
  'سياسة الخصوصية لتطبيق سراج الحديث',
  `  <h1>سياسة الخصوصية لتطبيق سراج الحديث</h1>
  <p class="updated">آخر تحديث: ديسمبر 2026</p>
  <h2>التسجيلات الصوتية</h2>
  <p>عند استخدام «التسميع الصوتي» يُرسل تسجيل صوتك إلى خادم التطبيق لغرض واحد فقط: تقييم تسميعك للحديث. يُعالَج التسجيل في الذاكرة ثم يُتخلَّص منه فورًا، ولا يُحفظ أبدًا. ولا يُحتفظ بالنص المستخرج من التسجيل.</p>
  <p>يستعين الخادم في تحويل الصوت إلى نص بخدمة Google Gemini، ولا يُرسل إليها شيء غير التسجيل نفسه.</p>
  <h2>تقدّمك في الحفظ</h2>
  <p>يبقى تقدّمك وإعداداتك على جهازك فقط ما لم تنضم إلى الحلقة أو تدخل غرفة. ويمكنك تصدير نسخة احتياطية في ملف تختار أنت أين تحفظه ومع من تشاركه، ولا يصل هذا الملف إلينا.</p>
  <h2>الحلقة: ترتيب أسبوعي اختياري</h2>
  <p>لا يُرسل شيء عن حفظك إلا إذا اخترت الانضمام إلى الحلقة. وعندها يحفظ الخادم ما يلي فقط:</p>
  <ul>
    <li>رقمًا عشوائيًا يميّزك، وبصمة رمز سري محفوظ في جهازك، لا الرمز نفسه.</li>
    <li>اسمك المستعار ورمزك المصوّر، وكلاهما من قائمة ثابتة. لا نطلب اسمك الحقيقي ولا بريدك ولا صورتك.</li>
    <li>المقاطع التي تذكّرتها: رقم المقطع واليوم ووقت وصوله والدقة والنقاط، ورقمًا عشوائيًا لكل تسميع صوتي حتى لا يُحسب مرتين. وعند الانضمام تُنسخ مرة واحدة أيام آخر مراجعة للمقاطع التي تعرفها.</li>
    <li>حلقتك في كل أسبوع، وآخر يوم أرسل فيه جهازك نقاطًا، والأسبوع الذي غيّرت فيه اسمك.</li>
  </ul>
  <p>يرى المشاركون اسمك المستعار ورمزك ونقاطك وترتيبك فقط.</p>
  <p>تُحذف المقاطع والحلقات بعد 8 أسابيع تقريبًا، ويُحذف كل شيء بعد 12 شهرًا بلا نشاط. ويمكنك حذف كل شيء فورًا في أي وقت: <a href="/delete">كيف أحذف بياناتي؟</a></p>
  <h2>الغرف: جولات خاصة مع أصدقائك</h2>
  <p>دخول الغرفة اختياري، ولا يحتاج إلى الانضمام إلى الحلقة. وما دامت الغرفة مفتوحة يحفظ الخادم ما يلي فقط:</p>
  <ul>
    <li>اسمك المستعار ورمزك المصوّر، وبصمة رمز سري محفوظ في جهازك.</li>
    <li>قائمة الأحاديث التي حفظتها، لاختيار أسئلة من الأحاديث المشتركة بين الجميع.</li>
    <li>إجاباتك في الجولة وسرعتها ونقاطك، ووقت آخر اتصال لجهازك.</li>
  </ul>
  <p>يرى من في الغرفة اسمك المستعار ورمزك ونقاطك وترتيبك، وهل أجبت. ولا يرون الأحاديث التي حفظتها ولا أخطاءك. ولا توجد محادثة ولا قائمة عامة للغرف، ولا تدخل نقاط الغرفة في ترتيب الحلقة.</p>
  <p>تُغلق الغرفة بعد 30 دقيقة بلا نشاط، ثم يُحذف كل ما فيها خلال يوم واحد على الأكثر. ولا يبقى منها يومًا آخر إلا رمزها، حتى لا يُعطى لغرفة أخرى.</p>
  <h2>لا حسابات ولا تتبّع</h2>
  <p>لا يتطلّب التطبيق حسابًا ولا كلمة مرور، ولا يعرض إعلانات، ولا يستخدم أدوات تحليل أو تتبّع. ولا تُباع بياناتك.</p>
  <h2>معرّف الجهاز المجهول</h2>
  <p>يُنشئ التطبيق عند أول تشغيل معرّفًا عشوائيًا مجهولًا لا يرتبط بهويتك ولا يحوي أي بيانات شخصية، ويُرسل مع طلبات التسميع الصوتي فقط لتطبيق الحدّ اليومي لعدد مرات التسميع. ولا علاقة له بالحلقة ولا بالغرف.</p>
  <h2>الاستضافة</h2>
  <p>يعمل الخادم لدى Vercel، وتُحفظ بيانات الحلقة والغرف لدى Neon. وكأي خدمة على الإنترنت، يمرّ عنوان اتصالك (IP) بالخادم ليصلك الرد ولمنع الإفراط في الطلبات. لا نحفظه نحن ولا نربطه ببياناتك، وقد تسجّله شركة الاستضافة مدة قصيرة لأمن خدمتها.</p>
  <h2>التواصل</h2>
  <p>لأي سؤال عن الخصوصية: ${CONTACT_LINK}</p>`,
  `  <h1>Siraj al-Hadith privacy policy</h1>
  <p class="updated">Last updated: December 2026</p>
  <h2>Voice recordings</h2>
  <p>When you use voice recitation, your recording is sent to the app's server for one purpose only: grading your recitation of the hadith. It is processed in memory and discarded immediately; recordings are never stored. Transcripts are not kept.</p>
  <p>The server uses Google Gemini to transcribe the audio; nothing but the recording itself is sent to it.</p>
  <h2>Your progress</h2>
  <p>Your progress and settings stay on your device unless you join the circle or enter a room. You can export a backup of your progress as a file; you choose where to keep it, and it never reaches us.</p>
  <h2>The circle: an optional weekly ranking</h2>
  <p>Nothing about your progress is sent unless you choose to join the circle. The server then stores only:</p>
  <ul>
    <li>a random number that stands for you, and a fingerprint (hash) of a secret token kept on your device, never the token itself;</li>
    <li>your pseudonym and emblem, both from a fixed list. We never ask for your real name, email or picture;</li>
    <li>the passages you recalled: passage number, day, time received, precision and points, and a random number for each voice recitation so that it counts once. When you join, the days you last reviewed the passages you know are copied once;</li>
    <li>your circle in each week, the last day your device sent points, and the week in which you changed your name.</li>
  </ul>
  <p>Other learners see only your pseudonym, emblem, points and place.</p>
  <p>Passages and circles are erased after about 8 weeks, and everything after 12 months without activity. You can erase everything at once at any time: <a href="/delete">how to delete my data</a>.</p>
  <h2>Rooms: private rounds with your friends</h2>
  <p>Entering a room is optional and does not require joining the circle. While the room is open, the server stores only:</p>
  <ul>
    <li>your pseudonym and emblem, and a fingerprint (hash) of a secret token kept on your device;</li>
    <li>the list of hadiths you have learned, to ask only about those that everyone in the room knows;</li>
    <li>your answers in the round, their speed, your points, and when your device was last connected.</li>
  </ul>
  <p>The people in the room see your pseudonym, emblem, points and place, and whether you have answered. They do not see which hadiths you learned or your mistakes. There is no chat and no public list of rooms, and room points never count in the circle.</p>
  <p>A room closes after 30 minutes without activity, and everything in it is erased within one day at most. Only its code is kept for one more day, so that it is not given to another room.</p>
  <h2>No accounts, no tracking</h2>
  <p>The app has no accounts, no passwords, no ads, no analytics and no tracking. Your data is never sold.</p>
  <h2>Anonymous device id</h2>
  <p>On first launch the app creates a random, anonymous id that contains no personal data. It is sent with recitation requests only, to apply the daily recitation limit. It is not linked to the circle or to the rooms.</p>
  <h2>Hosting</h2>
  <p>The server runs on Vercel, and the data of the circle and the rooms is stored with Neon. As with any internet service, your connection's IP address passes through the server to deliver the answer and to prevent too many requests. We do not store it or link it to your data; the hosting company may log it for a short time to keep its service secure.</p>
  <h2>Contact</h2>
  <p>Privacy questions: ${CONTACT_LINK}</p>`
);

export const DELETE_PAGE_HTML = page(
  'حذف بياناتك من سراج الحديث',
  `  <h1>حذف بياناتك من سراج الحديث</h1>
  <h2>من التطبيق</h2>
  <p>افتح الإعدادات، ثم «الحلقة»، ثم «اخرج من الحلقة واحذف بياناتي». يُحذف فورًا كل ما يحفظه الخادم عنك: الاسم المستعار والرمز والمقاطع والنقاط والحلقات، ومكانك في الغرفة إن كنت في غرفة. ويبقى حفظك على جهازك كما هو.</p>
  <p>إذا دخلت غرفة ولم تنضم إلى الحلقة، فاخرج من الغرفة: يُحذف كل ما فيها عند إغلاقها، خلال يوم واحد على الأكثر. وإذا لم تستخدم الحلقة ولا الغرف، فلا يحفظ الخادم شيئًا عنك. ولحذف تقدّمك من جهازك: الإعدادات، ثم «خيارات متقدمة»، أو احذف التطبيق.</p>
  <h2>إذا ضاع هاتفك أو حذفت التطبيق</h2>
  <p>اكتب إلى ${CONTACT_LINK} واذكر:</p>
  <ul>
    <li>اسمك المستعار في الحلقة، مثل «نجم ساطع»،</li>
    <li>رمزك المصوّر، مثل النجمة أو الهلال،</li>
    <li>نقاطك أو ترتيبك تقريبًا، وآخر أسبوع شاركت فيه.</li>
  </ul>
  <p>لا نعرف من أنت، فهذه المعلومات هي الطريق الوحيد إلى بياناتك. لا ترسل كلمة مرور ولا وثيقة هوية. وإن لم تكتب إلينا، تُحذف بياناتك وحدها بعد 12 شهرًا بلا نشاط.</p>`,
  `  <h1>Delete your data from Siraj al-Hadith</h1>
  <h2>In the app</h2>
  <p>Open Settings (الإعدادات), then «الحلقة», then «اخرج من الحلقة واحذف بياناتي» (leave the circle and delete my data). Everything the server stores about you is erased at once: pseudonym, emblem, passages, points and circles, and your place in a room if you are in one. What you memorized stays on your device.</p>
  <p>If you entered a room without joining the circle, leave the room: everything in it is erased when it closes, within one day at most. If you never used the circle or a room, the server stores nothing about you. To erase the progress on your device: Settings, then «خيارات متقدمة», or uninstall the app.</p>
  <h2>If you lost your phone or removed the app</h2>
  <p>Write to ${CONTACT_LINK} with:</p>
  <ul>
    <li>your pseudonym in the circle, for example «نجم ساطع»,</li>
    <li>your emblem, for example the star or the moon,</li>
    <li>your approximate points or place, and the last week you took part.</li>
  </ul>
  <p>We do not know who you are, so this is the only way to find your data. Do not send a password or an identity document. If you do not write, your data is erased by itself after 12 months without activity.</p>`
);
