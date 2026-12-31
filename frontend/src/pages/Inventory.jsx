import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { get, post, put } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate, money, statusColor } from '../utils/format.js';
import { isIntInRange } from '../utils/validate.js';
import { PageHeader, Spinner, Badge, Toolbar } from '../components/ui.jsx';
import Table from '../components/Table.jsx';
import { Modal } from '../components/Modal.jsx';
import { Button, Field, Input, Textarea } from '../components/Fields.jsx';

const blankLine = () => ({ name: '', description: '', quantity: 1, unitPrice: '' });
const dateInput = () => new Date().toISOString().slice(0, 10);

export default function Inventory() {
  const { can } = useAuth();
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ supplier: '', purchaseDate: dateInput(), notes: '', items: [blankLine()] });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await get('/inventory/purchases', { limit: 100, search, status });
      setItems(data.items || []);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, [search, status, toast]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const id = location.state?.editPurchase;
    if (!id || loading) return;
    const purchase = items.find((item) => item._id === id);
    if (purchase) openEdit(purchase);
    navigate('/app/inventory', { replace: true, state: null });
  }, [items, loading, location.state, navigate]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ supplier: '', purchaseDate: dateInput(), notes: '', items: [blankLine()] });
    setModal(true);
  };

  const openEdit = (purchase) => {
    if (purchase.status !== 'DRAFT') return toast.error('Only draft purchases can be edited');
    setEditingId(purchase._id);
    setForm({
      supplier: purchase.supplier || '',
      purchaseDate: purchase.purchaseDate ? new Date(purchase.purchaseDate).toISOString().slice(0, 10) : dateInput(),
      notes: purchase.notes || '',
      items: (purchase.items || []).map((line) => ({ name: line.name, description: line.description || '', quantity: line.quantity, unitPrice: line.unitPrice })),
    });
    setModal(true);
  };

  const updateLine = (index, key, value) => setForm((current) => ({
    ...current,
    items: current.items.map((line, lineIndex) => lineIndex === index ? { ...line, [key]: value } : line),
  }));

  const total = form.items.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0), 0);

  const save = async (event) => {
    event.preventDefault();
    if (!form.supplier.trim()) return toast.error('Enter the supplier name');
    if (!form.purchaseDate) return toast.error('Choose the purchase date');
    if (!form.items.length) return toast.error('Add at least one purchased item');
    for (const line of form.items) {
      if (!line.name.trim()) return toast.error('Enter a name for every purchased item');
      if (!isIntInRange(line.quantity, 1)) return toast.error(`Enter a whole-number quantity for ${line.name}`);
      if (!isIntInRange(line.unitPrice, 1)) return toast.error(`Enter a valid unit price for ${line.name}`);
    }
    setSaving(true);
    try {
      const payload = { ...form, items: form.items.map((line) => ({ ...line, quantity: Number(line.quantity), unitPrice: Number(line.unitPrice) })) };
      const result = editingId
        ? await put(`/inventory/purchases/${editingId}`, payload)
        : await post('/inventory/purchases', payload);
      toast.success(editingId ? 'Inventory purchase draft updated' : 'Inventory purchase draft saved');
      setModal(false);
      await load();
      navigate(`/app/inventory/purchases/${result.item._id}/receipt`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  return <div>
    <PageHeader
      title="Inventory Purchases"
      subtitle="Record purchased items and supplier receipts, then approve the payment when it is confirmed."
      actions={can('inventory:create') && <Button onClick={openCreate}><i className="bi bi-plus-lg mr-1" /> Record Purchase</Button>}
    />
    <Toolbar>
      <Input aria-label="Search inventory purchases" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search supplier, item, reference…" className="max-w-sm" />
      <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200">
        <option value="">All purchase statuses</option><option value="DRAFT">Draft / awaiting payment</option><option value="PAID">Paid / approved</option>
      </select>
    </Toolbar>
    {loading ? <Spinner /> : <Table
      columns={[
        { key: 'supplier', label: 'Supplier', render: (row) => <span className="font-semibold text-gray-900 dark:text-gray-100">{row.supplier}</span> },
        { key: 'items', label: 'Items', render: (row) => <span>{(row.items || []).length} item line{(row.items || []).length === 1 ? '' : 's'}</span> },
        { key: 'purchaseDate', label: 'Purchase Date', render: (row) => formatDate(row.purchaseDate) },
        { key: 'totalAmount', label: 'Total', className: 'text-right font-semibold', render: (row) => money(row.totalAmount) },
        { key: 'status', label: 'Status', render: (row) => <Badge className={statusColor(row.status)}>{row.status === 'PAID' ? 'PAID / APPROVED' : 'DRAFT'}</Badge> },
        { key: 'createdBy', label: 'Recorded By', render: (row) => row.createdBy?.fullName || '—' },
        { key: 'actions', label: '', className: 'text-right', render: (row) => <span className="flex justify-end gap-3 whitespace-nowrap">
          {row.status === 'DRAFT' && can('inventory:create') && <button onClick={() => openEdit(row)} className="font-medium text-gray-600 hover:underline dark:text-gray-300">Edit</button>}
          <Link to={`/app/inventory/purchases/${row._id}/receipt`} className="font-semibold text-green-700 hover:underline dark:text-green-400">Receipt / Print</Link>
        </span> },
      ]}
      rows={items}
      emptyTitle="No inventory purchases recorded"
      emptyMessage="Record a supplier purchase to save its item details and receipt proof."
    />}

    <Modal open={modal} onClose={() => setModal(false)} title={editingId ? 'Edit Inventory Purchase Draft' : 'Record Inventory Purchase'} size="lg" footer={<>
      <Button variant="secondary" onClick={() => setModal(false)}>Cancel</Button>
      <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save Draft'}</Button>
    </>}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Supplier" required><Input value={form.supplier} onChange={(event) => setForm({ ...form, supplier: event.target.value })} placeholder="Supplier or shop name" /></Field>
          <Field label="Purchase Date" required><Input type="date" value={form.purchaseDate} onChange={(event) => setForm({ ...form, purchaseDate: event.target.value })} /></Field>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between"><div><h3 className="text-sm font-semibold">Purchased items</h3><p className="text-xs text-gray-500">Enter quantity and unit cost; each line and the total are calculated.</p></div><Button type="button" variant="secondary" onClick={() => setForm({ ...form, items: [...form.items, blankLine()] })}><i className="bi bi-plus-lg mr-1" /> Add Item</Button></div>
          <div className="space-y-2">
            {form.items.map((line, index) => <div key={index} className="grid gap-2 rounded-xl border border-gray-200 p-3 dark:border-gray-700 sm:grid-cols-[1.2fr_1fr_.55fr_.8fr_auto]">
              <Input aria-label="Item name" value={line.name} onChange={(event) => updateLine(index, 'name', event.target.value)} placeholder="Item name" />
              <Input aria-label="Item description" value={line.description} onChange={(event) => updateLine(index, 'description', event.target.value)} placeholder="Description (optional)" />
              <Input aria-label="Quantity" type="number" min="1" value={line.quantity} onChange={(event) => updateLine(index, 'quantity', event.target.value)} placeholder="Qty" />
              <Input aria-label="Unit price" type="number" min="1" value={line.unitPrice} onChange={(event) => updateLine(index, 'unitPrice', event.target.value)} placeholder="Unit cost" />
              <button type="button" aria-label="Remove item" disabled={form.items.length === 1} onClick={() => setForm({ ...form, items: form.items.filter((_, lineIndex) => lineIndex !== index) })} className="px-2 text-gray-400 hover:text-red-600 disabled:opacity-30"><i className="bi bi-trash" /></button>
              <p className="text-right text-xs text-gray-500 sm:col-span-5">Line total: <strong className="text-gray-800 dark:text-gray-200">{money((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0))}</strong></p>
            </div>)}
          </div>
          <div className="mt-3 flex justify-between rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-gray-800"><span className="font-semibold">Purchase total</span><strong>{money(total)}</strong></div>
        </div>
        <Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Optional purchase notes" /></Field>
      </form>
    </Modal>
  </div>;
}
