# Remontada Fantasy 2026

تطبيق ويب عربي RTL لإدارة نقاط مؤتمر ثانوي بطابع football fantasy: فرق، لاعبين، كابتن، نائب كابتن، Power-ups، معاملات نقاط، ترتيب مباشر، وشاشة عرض للبروجكتور.

## التقنيات

- HTML5
- CSS3
- Vanilla JavaScript فقط
- Google Sheets كقاعدة بيانات مباشرة
- Google Apps Script كـ API
- قابل للنشر على GitHub Pages أو Netlify
- لا يوجد Node.js backend ولا React/Vue/Angular

## هيكل المشروع

```text
remontada-fantasy/
├── index.html
├── team.html
├── admin.html
├── display.html
├── login.html
├── scoring-rules.html
├── css/
│   ├── main.css
│   ├── admin.css
│   ├── display.css
│   └── scoring-rules.css
├── js/
│   ├── config.js
│   ├── api.js
│   ├── leaderboard.js
│   ├── team.js
│   ├── admin.js
│   ├── display.js
│   ├── scoring-rules.js
│   └── auth.js
├── assets/
│   ├── images/
│   └── logos/
├── apps-script/
│   └── Code.gs
└── README.md
```

## قاعدة بيانات Google Sheets

أنشئ Google Sheet جديدا. السكريبت سينشئ هذه الشيتات والأعمدة exact:

```text
Teams: id, team_name, color, logo, created_at, active
Players: id, player_name, team_id, image, position, is_captain, is_vice_captain, active
Transactions: id, created_at, team_id, player_id, base_points, multiplier, final_points, reason, activity, type, power_up, added_by, reversed_transaction_id, status, scoring_rule_id
PowerUps: id, team_id, power_name, used, used_at, used_by
Admins: id, username, pin, display_name, active
ScoringRules: id, category, reason, default_points, applies_to, captain_eligible, active, description, display_order
Settings: key, value
```

لا تكتب الإجماليات يدويا. كل إجمالي يتم حسابه من `Transactions` ذات `status = ACTIVE`.

## إعداد Apps Script

1. افتح Google Sheet الجديد.
2. من القائمة اختر `Extensions` ثم `Apps Script`.
3. احذف أي كود موجود في `Code.gs`.
4. انسخ محتوى الملف `apps-script/Code.gs` والصقه كاملا في محرر Apps Script.
5. افتح `Project Settings` في Apps Script.
6. في `Script properties` أضف خاصية جديدة:
   - `Property`: `SPREADSHEET_ID`
   - `Value`: رقم الشيت من رابط Google Sheet.
7. مثال رابط الشيت:

```text
https://docs.google.com/spreadsheets/d/THIS_IS_THE_SPREADSHEET_ID/edit
```

8. شغل الدالة `setupSheets()` من محرر Apps Script.
9. وافق على الصلاحيات المطلوبة.
10. شغل الدالة `seedDemoData()` لإضافة 4 فرق ولاعبين وبيانات تجريبية.
11. شغل الدالة `seedScoringRules()` لإضافة قواعد النقاط الرسمية إذا لم تكن موجودة.

بيانات تسجيل الدخول التجريبية بعد `seedDemoData()`:

```text
username: admin
PIN: 2026
```

## نشر Apps Script كـ Web App

1. من Apps Script اختر `Deploy` ثم `New deployment`.
2. اختر النوع `Web app`.
3. اجعل `Execute as` = `Me`.
4. اجعل `Who has access` = `Anyone` أو `Anyone with the link` حسب واجهة Google المتاحة.
5. اضغط `Deploy`.
6. انسخ رابط Web App الذي ينتهي غالبا بـ `/exec`.
7. اختبر الرابط في المتصفح بإضافة action:

```text
https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec?action=getLeaderboard
https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec?action=getScoringRules
```

يجب أن ترى JSON يحتوي على `success: true`.

## ربط الواجهة بالـ API

افتح `js/config.js` وضع رابط Web App:

```javascript
window.REMONTADA_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec',
  DEMO_MODE: false,
  REQUEST_TIMEOUT_MS: 12000,
  RETRY_COUNT: 1,
  LEADERBOARD_REFRESH_MS: 10000,
  DISPLAY_REFRESH_MS: 5000,
  ADMIN_SESSION_KEY: 'remontada_admin_session',
  POWER_UPS: [
    { value: 'Triple Captain', label: 'القائد الثلاثي' },
    { value: 'Double Points', label: 'نقاط مضاعفة' },
    { value: 'Shield', label: 'الدرع' },
    { value: 'Comeback Boost', label: 'دفعة العودة' },
    { value: 'Golden Goal', label: 'الهدف الذهبي' }
  ]
};
```

