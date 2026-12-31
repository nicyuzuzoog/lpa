import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate, money } from '../utils/format.js';
import { PageHeader, Spinner, Badge } from '../components/ui.jsx';
import { Button, Field, Input, Select } from '../components/Fields.jsx';

const today = () => new Date().toISOString().slice(0, 10);

export default function InventoryPurchaseReceipt() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [purchase, setPurchase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [paidAt, setPaidAt] = useState(today());

  const reload = useCallback(async () => {
    const data = await get(`/inventory/purchases/${id}`);
    setPurchase(data.item);
    setPaidAmount(String(data.item.totalAmount || ''));
  }, [id]);

  useEffect(() => {
    setLoading(true);
    reload().catch((error) => toast.error(error.message)).finally(() => setLoading(false));
  }, [reload, toast]);

  if (loading) return <Spinner />;
  if (!purchase) return <p className="text-sm text-gray-500">Inventory purchase not found.</p>;

  const paid = purchase.status === 'PAID';
  const approve = async () => {
    if (Number(paidAmount) !== Number(purchase.totalAmount)) return toast.error(`Paid amount must equal ${money(purchase.totalAmount)}`);
    setSaving(true);
    try {
      await post(`/inventory/purchases/${id}/approve`, {
        paidAmount: Number(paidAmount), paymentMethod, paymentReference, paidAt,
      });
      toast.success('Inventory payment approved and recorded');
      await reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadReceipts = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    if (files.some((file) => !['application/pdf', 'image/png'].includes(file.type))) return toast.error('Choose PDF or PNG files only');
    if (files.some((file) => file.size > 8_000_000)) return toast.error('Each receipt file must be smaller than 8 MB');
    setUploading(true);
    try {
      for (const file of files) {
        const signed = await post(`/inventory/purchases/${id}/upload-signature`, { contentType: file.type });
        const upload = signed.upload;
        const body = new FormData();
        body.append('file', file);
        body.append('api_key', upload.apiKey);
        body.append('timestamp', String(upload.timestamp));
        body.append('folder', upload.folder);
        body.append('public_id', upload.publicId);
        body.append('signature', upload.signature);
        const response = await fetch(`https://api.cloudinary.com/v1_1/${upload.cloudName}/${upload.resourceType}/upload`, { method: 'POST', body });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error?.message || 'Cloudinary upload failed');
        await post(`/inventory/purchases/${id}/attachments`, {
          cloudinaryPublicId: result.public_id,
          url: result.secure_url,
          resourceType: result.resource_type,
          format: result.format,
          originalName: file.name,
          bytes: result.bytes,
        });
      }
      toast.success(files.length === 1 ? 'Receipt file saved to Cloudinary' : 'Receipt files saved to Cloudinary');
      await reload();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setUploading(false);
    }
  };

  return <div>
    <div className="no-print">
      <PageHeader title="Inventory Purchase Receipt" subtitle={paid ? 'Payment is approved. This purchase receipt can be printed again anytime.' : 'Draft purchase. Confirm payment here after it has been paid.'} actions={<div className="flex flex-wrap gap-2">
        <Link to="/app/inventory"><Button variant="secondary">Back to Inventory</Button></Link>
        {!paid && can('inventory:create') && <Button variant="secondary" onClick={() => navigate('/app/inventory', { state: { editPurchase: purchase._id } })}><i className="bi bi-pencil mr-1" /> Edit Draft</Button>}
        <Button onClick={() => window.print()}><i className="bi bi-printer mr-1" /> Print / Save PDF</Button>
      </div>} />
    </div>

    <article className="inventory-purchase-receipt mx-auto max-w-3xl rounded-2xl border border-gray-200 bg-white p-6 text-gray-900 shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="flex items-start justify-between gap-4 border-b-2 border-emerald-800 pb-4">
        <div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-800">Light Peace Academy · Inventory</p><h1 className="mt-1 text-2xl font-extrabold">PURCHASE RECEIPT</h1><p className="mt-1 text-xs text-gray-500">Supplier purchase record and payment acknowledgment</p></div>
        <div className="text-right"><Badge className={paid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}>{paid ? 'PAID / APPROVED' : 'DRAFT · UNPAID'}</Badge><p className="mt-2 font-mono text-xs font-bold">INV-{String(purchase._id).slice(-8).toUpperCase()}</p><p className="mt-1 text-xs text-gray-500">{formatDate(purchase.purchaseDate, true)}</p></div>
      </header>

      <section className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-gray-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Supplier</p><p className="mt-1 font-semibold">{purchase.supplier}</p></div>
        <div className="rounded-xl bg-gray-50 p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Recorded by</p><p className="mt-1 font-semibold">{purchase.createdBy?.fullName || purchase.createdBy?.username || '—'}</p></div>
      </section>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead><tr className="border-y border-gray-300 text-left text-[10px] uppercase tracking-wide text-gray-500"><th className="py-2 pr-2">Item / Description</th><th className="px-2 py-2 text-right">Qty</th><th className="px-2 py-2 text-right">Unit Cost</th><th className="py-2 pl-2 text-right">Amount</th></tr></thead>
          <tbody>{purchase.items.map((line, index) => <tr key={`${line.name}-${index}`} className="border-b border-gray-100"><td className="py-3 pr-2"><span className="font-semibold">{line.name}</span>{line.description && <span className="block text-xs text-gray-500">{line.description}</span>}</td><td className="px-2 py-3 text-right">{line.quantity}</td><td className="px-2 py-3 text-right">{money(line.unitPrice)}</td><td className="py-3 pl-2 text-right font-semibold">{money(line.amount)}</td></tr>)}</tbody>
        </table>
      </div>

      <section className="ml-auto mt-4 max-w-xs space-y-2 border-t border-gray-300 pt-3 text-sm"><div className="flex justify-between text-gray-500"><span>Items</span><span>{purchase.items.length}</span></div><div className="flex justify-between text-lg font-extrabold"><span>Total</span><span>{money(purchase.totalAmount)}</span></div>{paid && <><div className="flex justify-between"><span className="text-gray-500">Paid amount</span><span className="font-semibold">{money(purchase.paidAmount)}</span></div><div className="flex justify-between"><span className="text-gray-500">Payment method</span><span className="font-semibold">{purchase.paymentMethod}</span></div><div className="flex justify-between"><span className="text-gray-500">Paid date</span><span className="font-semibold">{formatDate(purchase.paidAt, true)}</span></div>{purchase.paymentReference && <div className="flex justify-between gap-4"><span className="text-gray-500">Reference</span><span className="font-semibold">{purchase.paymentReference}</span></div>}</>}</section>

      {purchase.notes && <p className="mt-4 rounded-lg bg-gray-50 p-3 text-xs"><strong>Notes:</strong> {purchase.notes}</p>}
      <section className="mt-10 grid grid-cols-2 gap-8 text-xs"><div className="border-t border-gray-400 pt-2"><p className="font-semibold">Recorded / prepared by</p><p className="text-gray-500">{purchase.createdBy?.fullName || 'Authorized staff'}</p></div><div className="border-t border-gray-400 pt-2"><p className="font-semibold">{paid ? 'Payment approved by' : 'Payment approval'}</p><p className="text-gray-500">{paid ? (purchase.paidBy?.fullName || 'Authorized staff') : 'Pending payment confirmation'}</p></div></section>
      <footer className="mt-7 border-t border-dashed border-gray-300 pt-3 text-center text-[10px] text-gray-500">{paid ? 'Inventory purchase payment has been confirmed and recorded.' : 'Draft record. Payment has not yet been approved.'}</footer>
    </article>

    {!paid && can('inventory:approve') && <section className="no-print mx-auto mt-5 max-w-3xl rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm dark:border-emerald-900/40 dark:bg-ink-900">
      <h2 className="text-sm font-bold text-gray-900 dark:text-gray-100">Approve payment</h2><p className="mt-1 text-xs text-gray-500">Mark this purchase paid only after confirming the amount matches the receipt total.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Amount Paid (RWF)" required><Input type="number" min="1" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} /></Field>
        <Field label="Payment Method" required><Select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="CASH">Cash</option><option value="BANK">Bank</option><option value="MOMO">Mobile Money</option><option value="CHEQUE">Cheque</option><option value="OTHER">Other</option></Select></Field>
        <Field label="Paid Date" required><Input type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} /></Field>
        <Field label="Reference"><Input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Optional" /></Field>
      </div>
      <Button className="mt-3" onClick={approve} disabled={saving}>{saving ? 'Approving…' : 'Confirm Paid & Approve'}</Button>
    </section>}

    <section className="no-print mx-auto mt-5 max-w-3xl rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-ink-800 dark:bg-ink-900">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Supplier receipt files</h2><p className="mt-1 text-xs text-gray-500">Save PDF or PNG copies in Cloudinary and reopen them whenever printing is needed.</p></div>{can('inventory:create') && <label className={`cursor-pointer rounded-lg bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700 ${uploading ? 'pointer-events-none opacity-60' : ''}`}><i className={`bi ${uploading ? 'bi-arrow-repeat animate-spin' : 'bi-cloud-arrow-up'} mr-1`} />{uploading ? 'Uploading…' : 'Upload PDF / PNG'}<input className="hidden" type="file" accept="application/pdf,image/png" multiple disabled={uploading} onChange={uploadReceipts} /></label>}</div>
      {purchase.attachments?.length ? <div className="mt-3 divide-y divide-gray-100 dark:divide-gray-800">{purchase.attachments.map((file) => <div key={file.cloudinaryPublicId} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="flex items-center gap-3"><i className={`bi ${file.format === 'pdf' ? 'bi-file-earmark-pdf' : 'bi-file-earmark-image'} text-xl text-emerald-700`} /><div><p className="text-sm font-medium">{file.originalName}</p><p className="text-xs text-gray-500">{file.format.toUpperCase()} · {formatDate(file.uploadedAt)}</p></div></div><a href={file.url} target="_blank" rel="noreferrer" className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-green-700 hover:bg-green-50 dark:border-gray-700 dark:text-green-300">Open / Print</a></div>)}</div> : <p className="mt-4 text-sm text-gray-500">No supplier receipt file attached yet.</p>}
    </section>
  </div>;
}
