// Add / edit window for any process – the inputs come from the process fields in project.config.js.
import { useState } from 'react';
import { api } from '../api';
import { Modal, Button, Field, ErrorBox, toast } from './ui';
import { FieldInput, useMasters } from './fields';

export default function RecordForm({ proc, record, defaults = {}, onClose, onSaved }) {
  const [f, setF] = useState(record?.fields || defaults);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const masters = useMasters();
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const r = record
        ? await api(`/records/${proc.key}/${record.id}`, { method: 'PUT', body: f })
        : await api(`/records/${proc.key}`, { method: 'POST', body: f });
      toast(record ? 'Saved' : `${proc.noun} added`);
      onSaved?.(r.id || record.id); onClose();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal open wide onClose={onClose} title={record ? `Edit ${record.code}` : `New ${proc.noun}`}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={save} loading={busy}>Save</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {proc.fields.map((fd) => (
          <Field key={fd.key} label={`${fd.label}${fd.required ? ' *' : ''}`} className={fd.type === 'textarea' ? 'sm:col-span-2' : ''}>
            <FieldInput field={fd} value={f[fd.key]} masters={masters} onChange={(v) => setF((x) => ({ ...x, [fd.key]: v }))} />
          </Field>
        ))}
      </div>
      <div className="mt-3"><ErrorBox error={error} /></div>
    </Modal>
  );
}
