# Arabic interface language

All authored Arabic interface copy should use clear, friendly Modern Standard Arabic (الفصحى). Avoid colloquial words and constructions in labels, placeholders, help, validation, errors, notifications, accessibility names and generated Arabic assistant text. Keep sentences brief and explain actions directly, without unnecessarily formal language.

Examples applied across feedback, audit/change summaries, notification-delivery explanations, privacy, community, attendance, registration and the assistant launcher:

- `شو تغيّر؟` → `ما الذي تغيّر؟`
- `ما حضر` → `لم يحضر`
- `بدك مساعدة؟ اكبسني` → `هل تحتاج إلى مساعدة؟`
- `ما في طلبات` → `لا توجد طلبات`
- Complaint spelling is standardized as `الشكاوى`.

Service errors and network failures shown by the main API clients now have Arabic messages or Arabic fallbacks; technical English diagnostics are not displayed as interface copy. Existing Arabic service messages are preserved. Arabic output instructions for the chatbot and task/note assistants explicitly require Modern Standard Arabic, even when the incoming question uses dialect. External AI services remain unconfigured locally, so their generated output was not exercised against a live provider.

Do not rewrite member-authored project names, descriptions, submissions, administrative messages or quoted content as part of interface localization. Those are user data rather than product instructions.

Validation: source scans across active frontend/backend/chatbot files found no remaining targeted dialect expressions in authored copy; both frontend/backend type checks and the frontend production build passed. Error-message checks verified Arabic normalization, fallback behavior and preservation of original Arabic messages. The local browser review confirmed formal Arabic feedback labels, help text, complaint navigation and assistant launcher without submitting or changing user data.