ملاحظة: إذا كان `API_URL` فارغا و`DEMO_MODE` يساوي `true` سيعمل الموقع ببيانات demo داخل المتصفح. بمجرد وضع `API_URL` لن يستخدم الموقع بيانات demo. للعودة إلى demo mode مؤقتا اجعل `API_URL` فارغا واضبط `DEMO_MODE: true`.

بيانات شاشة العرض مثل اليوم الحالي والنشاط الحالي والنشاط القادم والاقتباسات تأتي من شيت `Settings` في Google Sheets، وليس من `config.js`. شريحة "فرصة نقاط" في شاشة العرض تأتي من شيت `ScoringRules`.

أضف أو عدل هذه المفاتيح في شيت `Settings`:

```text
display_current_day          اليوم الثاني
display_current_activity     المحاضرة الثانية
display_next_activity        النشاط التالي
display_next_activity_at     2026-07-30T18:30:00+03:00
display_current_challenge    التحدي الحالي: العب بروح الفريق وارجع أقوى
display_quote_1              لست هنا صدفة... أنت جزء من خطة أعظم.
display_quote_2              ارجع إلى محبتك الأولى.
display_quote_3              كل سقوط بداية جديدة.
display_ticker_1             فريق يوحنا يصعد للمركز الثاني
display_ticker_2             أفضل لاعب اليوم مينا
display_ticker_3             ريمونتادا رائعة لفريق مارمرقس
```

يمكن ترك `display_next_activity_at` فارغا ليحسب العد التنازلي تلقائيا إلى أقرب نصف ساعة، أو وضع وقت ISO مثل `2026-07-30T18:30:00+03:00`.

## تشغيل الواجهة محليا

من داخل مجلد المشروع:

```powershell
cd remontada-fantasy
python -m http.server 8080
```

ثم افتح:

```text
http://localhost:8080
```

يمكن أيضا فتح الملفات مباشرة، لكن تشغيل HTTP server أفضل لتجربة المسارات وطلبات fetch.

## صفحات التطبيق

- `index.html`: ترتيب الفرق العام، أفضل 5 لاعبين، وآخر الأحداث. تحديث تلقائي كل 10 ثواني.
- `team.html?id=T01`: تفاصيل فريق محدد، القائد، نائب القائد، اللاعبين، Power-ups، وآخر معاملات الفريق.
- `login.html`: تسجيل دخول الإدارة باسم مستخدم وPIN.
- `admin.html`: إضافة أو خصم نقاط، معاينة قبل الحفظ، منع إرسال مكرر، تراجع عن آخر حركة، وإدارة سريعة.
- `display.html`: شاشة كبيرة للبروجكتور بتحديث كل 5 ثواني وticker للأحداث.

## نظام النقاط

- كل لاعب ينتمي لفريق واحد.
- الفريق له قائد واحد ونائب قائد واحد.
- مضاعف القائد = `2x`.
- مضاعف نائب القائد = `1.5x`.
- المضاعف يطبق فقط عند اختيار `هذه الحركة مؤهلة لمضاعف القائد أو نائب القائد`.
- يمكن إضافة نقاط موجبة أو خصم نقاط سالبة.
- يمكن تسجيل حركة على لاعب أو على الفريق بالكامل.
- التراجع لا يحذف الحركة الأصلية، بل ينشئ حركة عكسية بنفس قيمة `final_points` بإشارة معكوسة.

## Power-ups

- `Triple Captain`: يجعل حركة القائد المؤهلة `3x` بدلا من `2x`.
- `Double Points`: يضاعف المضاعف النهائي للحركة.
- `Shield`: يمنع الخصم في الحركة السالبة ويجعل الناتج لا يقل عن صفر.
- `Comeback Boost`: يضيف مضاعف `1.5x` للحركات الموجبة.
- `Golden Goal`: يضيف `+10` بعد حساب المضاعف للحركات الموجبة.

كل Power-up يستخدم مرة واحدة لكل فريق إلا إذا أعاده مسؤول من لوحة الإدارة.

## نشر GitHub Pages

1. ارفع مجلد `remontada-fantasy` إلى مستودع GitHub.
2. من إعدادات المستودع افتح `Pages`.
3. اختر الفرع المناسب، غالبا `main`.
4. إذا كان المشروع داخل مجلد فرعي، اختر إعداد النشر المناسب أو اجعل محتوى `remontada-fantasy` في جذر المستودع.
5. تأكد أن `js/config.js` يحتوي على رابط Web App الصحيح.
6. افتح رابط GitHub Pages واختبر `index.html` و`login.html`.

