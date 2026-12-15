// Inward (requirement) picker: lists every inward entry, Open first, then Closed / On hold.
export default function RequirementSelect({ reqs = [], value, onChange, placeholder = '— General pool —', showCompany = true }) {
  const label = (r) => `${r.code} · ${r.designation}${showCompany && r.company ? ` – ${r.company}` : ''}${r.status !== 'Open' ? ` (${r.status || '—'})` : ''}`;
  const groups = [['Open inward', reqs.filter((r) => r.status === 'Open')], ['Closed / On hold inward', reqs.filter((r) => r.status !== 'Open')]];
  return (
    <select className="input" value={value ?? ''} onChange={onChange}>
      <option value="">{placeholder}</option>
      {groups.map(([g, list]) => list.length > 0 && (
        <optgroup key={g} label={`${g} (${list.length})`}>
          {list.map((r) => <option key={r.id} value={r.id}>{label(r)}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
