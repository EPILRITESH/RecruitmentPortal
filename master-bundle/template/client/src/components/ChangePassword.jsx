import { useState } from 'react';
import { api } from '../api';
import { Modal, Button, Field, ErrorBox, toast } from './ui';

/** forced = first login with a temporary password (cannot be closed) */
export default function ChangePassword({ forced, onDone, onClose }) {
  const [f, setF] = useState({ current: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const save = async () => {
    if (f.password !== f.confirm) return setError('New passwords do not match');
    setBusy(true); setError(null);
    try {
      await api('/me/password', { method: 'POST', body: { current: f.current, password: f.password } });
      toast('Password changed');
      onDone?.();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const input = (k, label) => (
    <Field label={label} className="mb-3"><input className="input" type="password" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <Modal open title={forced ? 'Set your own password' : 'Change password'} onClose={forced ? undefined : onClose}
      footer={<Button onClick={save} loading={busy}>Save password</Button>}>
      {forced && <p className="mb-3 text-sm text-slate-600">You are using a temporary password. Please set your own password (8+ characters, letters and numbers).</p>}
      {input('current', 'Current password')}{input('password', 'New password')}{input('confirm', 'Confirm new password')}
      <ErrorBox error={error} />
    </Modal>
  );
}
