'use client';

import { useRouter } from 'next/navigation';

/** Lets an agent choose which student an application is for. The choice travels in the address as ?student=. */
export function StudentPicker({ students, value, path, query }: { students: { id: string; name: string; email: string }[]; value: string; path: string; query: Record<string, string> }) {
  const router = useRouter();
  return (
    <label className="stupick">
      <span>Student</span>
      <select className="fin" value={value} aria-label="Student this application is for"
        onChange={(e) => router.replace(`${path}?${new URLSearchParams({ ...query, student: e.target.value }).toString()}`)}>
        {students.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.email}</option>)}
      </select>
    </label>
  );
}
