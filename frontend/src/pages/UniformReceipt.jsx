import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { get } from '../services/api.js';
import { PageHeader, Spinner } from '../components/ui.jsx';
import { Button } from '../components/Fields.jsx';
import { money, formatDate } from '../utils/format.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function UniformReceipt() {
  const { id } = useParams();
  const { profile, can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    get(`/uniforms/issuances/${id}`)
      .then(setData)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [id, toast]);

  if (loading) return <Spinner />;
  if (!data?.item) return <p className="text-sm text-gray-500">Uniform receipt not found.</p>;

  const receipt = data.item;
  const student = receipt.student || {};
  const items = receipt.items || [];
  const total = data.totalAmount ?? items.reduce((sum, line) => sum + Number(line.amount || 0), 0);
  const paid = Number(data.uniformPaid || 0);
  const brand = profile?.settings?.schoolName || 'Light Peace Academy';
  const logo = profile?.settings?.schoolLogo;

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="Uniform supplier receipt"
          subtitle="Approved itemized authorization, ready to print or save as PDF."
          actions={<div className="flex flex-wrap gap-2">
            <Link to="/app/uniforms"><Button variant="secondary">Back to uniforms</Button></Link>
            {can('uniforms:issue') && <Link to="/app/uniforms" state={{ editIssuance: receipt._id }}><Button variant="secondary"><i className="bi bi-pencil mr-1" /> Edit receipt</Button></Link>}
            <Button onClick={() => window.print()}><i className="bi bi-printer mr-1" /> Print / Save PDF</Button>
          </div>}
        />
      </div>

      <article className="uniform-receipt mx-auto rounded-2xl border border-gray-200 bg-white p-5 text-gray-900 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-center gap-3 border-b-2 border-emerald-800 pb-3">
          {logo ? <img src={logo} alt="School logo" className="h-11 w-11 rounded object-contain" /> : <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-800 text-xs font-extrabold text-white">LPA</div>}
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-emerald-800">{brand}</p>
            <h1 className="mt-0.5 text-lg font-extrabold leading-tight">UNIFORM SUPPLIER RECEIPT</h1>
            <p className="text-[10px] text-gray-500">Approved itemized issue · Present this slip to the supplier</p>
          </div>
          <div className="text-right">
            <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-emerald-800">Approved</span>
            <p className="mt-1 font-mono text-[10px] font-semibold">UNI-{String(receipt._id).slice(-8).toUpperCase()}</p>
            <p className="text-[9px] text-gray-500">{formatDate(receipt.createdAt, true)}</p>
          </div>
        </header>

        <section className="mt-3 grid grid-cols-2 gap-3 text-[10px]">
          <div className="rounded-lg bg-gray-50 p-2.5">
            <p className="mb-1 text-[8px] font-bold uppercase tracking-wider text-gray-400">Student</p>
            <p className="text-xs font-bold">{student.firstName} {student.lastName}</p>
            <p className="mt-0.5 text-gray-600">ID: {student.studentId || '—'} · Class: {student.class?.name || '—'}</p>
          </div>
          <div className="rounded-lg bg-gray-50 p-2.5">
            <p className="mb-1 text-[8px] font-bold uppercase tracking-wider text-gray-400">School record</p>
            <p className="font-semibold">{receipt.academicYear?.name || '—'} · {receipt.term || '—'}</p>
            <p className="mt-0.5 text-gray-600">Prepared by: {receipt.issuedBy?.fullName || receipt.issuedBy?.username || '—'}</p>
          </div>
        </section>

        <table className="mt-3 w-full border-collapse text-[10px]">
          <thead><tr className="border-y border-gray-300 text-left text-[8px] uppercase tracking-wider text-gray-500">
            <th className="py-1.5 pr-1">Item</th><th className="px-1 py-1.5">Size</th><th className="px-1 py-1.5 text-right">Qty</th><th className="px-1 py-1.5 text-right">Unit cost</th><th className="py-1.5 pl-1 text-right">Amount</th>
          </tr></thead>
          <tbody>{items.map((line, index) => {
            const quantity = Number(line.quantity || 0);
            const unitPrice = Number(line.unitPrice ?? (quantity ? Number(line.amount || 0) / quantity : 0));
            return <tr key={`${line.uniformItem}-${index}`} className="border-b border-gray-100">
              <td className="py-1.5 pr-1 font-semibold">{line.name}</td><td className="px-1 py-1.5 text-gray-600">{line.size || '—'}</td><td className="px-1 py-1.5 text-right">{quantity}</td><td className="px-1 py-1.5 text-right">{money(unitPrice, false)}</td><td className="py-1.5 pl-1 text-right font-semibold">{money(line.amount, false)}</td>
            </tr>;
          })}</tbody>
        </table>

        <section className="ml-auto mt-3 w-full max-w-[230px] space-y-1 text-[10px]">
          <div className="flex justify-between text-gray-600"><span>Uniform payment recorded</span><span>{money(paid, false)} RWF</span></div>
          <div className="flex justify-between border-t border-gray-300 pt-1.5 text-xs font-extrabold"><span>Approved receipt total</span><span>{money(total, false)} RWF</span></div>
          <div className="flex justify-between text-gray-500"><span>Unallocated paid balance</span><span>{money(data.remainingPaid || 0, false)} RWF</span></div>
        </section>

        {receipt.notes && <p className="mt-2 text-[9px] text-gray-600"><strong>Note:</strong> {receipt.notes}</p>}

        <section className="mt-5 grid grid-cols-2 gap-5 text-[9px]">
          <div className="border-t border-gray-400 pt-1.5"><p className="font-semibold">Approved by</p><p className="text-gray-500">Accountant / authorized signature</p><div className="h-5" /></div>
          <div className="border-t border-gray-400 pt-1.5"><p className="font-semibold text-emerald-800">Received by</p><p className="text-gray-500">Student / supplier acknowledgment</p><div className="h-5" /></div>
        </section>
        <footer className="mt-3 border-t border-dashed border-gray-300 pt-2 text-center text-[8px] text-gray-500">This receipt authorizes the listed items only. Supplier: please verify the receipt number and retain this copy.</footer>
      </article>
    </div>
  );
}
