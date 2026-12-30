import { useEffect, useState, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { get, put } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { money, formatDate, statusColor, feeTypeLabel, paymentMethodLabel } from '../utils/format.js';
import { PageHeader, Spinner, Badge, StatCard } from '../components/ui.jsx';
import Table from '../components/Table.jsx';
import { Modal } from '../components/Modal.jsx';
import { Button, Field, Input } from '../components/Fields.jsx';

export default function StudentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountValue, setDiscountValue] = useState('');
  const [savingDiscount, setSavingDiscount] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    return get(`/students/${id}`)
      .then(setData)
      .catch((e) => {
        toast.error(e.message);
        navigate('/app/students');
      })
      .finally(() => setLoading(false));
  }, [id, navigate, toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !data) return <Spinner />;

  const s = data.item;
  const summary = data.feeSummary;
  const payments = data.payments || [];

  const materialsRow = (summary?.rows || []).find((r) => r.feeType === 'MATERIALS');
  const canDiscount = can('students:update');

  // Materials-only discount: opens the amount already in force (if any) so the
  // Super Admin / Accountant can adjust or clear it. The backend merges the
  // override, so no other fee is touched.
  const openDiscount = () => {
    setDiscountValue(materialsRow?.discounted ? String(materialsRow.required) : '');
    setDiscountOpen(true);
  };

  const saveDiscount = async () => {
    const raw = String(discountValue).trim();
    if (raw !== '' && (!Number.isFinite(Number(raw)) || Number(raw) < 0)) {
      return toast.error('Enter a valid discount amount (zero or more)');
    }
    setSavingDiscount(true);
    try {
      await put(`/students/${id}`, { feeOverrides: { MATERIALS: raw === '' ? null : Number(raw) } });
      toast.success(raw === '' ? 'Materials discount removed' : 'Materials discount saved');
      setDiscountOpen(false);
      await load();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingDiscount(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={`${s.firstName} ${s.lastName}`}
        subtitle={`${s.studentId} · ${s.class?.name} · ${s.academicYear?.name} · ${s.term}`}
        actions={
          <>
            <Link to="/app/students" className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">
              ← Back
            </Link>
            {can('uniforms:read') && (
              <Link to={`/app/uniforms/verify/${s._id}`} className="rounded-lg border border-green-200 bg-green-50 dark:bg-green-950/40 px-4 py-2 text-sm font-medium text-green-700 dark:text-green-400 hover:bg-green-100">
                Uniform Verification
              </Link>
            )}
            {can('payments:create') && (
              <Link to={`/app/payments?student=${s._id}`} className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700">
                Record Payment
              </Link>
            )}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-gold-100/70 dark:border-ink-800 bg-white dark:bg-ink-900 p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-200">Student Information</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">Status</dt><dd><Badge className={statusColor(s.status)}>{s.status}</Badge></dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">Gender</dt><dd className="font-medium">{s.gender}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">Date of Birth</dt><dd className="font-medium">{formatDate(s.dateOfBirth)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">Mother Phone</dt><dd className="font-medium">{s.motherPhone || <span className="text-gray-400 dark:text-gray-500">Not provided</span>}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">Father Phone</dt><dd className="font-medium">{s.fatherPhone || <span className="text-gray-400 dark:text-gray-500">Not provided</span>}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-gray-500 dark:text-gray-400">Enrolled</dt><dd className="font-medium">{formatDate(s.createdAt)}</dd></div>
          </dl>
          {s.notes && <p className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800/40 p-3 text-xs text-gray-600 dark:text-gray-300">{s.notes}</p>}
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <StatCard label="Required" value={money(summary.totalRequired)} tone="green" />
            <StatCard label="Paid" value={money(summary.totalPaid)} tone="green" />
            <StatCard label="Balance" value={money(summary.totalBalance)} tone={summary.totalBalance > 0 ? 'red' : 'green'} sub={summary.overallStatus} />
          </div>

          <div>
            <h2 className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-200">Fee Breakdown</h2>
            <Table
              columns={[
                { key: 'feeType', label: 'Fee Type', render: (r) => (
                  <div>
                    <div className="font-medium">
                      {feeTypeLabel(r.feeType)}
                      {r.optional && <span className="ml-2 rounded bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 text-xs font-normal text-gray-500 dark:text-gray-400">optional</span>}
                    </div>
                    {r.feeType === 'TRANSPORT' && <div className="mt-1 text-xs font-normal text-gray-500 dark:text-gray-400">{r.route} - {r.frequency === 'MONTHLY' ? 'Monthly' : 'Per term'} - {r.period}{!r.due ? ' (not started)' : ''}</div>}
                  </div>
                ) },
                { key: 'required', label: 'Required', className: 'text-right', render: (r) => (
                  <div>
                    <div className={r.discounted ? 'font-medium text-amber-700 dark:text-amber-400' : ''}>{money(r.required)}</div>
                    {r.newcomerExtra > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">Includes newcomer extra: {money(r.newcomerExtra)}</div>}
                    {r.discounted && (
                      <div className="text-xs text-gray-400 dark:text-gray-500">
                        <span className="line-through">{money(r.standardAmount)}</span>
                        {' '}
                        <span className="rounded bg-amber-100 dark:bg-amber-950/60 px-1 py-0.5 font-medium text-amber-700 dark:text-amber-400">discount</span>
                      </div>
                    )}
                  </div>
                ) },
                { key: 'paid', label: 'Paid', className: 'text-right', render: (r) => money(r.paid) },
                { key: 'balance', label: 'Balance', className: 'text-right font-medium', render: (r) => money(r.balance) },
                { key: 'status', label: 'Status', render: (r) => <Badge className={statusColor(r.status)}>{r.status.replace('_', ' ')}</Badge> },
                {
                  key: 'discount',
                  label: '',
                  className: 'text-right',
                  render: (r) =>
                    r.feeType === 'MATERIALS' && canDiscount ? (
                      <button
                        type="button"
                        onClick={openDiscount}
                        className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400"
                      >
                        <i className="bi bi-percent" /> {r.discounted ? 'Edit discount' : 'Add discount'}
                      </button>
                    ) : null,
                },
              ]}
              rows={summary.rows}
              dense
              emptyTitle="No fee structure"
              emptyMessage="Ask the Super Admin to configure fees for this class and current term."
            />
          </div>
        </div>
      </div>

      <div className="mt-6">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-200">Payment History ({payments.length})</h2>
        </div>
        <Table
          columns={[
            {
              key: 'receiptNumber',
              label: 'Receipt',
              render: (r) => (
                <Link to={`/app/payments/${r._id}/receipt`} className="font-medium text-green-700 dark:text-green-400 hover:underline">
                  {r.receiptNumber}
                </Link>
              ),
            },
            { key: 'feeType', label: 'Fee Type', render: (r) => feeTypeLabel(r.feeType) },
            { key: 'amount', label: 'Amount', className: 'text-right font-medium', render: (r) => money(r.amount) },
            { key: 'paymentMethod', label: 'Method', render: (r) => paymentMethodLabel(r.paymentMethod) },
            { key: 'payerName', label: 'Paid by', render: (r) => <span className="text-gray-500 dark:text-gray-400">{r.payerName || '—'}</span> },
            { key: 'balanceAfter', label: 'Balance After', className: 'text-right', render: (r) => money(r.balanceAfter) },
            { key: 'paymentDate', label: 'Date', render: (r) => formatDate(r.paymentDate, true) },
            { key: 'status', label: 'Status', render: (r) => <Badge className={statusColor(r.status)}>{r.status}</Badge> },
            {
              key: 'recordedBy',
              label: 'Recorded By',
              render: (r) => <span className="text-gray-500 dark:text-gray-400">{r.recordedBy?.fullName || '—'}</span>,
            },
          ]}
          rows={payments}
          emptyTitle="No payments yet"
          emptyMessage="Payments recorded for this student will appear here."
        />
      </div>

      <Modal
        open={discountOpen}
        onClose={() => setDiscountOpen(false)}
        title={`Materials discount — ${s.firstName} ${s.lastName}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscountOpen(false)}>Cancel</Button>
            <Button onClick={saveDiscount} disabled={savingDiscount}>
              {savingDiscount ? 'Saving…' : 'Save Discount'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Set the amount this child pays for <strong>materials</strong> only. Leave it blank to
            remove the discount and go back to the standard class amount.
          </p>
          <Field label="Materials amount (RWF)" hint="Blank = standard amount">
            <Input
              type="number"
              min="0"
              inputMode="numeric"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              placeholder="e.g. 20000"
            />
          </Field>
          {materialsRow?.discounted && (
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Standard for this class/term: {money(materialsRow.standardAmount)} — currently charging{' '}
              <span className="font-medium text-amber-700 dark:text-amber-400">{money(materialsRow.required)}</span>.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}
