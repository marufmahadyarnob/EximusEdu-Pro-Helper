# EximusEdu Pro Helper

A Chrome extension that speeds up result entry on EximusEdu: multi-subject tabs, pass-mark alerts and optional auto-fill.

EximusEdu-তে রেজাল্ট এন্ট্রির কাজ সহজ করার একটি Chrome Extension। এটি একটি স্বতন্ত্র (unofficial) টুল, EximusEdu-এর অফিসিয়াল পণ্য নয়।

## ফিচার

- **Download Blank Sheets:** প্রতিটি Subject আলাদা Tab-এ খুলে Blank Sheet ডাউনলোড করে।
- **Fetch All Students:** প্রতিটি Subject আলাদা Tab-এ খুলে শিক্ষার্থীদের তথ্য আনে।
- **Result Alert:** পাশ মার্কের নিচের নম্বর Orange বা Red রঙে দেখায়।
- **Apply:** এক ক্লিকে ওই ঘরে পাশ মার্ক বসায়।
- **`+` দিয়ে Absent:** মার্কের ঘরে `+` চেপে Tab বা Enter দিলে ক্রস বাটনে ক্লিক হয়। Tab-এর আগে Backspace চাপলে বাতিল।
- **Auto-fill (Default OFF):** অল্পের জন্য ফেল করা নম্বরে পাশ মার্ক বসায়।

| Popup | Result Alert |
|---|---|
| ![Popup](docs/popup.png) | ![Alerts](docs/alerts.png) |

(ছবিতে নমুনা ডেটা ব্যবহার করা হয়েছে।)

## ইনস্টল

1. এই repository থেকে **Code → Download ZIP** দিয়ে নামিয়ে extract করুন।
2. Chrome-এ `chrome://extensions` খুলে **Developer mode** চালু করুন।
3. **Load unpacked** চেপে `extension` ফোল্ডারটি দিন।
4. EximusEdu পেজটি Reload করুন।

## ব্যবহার

- **Tab খোলার ফিচার:** রেজাল্ট পেজে Session, Shift, Class, Section, Semester ও Exam নির্বাচন করুন। তারপর Popup থেকে বাটন চাপুন।
- **Alert:** টেবিলে `Full Marks` Row থাকতে হবে। ঘর থেকে বের হলে (Tab বা ক্লিক) Alert দেখায়।

| সেটিং | Default | কাজ |
|---|---|---|
| Enable Result Alerts | ON | Alert চালু বা বন্ধ। বন্ধ থাকলে Auto-fill-ও বন্ধ। |
| Auto-fill | OFF | Alert gap-এর ভেতরের নম্বরে পাশ মার্ক বসায়। |
| Pass percentage | 33 | পাশ মার্কের শতাংশ। |
| Alert gap | 3 | Orange ও Auto-fill-এর সীমা। |

## পাশ মার্কের হিসাব

- Component (CQ, MCQ, Practical ইত্যাদি): `ceil(Full Marks × Pass% / 100)`
- Total: `floor(Full Marks × Pass% / 100)`

উদাহরণ (33%, gap 3, CQ Full Marks 50, পাশ 17):

| নম্বর | Alert | Auto-fill ON হলে |
|---:|---|---|
| 14–16 | Orange | 17 বসে |
| 13 বা কম | Red | বদলায় না |

Total-এ কখনো Apply বা Auto-fill হয় না। Absent শিক্ষার্থীকে বাদ দেওয়া হয়।

## সতর্কতা ও সীমাবদ্ধতা

- সেভ করার আগে নম্বর মিলিয়ে নিন।
- Auto-fill ON অবস্থায় আগের সেভ করা Orange নম্বরের ঘর দিয়ে Tab করলেও সেটি বদলে যায়।
- Full Marks 70-এর একটি Component-এর পাশ মার্ক এই হিসাবে 24 (Total হলে 23)।
- শুধু `<table>` দিয়ে বানানো রেজাল্ট পেজ সাপোর্ট করে।
- Tab-এর ফিচার নির্দিষ্ট সময় অপেক্ষা করে চলে, তাই খুব ধীর ইন্টারনেটে কোনো Tab বাদ পড়তে পারে।

## Privacy

Extension-টি নিজে কোনো তথ্য বাইরের সার্ভারে পাঠায় না। শুধু সেটিংস Chrome storage-এ রাখে। Issue খোলার সময় শিক্ষার্থীর নাম, রোল বা স্ক্রিনশটের ব্যক্তিগত তথ্য দেবেন না।

## ফাইল কাঠামো

```
extension/   Chrome extension (এটিই Load unpacked করবেন)
tests/       স্বয়ংক্রিয় টেস্ট
docs/        স্ক্রিনশট
```

## টেস্ট চালানো

Node.js লাগবে।

```bash
npm install
npx playwright install chromium
npm test
```

টেস্ট আসল extension ফাইল নমুনা টেবিলে চালায়; `chrome.*` API mock করা। এটি আসল EximusEdu সাইটের পরীক্ষার বিকল্প নয়।

## Author

Maruf Mahady Arnob
