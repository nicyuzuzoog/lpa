import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { get } from '../services/api.js';
import { PageHeader, Spinner } from '../components/UI.jsx';
import { Button } from '../components/Fields.jsx';
import { money, formatDate } from '../utils/format.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

export default function UniformReceipt() {
  const { id } = useParams();
  const { profile } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try { setData(await get(`/uniforms/issuances/${id}`)); }
      catch (e) { toast.error(e.message); }
      finally { setLoading(false); }
    })();
  }, [id]);

  if (loading) return <Spinner />;
  if (!data?.item) return <p className="text-sm text-gray-500">Uniform receipt not found.</p>;

  const item = data.item;
  const student = item.student || {};
  const items = item.items || [];
  const total = data.totalAmount ?? items.reduce((a, it) => a + Number(it.amount || 0), 0);
  const paid = data.uniformPaid ?? total;
  const balance = Math.max(0, paid - total);
  const brand = profile?.settings?.schoolName || 'School';
  const logo = profile?.settings?.schoolLogo;

  return (
    <div>
      <div className="no-print">
        <PageHeader title="Uniform Receipt" subtitle="Printable uniform issuance receipt" action={<div className="flex gap-2"><Link to="/app/uniforms"><Button variant="secondary">Back</Button></Link><Button onClick={() => window.print()}><i className="bi bi-printer mr-1" /> Print / Save PDF</Button></div>} />
      </div>

      <div className="mx-auto max-w-2xl bg-white text-gray-900 p-6 rounded-2xl border border-gray-200 shadow-sm print:shadow-none print:border print:max-w-none print:p-4">
        <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
          <div className="flex items-center gap-3">
            {logo ? <img src={logo} alt="logo" className="h-14 w-14 rounded-lg object-contain border border-gray-100" /> : <div className="h-14 w-14 rounded-lg bg-green-700 text-white flex items-center justify-center font-bold">LPA</div>}
            <div>
              <h1 className="text-xl font-extrabold tracking-tight text-green-800">{brand}</h1>
              <p className="text-xs text-gray-500">Uniform Issuance Receipt / Delivery Note</p>
              <p className="text-[11px] text-gray-400">Issued to supplier/student as proof of approved uniform items</p>
            </div>
          </div>
          <div className="text-right text-xs">
            <p className="font-semibold text-gray-700">Receipt No.</p>
            <p className="font-mono text-sm text-gray-900">UNI-{String(item._id).slice(-8).toUpperCase()}</p>
            <p className="mt-2 text-gray-500">Date: <span className="text-gray-800">{formatDate(item.createdAt, true)}</span></p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4 text-sm">
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-[11px] uppercase tracking-wide text-gray-500">Student</p>
            <p className="font-semibold">{student.firstName} {student.lastName}</p>
            <p className="text-xs text-gray-600">ID: {student.studentId || '-'}</p>
            <p className="text-xs text-gray-600">Class: {student.class?.name || '-'}</p>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <p className="text-[11px] uppercase tracking-wide text-gray-500">Academic</p>
            <p className="font-semibold">{item.academicYear?.name || '-'}</p>
            <p className="text-xs text-gray-600">Term: {item.term || '-'}</p>
            <p className="text-xs text-gray-600">Issued by: {item.issuedBy?.fullName || item.issuedBy?.username || '-'}</p>
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-lg border border-gray-200">
          <table className="min-w-full text-sm">
            <thead className="bg-green-700 text-white">
              <tr>
                <th className="px-3 py-2 text-left text-xs font-semibold">#</th>
                <th className="px-3 py-2 text-left text-xs font-semibold">Uniform Item</th>
                <th className="px-3 py-2 text-left text-xs font-semibold">Size</th>
                <th className="px-3 py-2 text-right text-xs font-semibold">Qty</th>
                <th className="px-3 py-2 text-right text-xs font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {items.map((it, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2 text-gray-500">{idx + 1}</td>
                  <td className="px-3 py-2 font-medium text-gray-800">{it.name}</td>
                  <td className="px-3 py-2 text-gray-600">{it.size || '-'}</td>
                  <td className="px-3 py-2 text-right">{it.quantity}</td>
                  <td className="px-3 py-2 text-right font-medium">{money(it.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-gray-500">Total Uniform Paid</span><span className="font-medium">{money(paid)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Items Cost (This Receipt)</span><span className="font-semibold text-green-700">{money(total)}</span></div>
          <div className="flex justify-between border-t border-gray-200 pt-1"><span className="text-gray-500">Balance Remaining</span><span className="font-semibold">{money(balance)}</span></div>
        </div>

        {item.notes && <p className="mt-4 text-xs text-gray-600"><span className="font-semibold">Note:</span> {item.notes}</p>}

        <div className="mt-8 grid grid-cols-2 gap-8 text-sm">
          <div>
            <p className="text-xs text-gray-500 mb-8">Prepared by (Accountant)</p>
            <div className="border-t border-gray-400 pt-1">
              <p className="font-medium">{item.issuedBy?.fullName || item.issuedBy?.username || '________________'}</p>
              <p className="text-xs text-gray-500">Signature / Stamp</p>
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-8">Approved</p>
            <div className="border-t border-gray-400 pt-1">
              <p className="font-medium">Approved</p>
              <p className="text-xs text-gray-500">Signature / Stamp</p>
            </div>
          </div>
        </div>

        <p className="mt-6 text-[10px] text-center text-gray-400">This receipt confirms the uniform items listed above were approved for delivery to the student based on uniform payment recorded.</p>
      </div>
    </div>
  );
}
