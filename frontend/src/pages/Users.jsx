import { useEffect, useState, useCallback } from 'react';
import { get, post, put, apiDelete } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { roleLabel, formatDateTime, statusColor } from '../utils/format.js';
import { PageHeader, Spinner, Badge, Toolbar } from '../components/ui.jsx';
import Table from '../components/Table.jsx';
import { Modal, ConfirmDialog } from '../components/Modal.jsx';
import { Button, Field, Input, PasswordInput, Select } from '../components/Fields.jsx';

const EMPTY = { fullName: '', username: '', email: '', password: '', role: 'ACCOUNTANT', status: 'ACTIVE', branch: '' };

export default function Users() {
  const { can, user: me } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [branches, setBranches] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await get('/users', { search, page, limit: 20 });
      setRows(d.items);
      setTotal(d.total);
      setPages(d.pages);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  }, [search, page, toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    get('/branches').then((d) => {
      const items = d.items || [];
      setBranches(items);
      // default to active/selected branch for new users
      const stored = localStorage.getItem('sms_branch') || '';
      const fallback = items.find((b) => b._id === stored)?._id || items.find((b) => b.isMain)?._id || items[0]?._id || '';
      setForm((f) => ({ ...f, branch: f.branch || fallback }));
    }).catch(() => {});
  }, []);

  const openCreate = () => {
    const stored = localStorage.getItem('sms_branch') || '';
    const fallback = branches.find((b) => b._id === stored)?._id || branches.find((b) => b.isMain)?._id || branches[0]?._id || '';
    setForm({ ...EMPTY, branch: fallback });
    setModal('create');
  };
  const openEdit = (u) => {
    setForm({
      fullName: u.fullName,
      username: u.username,
      email: u.email || '',
      password: '',
      role: u.role,
      status: u.status,
      branch: u.branch || '',
    });
    setModal(u);
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.username.trim()) return toast.error('Name and username are required');
    if (modal === 'create' && !form.password) return toast.error('Password is required');
    setSaving(true);
    try {
      const payload = { ...form };
      if (!payload.password) delete payload.password;
      if (['SUPER_ADMIN', 'BIG_BOSS'].includes(payload.role)) payload.branch = null;
      if (modal === 'create') {
        await post('/users', payload);
        toast.success('User created');
      } else {
        await put(`/users/${modal.id}`, payload);
        toast.success('User updated');
      }
      setModal(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  const doDelete = async () => {
    setSaving(true);
    try {
      const d = await apiDelete(`/users/${toDelete.id}`);
      toast.success(d.message || 'User deleted');
      setToDelete(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  const isGlobalRole = ['SUPER_ADMIN', 'BIG_BOSS'].includes(form.role);
  const branchName = (id) => branches.find((b) => b._id === id)?.name || (id ? '—' : 'All branches');

  const roleOptions = ['SUPER_ADMIN', 'ACCOUNTANT', 'BIG_BOSS'].filter((r) => r !== 'SUPER_ADMIN' || me?.role === 'SUPER_ADMIN');

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle={`${total} users`}
        actions={can('users:create') && <Button onClick={openCreate}>+ Add User</Button>}
      />

      <Toolbar>
        <Input placeholder="Search users…" value={search} onChange={(e) => { setPage(1); setSearch(e.target.value); }} className="max-w-sm" />
      </Toolbar>

      {loading ? <Spinner /> : (
        <Table
          columns={[
            { key: 'fullName', label: 'Name', render: (r) => <span className="font-medium text-gray-900 dark:text-gray-100">{r.fullName}</span> },
            { key: 'username', label: 'Username' },
            { key: 'role', label: 'Role', render: (r) => roleLabel(r.role) },
            { key: 'branch', label: 'Branch', render: (r) => ['SUPER_ADMIN','BIG_BOSS'].includes(r.role) ? <span className="text-gray-400">All</span> : branchName(r.branch) },
            { key: 'status', label: 'Status', render: (r) => <Badge className={statusColor(r.status)}>{r.status}</Badge> },
            { key: 'lastLoginAt', label: 'Last Login', render: (r) => r.lastLoginAt ? formatDateTime(r.lastLoginAt) : 'Never' },
            {
              key: 'actions', label: '', className: 'text-right', render: (r) => (
                <span className="flex justify-end gap-3 whitespace-nowrap text-sm">
                  {can('users:manage') && <button onClick={() => openEdit(r)} className="font-medium text-green-700 dark:text-green-400 hover:underline">Edit</button>}
                  {can('users:delete') && r.id !== me?.id && (
                    <button onClick={() => setToDelete(r)} className="font-medium text-red-600 dark:text-red-400 hover:underline">Delete</button>
                  )}
                </span>
              )
            },
          ]}
          rows={rows}
          page={page}
          pages={pages}
          total={total}
          onPage={setPage}
        />
      )}

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal === 'create' ? 'Add User' : 'Edit User'}
        footer={<><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button></>}
      >
        <form onSubmit={save} className="space-y-4">
          <Field label="Full Name" required><Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Username" required><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Role">
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {roleOptions.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ACTIVE">Active</option>
                <option value="DISABLED">Disabled</option>
              </Select>
            </Field>
          </div>
          {!isGlobalRole && (
            <Field label="Branch" hint="Accountants are assigned to one branch. If you leave it, the active branch will be used.">
              <Select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}>
                <option value="">Select branch…</option>
                {branches.map((b) => <option key={b._id} value={b._id}>{b.name}{b.isMain ? ' (Main)' : ''}</option>)}
              </Select>
              {branches.length === 0 && (
                <p className="mt-1 text-xs text-amber-600">No branches found. Run migration first: <code>npm run migrate:branches</code> (backend), then refresh.</p>
              )}
            </Field>
          )}
          <Field label={modal === 'create' ? 'Password' : 'New Password'} required={modal === 'create'} hint={modal !== 'create' ? 'Leave blank to keep unchanged.' : ''}>
            <PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={doDelete}
        loading={saving}
        title="Delete user?"
        message={`This will permanently remove ${toDelete?.fullName || 'this user'} (@${toDelete?.username}). Audit logs will keep their past actions.`}
        confirmLabel="Delete User"
        confirmClass="bg-red-600 hover:bg-red-700"
      />
    </div>
  );
}
