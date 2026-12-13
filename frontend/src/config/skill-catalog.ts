import type { SearchableTagOption } from "../components/registration/SearchableTagsField";
import { POPULAR_SKILLS } from "./popularSkills";

// Stable values preserve existing profile selections; labels and aliases improve discovery.
const categories: Record<string, string> = {
  "البرمجة وتطوير الويب": `
JavaScript|جافاسكريبت|برمجة الويب
TypeScript|تايب سكريبت
Python|بايثون
Java|جافا
C#|سي شارب
C++|سي بلس بلس
PHP|بي إتش بي
Go|غو
Rust|رست
Ruby|روبي
HTML|بناء صفحات الويب
CSS|تنسيق صفحات الويب
React|رياكت
Next.js|نكست
Vue.js|فيو
Angular|أنجولار
Svelte|سفلت
Node.js|نود
NestJS|نست
Django|جانغو
FastAPI|بناء الخدمات باستخدام بايثون
Laravel|لارافيل
ASP.NET|تطوير تطبيقات دوت نت
Frontend Development|تطوير الواجهات الأمامية
Backend Development|تطوير الأنظمة الخلفية
Full Stack Development|تطوير الويب المتكامل
Web Accessibility|إتاحة المواقع لذوي الإعاقة|wcag وصول رقمي
Responsive Web Design|تصميم المواقع المتجاوبة
Progressive Web Apps|تطبيقات الويب التقدمية|pwa
WordPress|ووردبريس
Shopify|تطوير المتاجر الإلكترونية
Web Performance|تحسين أداء المواقع
Browser Extensions|تطوير إضافات المتصفح
WebAssembly|ويب أسمبلي
WebSockets|الاتصال اللحظي عبر الويب
Internationalization|تعريب وتوطين التطبيقات|i18n rtl
`,
  "تطبيقات الجوال وسطح المكتب": `
Flutter|فلاتر
Dart|دارت
React Native|رياكت نيتف
Swift|سويفت
Kotlin|كوتلن
iOS Development|تطوير تطبيقات آيفون
Android Development|تطوير تطبيقات أندرويد
Jetpack Compose|واجهات أندرويد الحديثة
SwiftUI|واجهات آيفون الحديثة
Kotlin Multiplatform|تطبيقات كوتلن متعددة المنصات
Electron|تطبيقات سطح المكتب بالويب
Tauri|تطبيقات سطح المكتب الخفيفة
.NET MAUI|تطبيقات دوت نت متعددة المنصات
Desktop Applications|تطوير تطبيقات سطح المكتب
Mobile Accessibility|إتاحة تطبيقات الجوال
Mobile App Testing|اختبار تطبيقات الجوال
`,
  "الذكاء الاصطناعي وعلوم البيانات": `
Artificial Intelligence|الذكاء الاصطناعي
Machine Learning|تعلم الآلة
Deep Learning|التعلم العميق
Data Science|علم البيانات
Data Analysis|تحليل البيانات
Data Engineering|هندسة البيانات
Data Visualization|تصوير البيانات
Natural Language Processing|معالجة اللغة الطبيعية|nlp
Computer Vision|الرؤية الحاسوبية
Generative AI|الذكاء الاصطناعي التوليدي
Large Language Models|النماذج اللغوية الكبيرة|llm
Prompt Engineering|هندسة الأوامر
Retrieval Augmented Generation|التوليد المعزز بالاسترجاع|rag
AI Agents|وكلاء الذكاء الاصطناعي
AI Evaluation|تقييم أنظمة الذكاء الاصطناعي
AI Safety|سلامة أنظمة الذكاء الاصطناعي
MLOps|تشغيل نماذج تعلم الآلة
TensorFlow|تنسرفلو
PyTorch|بايتورتش
Pandas|تحليل البيانات باستخدام بانداس
NumPy|الحوسبة العددية
Power BI|ذكاء الأعمال باستخدام باور بي آي
Tableau|تصوير البيانات باستخدام تابلو
Statistics|الإحصاء
Time Series Analysis|تحليل السلاسل الزمنية
Recommendation Systems|أنظمة التوصية
Data Annotation|وسم البيانات
Arabic NLP|معالجة اللغة العربية حاسوبياً
Speech Recognition|التعرف على الكلام
OCR|التعرف الضوئي على النصوص
`,
  "قواعد البيانات وهندسة الأنظمة": `
SQL|لغة الاستعلامات
PostgreSQL|بوستغريس
MySQL|ماي إس كيو إل
MongoDB|مونغو
Redis|ريديس
SQLite|إس كيو لايت
Database Design|تصميم قواعد البيانات
Database Administration|إدارة قواعد البيانات
Database Optimization|تحسين أداء قواعد البيانات
Data Modeling|نمذجة البيانات
Data Warehousing|مستودعات البيانات
ETL|استخراج البيانات وتحويلها وتحميلها
Graph Databases|قواعد البيانات البيانية
Vector Databases|قواعد البيانات المتجهية
System Design|تصميم الأنظمة
Software Architecture|معمارية البرمجيات
Distributed Systems|الأنظمة الموزعة
Microservices|الخدمات المصغرة
API Design|تصميم واجهات الخدمات
GraphQL|غراف كيو إل
REST API|واجهات الخدمات البرمجية
Message Queues|طوابير الرسائل
Apache Kafka|بث البيانات باستخدام كافكا
Event Driven Architecture|المعمارية القائمة على الأحداث
`,
  "السحابة وتشغيل الأنظمة": `
AWS|خدمات أمازون السحابية
Azure|سحابة مايكروسوفت
Google Cloud Platform|منصة غوغل السحابية
Docker|دوكر
Kubernetes|كوبرنيتس
Linux|لينكس
DevOps|تطوير وتشغيل الأنظمة
CI/CD|التكامل والتسليم المستمران
Terraform|إدارة البنية التحتية برمجياً
Ansible|أتمتة إدارة الخوادم
Git|إدارة إصدارات البرمجيات
GitHub Actions|أتمتة مسارات التطوير
Serverless|الحوسبة دون إدارة الخوادم
Cloudflare Workers|خدمات الحافة باستخدام كلاودفلير
Site Reliability Engineering|هندسة موثوقية الأنظمة|sre
Observability|مراقبة الأنظمة وتحليل سجلاتها
Incident Management|إدارة الحوادث التقنية
Disaster Recovery|التعافي من الكوارث التقنية
Backup Management|إدارة النسخ الاحتياطية
FinOps|إدارة تكاليف السحابة
Nginx|إدارة خوادم الويب
Network Administration|إدارة الشبكات
Technical Support|الدعم التقني
IT Help Desk|مكتب المساعدة التقنية
`,
  "الأمن السيبراني والخصوصية": `
Cybersecurity|الأمن السيبراني
Information Security|أمن المعلومات
Network Security|أمن الشبكات
Penetration Testing|اختبار الاختراق
Ethical Hacking|الاختراق الأخلاقي
Application Security|أمن التطبيقات
Cloud Security|أمن السحابة
Digital Forensics|التحليل الجنائي الرقمي
Incident Response|الاستجابة للحوادث الأمنية
Malware Analysis|تحليل البرمجيات الخبيثة
Threat Intelligence|استخبارات التهديدات
Security Operations|عمليات الأمن السيبراني|soc
Identity and Access Management|إدارة الهوية والصلاحيات|iam
Cryptography|التشفير
Data Privacy|خصوصية البيانات
Secure Coding|البرمجة الآمنة
Vulnerability Assessment|تقييم الثغرات
Security Awareness|التوعية بالأمن الرقمي
OWASP|أمن تطبيقات الويب
Zero Trust Security|أمن انعدام الثقة
`,
  "اختبار البرمجيات والجودة": `
Quality Assurance|ضمان الجودة
Manual Testing|الاختبار اليدوي
Automated Testing|الاختبار الآلي
Unit Testing|اختبار الوحدات
Integration Testing|اختبار التكامل
End-to-End Testing|اختبار التطبيق كاملاً
Performance Testing|اختبار الأداء
Load Testing|اختبار التحمل
Security Testing|الاختبار الأمني
API Testing|اختبار واجهات الخدمات
Playwright|اختبار المتصفحات باستخدام بلاي رايت
Cypress|سايبرس
Selenium|سيلينيوم
Test Planning|تخطيط الاختبارات
Bug Tracking|متابعة الأخطاء البرمجية
Accessibility Testing|اختبار الإتاحة الرقمية
`,
  "التصميم وتجربة المستخدم": `
UI/UX Design|تصميم الواجهات وتجربة المستخدم
UX Research|أبحاث المستخدمين
Interaction Design|تصميم التفاعل
Design Systems|أنظمة التصميم
Prototyping|إنشاء النماذج الأولية
Usability Testing|اختبار قابلية الاستخدام
Information Architecture|هندسة المعلومات
Figma|فيغما
Graphic Design|التصميم الجرافيكي
Branding|بناء الهوية البصرية
Typography|تصميم الخطوط
Illustration|الرسم التوضيحي
Motion Graphics|الرسوم المتحركة التوضيحية
3D Modeling|النمذجة ثلاثية الأبعاد
Blender|بلندر
Photoshop|فوتوشوب
Illustrator|إليستريتور
Canva|كانفا
UX Writing|كتابة نصوص تجربة المستخدم
Service Design|تصميم الخدمات
`,
  "الألعاب والروبوتات والإلكترونيات": `
Game Development|تطوير الألعاب
Unity|يونيتي
Unreal Engine|أنريل إنجن
Godot|غودو
Game Design|تصميم الألعاب
Level Design|تصميم مراحل الألعاب
Technical Art|الفن التقني للألعاب
Shader Programming|برمجة المؤثرات البصرية
Three.js|رسوم الويب ثلاثية الأبعاد
Robotics|الروبوتات
Embedded Systems|الأنظمة المدمجة
Internet of Things|إنترنت الأشياء|iot
Arduino|أردوينو
Raspberry Pi|راسبيري باي
PCB Design|تصميم الدارات المطبوعة
Electronics|الإلكترونيات
3D Printing|الطباعة ثلاثية الأبعاد
CAD|التصميم بمساعدة الحاسوب
Mechatronics|الميكاترونكس
Control Systems|أنظمة التحكم
`,
  "الأتمتة والإنتاجية الرقمية": `
Workflow Automation|أتمتة سير العمل
No-Code Development|بناء التطبيقات دون برمجة
Low-Code Development|تطوير التطبيقات بقليل من البرمجة
n8n|أتمتة العمليات باستخدام إن إيت إن
Zapier|زابير
Make|أتمتة العمليات باستخدام ميك
Microsoft Excel|إكسل
Excel VBA|برمجة إكسل
Google Sheets|جداول غوغل
Google Apps Script|أتمتة أدوات غوغل
Microsoft Power Automate|أتمتة مايكروسوفت
Notion|نوشن
Microsoft Office|برامج مايكروسوفت المكتبية
Google Workspace|أدوات غوغل للعمل
Digital Literacy|المهارات الرقمية الأساسية
Computer Maintenance|صيانة الحاسوب
`,
  "الإدارة وريادة الأعمال": `
Project Management|إدارة المشاريع
Agile|الإدارة الرشيقة
Scrum|سكرم
Kanban|كانبان
Product Management|إدارة المنتجات
Business Management|إدارة الأعمال
Entrepreneurship|ريادة الأعمال
Business Development|تطوير الأعمال
Operations Management|إدارة العمليات
Strategic Planning|التخطيط الاستراتيجي
Risk Management|إدارة المخاطر
Budget Management|إدارة الميزانيات
Human Resources|الموارد البشرية
Recruiting|التوظيف
Volunteer Management|إدارة المتطوعين
Community Management|إدارة المجتمعات
Stakeholder Management|إدارة أصحاب المصلحة
Grant Writing|كتابة طلبات المنح
Fundraising|جمع التبرعات
Social Entrepreneurship|ريادة الأعمال الاجتماعية
`,
  "التسويق والمحتوى والإعلام": `
Digital Marketing|التسويق الرقمي
Social Media Marketing|التسويق عبر وسائل التواصل
Content Marketing|التسويق بالمحتوى
SEO|تحسين الظهور في محركات البحث
Marketing Analytics|تحليل بيانات التسويق
Market Research|أبحاث السوق
Copywriting|الكتابة الإعلانية
Content Creation|صناعة المحتوى
Technical Writing|الكتابة التقنية
Journalism|الصحافة
Public Relations|العلاقات العامة
Photography|التصوير الفوتوغرافي
Video Production|إنتاج الفيديو
Video Editing|المونتاج
Podcasting|إنتاج البودكاست
Audio Editing|تحرير الصوت
Storytelling|السرد القصصي
Social Media Management|إدارة حسابات التواصل
`,
  "التعليم واللغات والبحث": `
Teaching|التدريس
Online Teaching|التعليم عن بعد
Instructional Design|التصميم التعليمي
Curriculum Development|تطوير المناهج
Training and Development|التدريب والتطوير
Mentoring|الإرشاد
Academic Research|البحث الأكاديمي
Scientific Writing|الكتابة العلمية
Translation|الترجمة
Interpretation|الترجمة الشفهية
Technical Translation|الترجمة التقنية
Localization|التوطين اللغوي
Arabic Language Teaching|تعليم اللغة العربية
English Language Teaching|تعليم اللغة الإنجليزية
Turkish Language Teaching|تعليم اللغة التركية
Sign Language|لغة الإشارة
Library Management|إدارة المكتبات
Survey Design|تصميم الاستبيانات
`,
  "مهارات شخصية ومجتمعية": `
Leadership|القيادة
Communication|التواصل
Teamwork|العمل الجماعي
Problem Solving|حل المشكلات
Critical Thinking|التفكير النقدي
Time Management|إدارة الوقت
Public Speaking|الإلقاء والخطابة
Negotiation|التفاوض
Conflict Resolution|حل النزاعات
Emotional Intelligence|الذكاء العاطفي
Event Planning|تخطيط الفعاليات
Event Management|إدارة الفعاليات
Community Outreach|التواصل المجتمعي
First Aid|الإسعافات الأولية
Psychological First Aid|الإسعاف النفسي الأولي
Disability Inclusion|دمج الأشخاص ذوي الإعاقة
Child Protection|حماية الطفل
Environmental Awareness|التوعية البيئية
Customer Service|خدمة المستفيدين
Logistics|الخدمات اللوجستية
`,
};