## نشر Netlify

1. اسحب مجلد `remontada-fantasy` إلى Netlify Drop أو اربطه بمستودع Git.
2. لا تحتاج build command.
3. اجعل publish directory هو مجلد `remontada-fantasy` إذا كان داخل مستودع أكبر.
4. تأكد من ضبط `js/config.js` قبل النشر.

## اختبار تسجيل الإدارة

1. افتح `login.html`.
2. إذا كنت في demo mode بدون API URL، اكتب أي اسم مستخدم وأي PIN غير فارغ.
3. إذا كنت متصلا بـ Apps Script بعد `seedDemoData()` استخدم:

```text
username: admin
PIN: 2026
```

4. بعد الدخول افتح `admin.html`.
5. اختر فريقا ولاعبا أو الفريق بالكامل.
6. اختر السبب والنشاط.
7. أدخل نقاطا مثل `10` أو `-5`.
8. راجع preview ثم اضغط حفظ.
9. افتح `index.html` أو `display.html` وتأكد من تحديث الترتيب.

## الأمان

- لا تضع رابط تعديل Google Sheet داخل ملفات الواجهة.
- لا يتم تخزين PIN الحقيقي داخل كود الواجهة عند استخدام Apps Script.
- كل عمليات الكتابة ترسل `session_token` إلى Apps Script.
- Apps Script يتحقق من الجلسة ومن أن المسؤول نشط قبل الكتابة.
- هذا مناسب لحدث صغير أو مؤتمر داخلي، لكنه ليس نظام أمان عالي الحساسية أو بديلا عن OAuth وصلاحيات مؤسسية.
- إذا كان هناك بيانات حساسة أو جمهور مفتوح، استخدم نظام مصادقة أقوى وخادما حقيقيا.

## أخطاء شائعة وحلول

`Spreadsheet ID is not set`

- أضف `SPREADSHEET_ID` في Script properties داخل Apps Script.
- تأكد أنك نسخت ID فقط وليس رابط الشيت كاملا.

`Missing sheet: Teams. Run setupSheets() first.`

- شغل `setupSheets()` من Apps Script.
- بعدها شغل `seedDemoData()` إذا أردت بيانات بداية.

`Invalid headers in sheet ...`

- اسم عمود أو ترتيب الأعمدة تغير عن العقد المطلوب.
- شغل `setupSheets()` لإعادة كتابة رؤوس الأعمدة المطلوبة.
- راجع أن أسماء الشيتات هي: `Teams`, `Players`, `Transactions`, `PowerUps`, `Admins`, `ScoringRules`, `Settings`.

`Invalid username, PIN, or inactive admin`

- تأكد من وجود صف في `Admins`.
- تأكد أن `active` يساوي `TRUE`.
- بعد seed استخدم `admin / 2026`.

`Admin session expired`

- سجل الدخول مرة أخرى من `login.html`.
- الجلسة محفوظة في `sessionStorage` وتنتهي بعد 6 ساعات تقريبا.

`استجابة API ليست JSON صالحة`

- تأكد أنك نشرت Apps Script كـ Web App وليس مجرد حفظ الكود.
- استخدم رابط `/exec` وليس `/dev` للنسخة المنشورة للجمهور.
- افتح رابط الاختبار `?action=getLeaderboard` وتأكد أنه يعرض JSON.

`Duplicate transaction ID rejected`

- الواجهة تنشئ ID فريدا لكل حفظ. إذا ظهر الخطأ غالبا تم إرسال نفس الطلب مرتين أو أعدت استخدام ID من طلب سابق.

`This power-up has already been used`

- كل Power-up يستخدم مرة واحدة لكل فريق.
- استخدم نموذج `إعادة Power-up` في `admin.html` إذا أردت السماح باستخدامه مرة أخرى.

`Invalid player ID for the selected team`

- اللاعب المختار لا ينتمي للفريق أو غير نشط.
- راجع شيت `Players` وتأكد من `team_id` و`active`.

## ملاحظات تطوير

- لا توجد تعليقات placeholder أو منطق مؤجل.
- كل أسماء الأعمدة في Apps Script مطابقة للأسماء المطلوبة.
- الواجهة تستخدم `escapeHtml()` قبل إدخال أي بيانات قادمة من المستخدم في HTML.
- POST يستخدم `URLSearchParams` لتقليل مشاكل CORS مع Apps Script من موقع static.
- لا يتم حساب الترتيب من أعمدة hardcoded للإجماليات؛ الحساب من سجل `Transactions` فقط.
