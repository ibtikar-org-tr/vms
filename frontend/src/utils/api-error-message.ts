// Keep service diagnostics out of the interface while preserving useful Arabic errors.
export function arabicApiError(message: unknown, fallback = 'تعذّر إتمام الطلب. حاول مرة أخرى.') {
  const text = typeof message === 'string' ? message.trim() : '';
  if (!text) return fallback;
  if (/[\u0621-\u064a]/.test(text)) return text;
  if (/unauthorized|unauthenticated|session expired|invalid token/i.test(text)) return 'انتهت جلسة الدخول أو تعذّر التحقق منها. سجّل الدخول مجدداً.';
  if (/forbidden|permission|access denied|not permitted/i.test(text)) return 'ليست لديك صلاحية لتنفيذ هذا الإجراء.';
  if (/not found/i.test(text)) return 'العنصر المطلوب غير موجود أو لم يعد متاحاً.';
  if (/too many requests|rate limit/i.test(text)) return 'تجاوزت الحد المسموح للطلبات. حاول لاحقاً.';
  if (/failed to fetch|network error|networkerror/i.test(text)) return 'تعذّر الاتصال بالخادم. تحقّق من اتصالك وحاول مجدداً.';
  if (/already exists|duplicate/i.test(text)) return 'هذه البيانات مسجّلة مسبقاً.';
  if (/invalid|required|validation|must be|expected/i.test(text)) return 'تحقّق من الحقول المطلوبة وصحة البيانات.';
  return fallback;
}