// Product names, programming languages and technical abbreviations keep their
// conventional spelling. Arabic descriptions remain searchable aliases.
const englishLabels = new Set(`
JavaScript|TypeScript|Python|Java|C#|C++|PHP|Go|Rust|Ruby|HTML|CSS|
React|Next.js|Vue.js|Angular|Svelte|Node.js|NestJS|Django|FastAPI|Laravel|ASP.NET|
WordPress|Shopify|WebAssembly|WebSockets|Flutter|Dart|React Native|Swift|Kotlin|
Jetpack Compose|SwiftUI|Kotlin Multiplatform|Electron|Tauri|.NET MAUI|
MLOps|TensorFlow|PyTorch|Pandas|NumPy|Power BI|Tableau|Arabic NLP|OCR|
SQL|PostgreSQL|MySQL|MongoDB|Redis|SQLite|ETL|GraphQL|REST API|Apache Kafka|
AWS|Azure|Google Cloud Platform|Docker|Kubernetes|Linux|DevOps|CI/CD|Terraform|
Ansible|Git|GitHub Actions|Cloudflare Workers|FinOps|Nginx|OWASP|
Playwright|Cypress|Selenium|UI/UX Design|Figma|Blender|Photoshop|Illustrator|Canva|
Unity|Unreal Engine|Godot|Three.js|Arduino|Raspberry Pi|PCB Design|CAD|
n8n|Zapier|Make|Microsoft Excel|Excel VBA|Google Sheets|Google Apps Script|
Microsoft Power Automate|Notion|Microsoft Office|Google Workspace|SEO
`.split('|').map(value => value.trim()).filter(Boolean));

