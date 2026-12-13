import { useResource, date } from './shared';

type AdminNote = { id: string; author_name: string; project_name: string; note: string; created_at: string };

export function ApplicantAdminNotes({ applicationId }: { applicationId: string }) {
  const r = useResource<{ notes: AdminNote[] }>(`/applications/${encodeURIComponent(applicationId)}/admin-notes`);
  if (r.error) return <p className="ops-message error">تعذّر تحميل الملاحظات الإدارية السابقة.</p>;
  if (!r.data?.notes.length) return null;
  return <details className="ops-review-note">
    <summary className="font-semibold">ملاحظات إدارية سابقة — خاصة بالإدارة ({r.data.notes.length})</summary>
    {r.data.notes.map(note => <div key={note.id} className="mt-3 border-t border-emerald-900/10 pt-2">
      <p>بواسطة: {note.author_name} · المشروع: {note.project_name}</p>
      <p className="text-xs">{date(note.created_at)}</p>
      <p className="ops-prose">{note.note}</p>
    </div>)}
  </details>;
}