const curated = Object.entries(categories).flatMap(([group, rows]) =>
  rows
    .trim()
    .split("\n")
    .map((row) => {
      const [value, label, ...aliases] = row.trim().split("|");
      return {
        value,
        label: englishLabels.has(value) ? value : label,
        group,
        searchText: [value, label, ...aliases, group].join(" "),
      };
    }),
);
const catalog = new Map<string, SearchableTagOption>();
for (const item of curated) catalog.set(item.value.toLowerCase(), item);
for (const value of POPULAR_SKILLS)
  if (!catalog.has(value.toLowerCase()))
    catalog.set(value.toLowerCase(), {
      value,
      label: value,
      group: "مجالات ومهارات إضافية",
      searchText: value,
    });
export const SKILL_CATALOG = [...catalog.values()];
export const SKILL_CATALOG_SUGGESTIONS = [
  "Python",
  "JavaScript",
  "Artificial Intelligence",
  "Cybersecurity",
  "UI/UX Design",
  "Data Analysis",
  "Project Management",
  "Communication",
  "Digital Marketing",
  "Teaching",
  "Volunteer Management",
  "First Aid",
];
export function withCustomSkills(names: string[]): SearchableTagOption[] {
  const merged = new Map(
    SKILL_CATALOG.map((item) => [item.value.toLowerCase(), item]),
  );
  for (const value of names)
    if (!merged.has(value.trim().toLowerCase()))
      merged.set(value.trim().toLowerCase(), {
        value: value.trim(),
        label: value.trim(),
        group: "اهتمامات أضافها الأعضاء",
      });
  return [...merged.values()];
}
