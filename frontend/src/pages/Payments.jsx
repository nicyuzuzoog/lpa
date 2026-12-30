import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { get, post, put } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { money, formatDate, statusColor, feeTypeLabel, paymentMethodLabel, PAYMENT_METHOD_OPTIONS, normalizePaymentMethod } from '../utils/format.js';
import { isPositive, isIntInRange, isFutureDate } from '../utils/validate.js';
import { exportPdf, exportExcel, moneyFormat } from '../utils/export.js';
import { PageHeader, Spinner, Badge, Toolbar } from '../components/ui.jsx';
import Table from '../components/Table.jsx';
import { Modal, ConfirmDialog } from '../components/Modal.jsx';
import { Button, Field, Input, Select, Textarea } from '../components/Fields.jsx';

const EMPTY_FORM = { student: '', feeType: 'SCHOOL_FEES', amount: '', paymentMethod: 'CASH', payerName: '', paymentDate: '', receivedDate: '', dueDate: '', note: '', term: '' };

const FEE_TYPES = ['SCHOOL_FEES', 'MATERIALS', 'UNIFORM', 'MEALS', 'TRIP', 'OTHER'];

// Mirrors the server-side split: money entered for a core fee only covers that
// fee's outstanding balance; any overflow is recorded against school fees, the
// same way the balance waterfall treats extra money.
function allocatePreview(lines, summary) {
  const balanceByType = {};
  (summary?.rows || []).forEach((r) => { balanceByType[r.feeType] = r.balance; });

  const requested = new Map();
  const order = [];
  for (const l of lines) {
    const amt = Number(l.amount) || 0;
    if (!l.feeType || amt <= 0) continue;
    if (!requested.has(l.feeType)) { requested.set(l.feeType, 0); order.push(l.feeType); }
    requested.set(l.feeType, requested.get(l.feeType) + amt);
  }

  const out = [];
  let schoolFeesExtra = 0;
  for (const feeType of order) {
    const amount = requested.get(feeType);
    if (feeType === 'UNIFORM' || feeType === 'MEALS' || feeType === 'TRIP') { out.push({ feeType, amount }); continue; }
    const balance = balanceByType[feeType] ?? 0;
    const applied = Math.max(0, Math.min(amount, balance));
    if (applied > 0) out.push({ feeType, amount: applied });
    if (amount - applied > 0) schoolFeesExtra += amount - applied;
  }
  if (schoolFeesExtra > 0) {
    const existing = out.find((o) => o.feeType === 'SCHOOL_FEES');
    if (existing) existing.amount += schoolFeesExtra;
    else out.push({ feeType: 'SCHOOL_FEES', amount: schoolFeesExtra });
  }
  return out;
}

const EXPORT_COLUMNS = [
  { key: 'receiptNumber', label: 'Receipt' },
  { key: 'student', label: 'Student', format: (v, r) => (r.student ? `${r.student.firstName} ${r.student.lastName}` : '') },
  { key: 'studentId', label: 'Student ID', format: (v, r) => r.student?.studentId || '' },
  { key: 'class', label: 'Class', format: (v, r) => r.student?.class?.name || '' },
  { key: 'feeType', label: 'Fee Type', format: (v) => feeTypeLabel(v) },
  { key: 'amount', label: 'Amount (RWF)', format: moneyFormat },
  { key: 'paymentMethod', label: 'Method', format: (v) => paymentMethodLabel(v) },
  { key: 'payerName', label: 'Paid by', format: (v) => v || '' },
  { key: 'paymentDate', label: 'Date', format: (v) => formatDate(v) },
  { key: 'dueDate', label: 'Due Date', format: (v) => (v ? formatDate(v) : '') },
  { key: 'status', label: 'Status' },
  { key: 'recordedBy', label: 'Recorded By', format: (v, r) => r.recordedBy?.fullName || '' },
];

function StudentPicker({ value, onChange }) {
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState([]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    let active = true;
    if (!value) {
      setSelected(null);
      return () => { active = false; };
    }
    if (selected?._id === value) return () => { active = false; };
    (async () => {
      try {
        const d = await get(`/students/${value}`);
        if (!active) return;
        setSelected(d.item || d.student || null);
      } catch {
        if (active) setSelected(null);
      }
    })();
    return () => { active = false; };
  }, [value, selected?._id]);

  useEffect(() => {
    if (!query.trim()) {
      setOptions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const d = await get('/students', { search: query, limit: 8 });
        setOptions(d.items || []);
      } catch {
        setOptions([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const pick = (s) => {
    setSelected(s);
    onChange(s._id);
    setOpen(false);
    setQuery('');
    setOptions([]);
  };

  return (
    <div className="relative">
      {!selected ? (
        <>
          <Input
            placeholder="Search student name or ID…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
          />
          {open && options.length > 0 && (
            <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-lg">
              {options.map((s) => (
                <button
                  key={s._id}
                  type="button"
                  onClick={() => pick(s)}
                  className="block w-full px-3 py-2 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-green-50 dark:hover:bg-green-950/50"
                >
                  <span className="font-medium">{s.firstName} {s.lastName}</span>
                  <span className="ml-2 text-xs text-gray-400 dark:text-gray-500">{s.studentId}</span>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center justify-between rounded-lg border border-gray-200 dark:border-gray-700 bg-green-50 dark:bg-green-950/40 px-3 py-2">
          <div className="text-sm">
            <span className="font-medium text-gray-900 dark:text-gray-100">{selected.firstName} {selected.lastName}</span>
            <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">{selected.studentId} · {selected.class?.name} · {selected.academicYear?.name} · {selected.term}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              onChange('');
              setQuery('');
            }}
            className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
          >
            Change
          </button>
        </div>
      )}
    </div>
  );
}

export default function Payments() {
  const { can } = useAuth();
  const toast = useToast();
  const [params] = useSearchParams();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [totalAmount, setTotalAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [years, setYears] = useState([]);
  const [classes, setClasses] = useState([]);
  const [filters, setFilters] = useState({
    search: '', feeType: '', paymentMethod: '', status: '', academicYear: '', term: '',
    class: '', dateFrom: '', dateTo: '', student: params.get('student') || '',
  });
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [lines, setLines] = useState([{ feeType: 'SCHOOL_FEES', amount: '' }]);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [uniformBal, setUniformBal] = useState(null);
  const [studentYear, setStudentYear] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [saving, setSaving] = useState(false);
  const studentLoadId = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await get('/payments', { ...filters, page, limit: 20 });
      setRows(d.items);
      setTotal(d.total);
      setPages(d.pages);
      setTotalAmount(d.totalAmount);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [filters, page, toast]);

  useEffect(() => {
    Promise.all([get('/academic-years'), get('/classes')])
      .then(([y, c]) => {
        setYears(y.items || []);
        setClasses(c.items || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (params.get('student')) setFilters((f) => ({ ...f, student: params.get('student') }));
  }, [params]);

  const setFilter = (k, v) => {
    setPage(1);
    setFilters((f) => ({ ...f, [k]: v }));
  };

  const activeYear = years.find((y) => y._id === filters.academicYear) || years.find((y) => y.isActive) || years[0];
  const paymentYear = studentYear || activeYear;

  const feeTypesForPayment = [...new Set([
    ...(summary?.rows || [])
      .filter((row) => row.balance > 0 || (row.activationAfterFirstPayment && row.paid <= 0 && row.chargeAmount > 0))
      .map((row) => row.feeType),
    ...(uniformBal?.remaining > 0 ? ['UNIFORM'] : []),
  ])];

  const exportSubtitle = [
    filters.academicYear ? `Year: ${years.find((y) => y._id === filters.academicYear)?.name || ''}` : 'All years',
    filters.term ? `Term: ${filters.term}` : 'All terms',
    filters.class ? `Class: ${classes.find((c) => c._id === filters.class)?.name || ''}` : 'All classes',
    filters.feeType ? `Fee: ${feeTypeLabel(filters.feeType)}` : null,
    filters.paymentMethod ? `Method: ${paymentMethodLabel(filters.paymentMethod)}` : null,
    filters.status ? `Status: ${filters.status}` : null,
    filters.dateFrom || filters.dateTo ? `Date: ${filters.dateFrom || '…'} to ${filters.dateTo || '…'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Downloads always cover every payment matching the current filters, not just the visible page.
  const fetchForExport = async () => {
    const limit = 200;
    const first = await get('/payments', { ...filters, page: 1, limit });
    let all = first.items || [];
    const totalPages = first.pages || 1;
    for (let p = 2; p <= totalPages; p += 1) {
      const d = await get('/payments', { ...filters, page: p, limit });
      all = all.concat(d.items || []);
    }
    return all;
  };

  const doPdf = async () => {
    try {
      const data = await fetchForExport();
      if (!data.length) return toast.info('No payments to download');
      await exportPdf({ title: 'Payments', subtitle: exportSubtitle, columns: EXPORT_COLUMNS, rows: data, fileName: 'payments' });
    } catch (e) {
      toast.error(e.message);
    }
  };

  const doExcel = async () => {
    try {
      const data = await fetchForExport();
      if (!data.length) return toast.info('No payments to download');
      await exportExcel({ title: 'Payments', columns: EXPORT_COLUMNS, rows: data, fileName: 'payments', sheetName: 'Payments' });
    } catch (e) {
      toast.error(e.message);
    }
  };

  const loadStudentDetails = async (id, term) => {
    const requestId = ++studentLoadId.current;
    setSummary(null);
    setUniformBal(null);
    if (!id) {
      setStudentYear(null);
      setSummaryLoading(false);
      return;
    }
    setSummaryLoading(true);
    try {
      const base = await get(`/students/${id}`);
      if (requestId !== studentLoadId.current) return;
      const year = base.item?.academicYear;
      const terms = year?.terms || [];
      const resolvedTerm = terms.some((item) => item.name === term)
        ? term
        : terms.find((item) => item.status === 'ACTIVE')?.name || terms[0]?.name || base.currentTerm || '';
      setStudentYear(year || null);
      if (resolvedTerm && resolvedTerm !== term) {
        setForm((current) => ({ ...current, term: resolvedTerm }));
        return;
      }
      const [d, u] = await Promise.all([
        term ? get(`/students/${id}`, { term }) : Promise.resolve(base),
        get(`/uniforms/student-balance/${id}`, term ? { term } : {}).catch(() => null),
      ]);
      if (requestId !== studentLoadId.current) return;
      setSummary(d.feeSummary);
      setUniformBal(u);
    } catch (e) {
      if (requestId !== studentLoadId.current) return;
      toast.error(e.message);
      setSummary(null);
      setUniformBal(null);
    } finally {
      if (requestId === studentLoadId.current) setSummaryLoading(false);
    }
  };

  useEffect(() => {
    if (modal === 'create' && form.student && form.term) loadStudentDetails(form.student, form.term);
  }, [modal, form.student, form.term]);

  useEffect(() => {
    if (modal !== 'create' || form.term || !activeYear) return;
    const currentTerm = activeYear.terms?.find((t) => t.status === 'ACTIVE')?.name || activeYear.terms?.[0]?.name || '';
    if (currentTerm) setForm((current) => ({ ...current, term: currentTerm }));
  }, [modal, form.term, activeYear]);

  useEffect(() => {
    if (!summary || summaryLoading) return;
    setLines((current) => current.map((line) => (
      feeTypesForPayment.includes(line.feeType)
        ? line
        : { ...line, feeType: feeTypesForPayment[0] || '' }
    )));
  }, [summary, summaryLoading, feeTypesForPayment.join('|')]);

  const openCreate = () => {
    const studentId = params.get('student') || '';
    const defaultTerm = activeYear?.terms?.find((t) => t.status === 'ACTIVE')?.name || activeYear?.terms?.[0]?.name || '';
    setForm({ ...EMPTY_FORM, student: studentId, paymentDate: new Date().toISOString().slice(0, 10), receivedDate: new Date().toISOString().slice(0, 10), term: defaultTerm });
    setLines([{ feeType: 'SCHOOL_FEES', amount: '' }]);
    setSummary(null);
    setUniformBal(null);
    setModal('create');
  };

  const onStudentChange = (id) => setForm((f) => ({ ...f, student: id }));

  const addLine = () => setLines((ls) => [...ls, { feeType: feeTypesForPayment[0] || '', amount: '' }]);
  const removeLine = (idx) => setLines((ls) => ls.filter((_, i) => i !== idx));
  const setLine = (idx, patch) => setLines((ls) => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const addUniformLine = () => {
    const remaining = uniformBal?.remaining || 0;
    setLines((ls) => (ls.some((l) => l.feeType === 'UNIFORM')
      ? ls
      : [...ls, { feeType: 'UNIFORM', amount: remaining > 0 ? String(remaining) : '' }]));
  };
  const removeUniformLines = () => setLines((ls) => ls.filter((l) => l.feeType !== 'UNIFORM'));

  const save = async (e) => {
    e.preventDefault();
    if (!form.student) return toast.error('Select a student');
    if (summaryLoading) return toast.error('Wait for the selected student’s current-term fees to load');
    if (!summary) return toast.error('Could not load this student’s fees for the selected term');
    const paymentMethod = normalizePaymentMethod(form.paymentMethod);
    const allowedMethods = PAYMENT_METHOD_OPTIONS;
    if (!allowedMethods.includes(paymentMethod)) return toast.error('Select a valid payment method');
    if (!form.payerName.trim()) return toast.error('Enter the name of the person who paid');

    const items = lines.map((l) => ({ feeType: l.feeType, amount: Number(l.amount) }));
    if (!items.length) return toast.error('Add at least one fee to pay');
    for (const it of items) {
      if (!it.feeType) return toast.error('Select a fee type for every line');
      if (!feeTypesForPayment.includes(it.feeType)) return toast.error(`${feeTypeLabel(it.feeType)} is not configured for this student in ${form.term}`);
      if (!isPositive(it.amount)) return toast.error('Enter a valid payment amount greater than 0 on every line');
      if (!isIntInRange(it.amount, 1)) return toast.error('Payment amounts must be whole numbers');
    }
    if (isFutureDate(form.paymentDate)) return toast.error('Payment date cannot be in the future');

    const mealsLine = items.find((i) => i.feeType === 'MEALS');
    if (mealsLine) {
      const mealsBalance = summary?.rows?.find((r) => r.feeType === 'MEALS')?.balance || 0;
      if (mealsLine.amount > mealsBalance)
        return toast.error(
          mealsBalance > 0
            ? `Meal fee overpayment: the outstanding meal balance is ${money(mealsBalance)}. Put the remainder on another fee.`
            : 'This student has no outstanding meal balance to pay'
        );
    }
    const tripLine = items.find((i) => i.feeType === 'TRIP');
    if (tripLine) {
      const tripRow = summary?.rows?.find((r) => r.feeType === 'TRIP');
      const tripBalance = tripRow?.activationAfterFirstPayment && tripRow.paid <= 0 ? tripRow.chargeAmount : tripRow?.balance || 0;
      if (tripLine.amount > tripBalance) return toast.error(`Trip payment cannot exceed the outstanding trip balance of ${money(tripBalance)}.`);
    }

    if (needsDueDate && !form.dueDate)
      return toast.error('Enter the date the student will come back to pay the remaining balance');
    if (form.dueDate && form.paymentDate && form.dueDate < form.paymentDate)
      return toast.error('The come-back-to-pay date cannot be before the payment date');

    setSaving(true);
    try {
      if (!form.term) return toast.error('Select a term');
      const d = await post('/payments', {
        student: form.student,
        term: form.term,
        paymentMethod,
        payerName: form.payerName,
        paymentDate: form.paymentDate,
        receivedDate: form.receivedDate,
        dueDate: form.dueDate,
        note: form.note,
        items,
      });
      const recorded = d.items || [];
      toast.success(
        recorded.length > 1
          ? `${recorded.length} payments recorded · ${recorded.map((r) => r.receiptNumber).join(', ')}`
          : `Payment recorded · ${d.item?.receiptNumber || ''}`
      );
      setModal(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const doEdit = async (e) => {
    e.preventDefault();
    const paymentMethod = normalizePaymentMethod(form.paymentMethod);
    const allowedMethods = PAYMENT_METHOD_OPTIONS;
    const keepLegacyMobileMoney = modal?.paymentMethod === 'MOBILE_MONEY' && paymentMethod === 'MOBILE_MONEY';
    if (!allowedMethods.includes(paymentMethod) && !keepLegacyMobileMoney) return toast.error('Select a valid payment method');
    if (!form.reason || !form.reason.trim()) return toast.error('A reason is required to correct a payment');
    if (!isPositive(form.amount)) return toast.error('Enter a valid payment amount greater than 0');
    if (!isIntInRange(form.amount, 1)) return toast.error('Payment amount must be a whole number');
    if (isFutureDate(form.paymentDate)) return toast.error('Payment date cannot be in the future');
    if (!form.payerName.trim()) return toast.error('Enter the name of the person who paid');
    if (form.dueDate && form.paymentDate && form.dueDate < form.paymentDate)
      return toast.error('The come-back-to-pay date cannot be before the payment date');
    setSaving(true);
    try {
      const d = await put(`/payments/${modal._id}`, { reason: form.reason, amount: Number(form.amount), paymentMethod, payerName: form.payerName, paymentDate: form.paymentDate, receivedDate: form.receivedDate, dueDate: form.dueDate, note: form.note });
      toast.success(`Payment corrected · ${d.item.receiptNumber}`);
      setModal(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (p) => {
    setForm({
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      payerName: p.payerName || '',
      paymentDate: p.paymentDate ? p.paymentDate.slice(0, 10) : '',
      receivedDate: p.receivedDate ? p.receivedDate.slice(0, 10) : '',
      dueDate: p.dueDate ? p.dueDate.slice(0, 10) : '',
      note: p.note || '',
      reason: '',
    });
    setModal(p);
  };

  const doReverseOrVoid = async (reason) => {
    setSaving(true);
    try {
      const endpoint = confirm.type === 'VOID' ? 'void' : 'reverse';
      await post(`/payments/${confirm.id}/${endpoint}`, { reason });
      toast.success(`Payment ${confirm.type.toLowerCase()}ed`);
      setConfirm(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const preview = allocatePreview(lines, summary);
  const totalEntered = lines.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const nonUniformEntered = lines
    .filter((l) => l.feeType !== 'UNIFORM')
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const uniformEntered = lines
    .filter((l) => l.feeType === 'UNIFORM')
    .reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const tripSummary = summary?.rows?.find((row) => row.feeType === 'TRIP');
  const tripActivationAmount = tripSummary?.activationAfterFirstPayment && tripSummary.paid <= 0 && lines.some((line) => line.feeType === 'TRIP' && Number(line.amount) > 0)
    ? tripSummary.chargeAmount
    : 0;
  const overallRemaining = summary ? Math.max(0, summary.totalBalance + tripActivationAmount - nonUniformEntered) : 0;
  const uniformRow = summary?.rows?.find((r) => r.feeType === 'UNIFORM');
  const uniformRemaining = uniformRow ? Math.max(0, uniformRow.balance - uniformEntered) : 0;
  const needsDueDate = overallRemaining > 0 || uniformRemaining > 0;

  return (
    <div>
      <PageHeader
        title="Payments"
        subtitle={`${total} payments · ${money(totalAmount)} recorded`}
        actions={can('payments:create') && <Button onClick={openCreate}>+ Record Payment</Button>}
      />

      <Toolbar>
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <Input placeholder="Search receipt…" value={filters.search} onChange={(e) => setFilter('search', e.target.value)} className="max-w-[140px]" />
          <Select value={filters.feeType} onChange={(e) => setFilter('feeType', e.target.value)}>
            <option value="">All fee types</option>
            {['SCHOOL_FEES', 'MATERIALS', 'UNIFORM', 'MEALS', 'TRIP', 'OTHER'].map((t) => <option key={t} value={t}>{feeTypeLabel(t)}</option>)}
          </Select>
          <Select value={filters.paymentMethod} onChange={(e) => setFilter('paymentMethod', e.target.value)}>
            <option value="">All methods</option>
            {PAYMENT_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{paymentMethodLabel(m)}</option>)}
          </Select>
          <Select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="REVERSED">Reversed</option>
            <option value="VOID">Void</option>
          </Select>
          <Select value={filters.academicYear} onChange={(e) => setFilter('academicYear', e.target.value)}>
            <option value="">All years</option>
            {years.map((y) => <option key={y._id} value={y._id}>{y.name}</option>)}
          </Select>
          <Select value={filters.term} onChange={(e) => setFilter('term', e.target.value)}>
            <option value="">All terms</option>
            {(activeYear?.terms || []).map((t) => <option key={t._id || t.name} value={t.name}>{t.name}</option>)}
          </Select>
          <Select value={filters.class} onChange={(e) => setFilter('class', e.target.value)}>
            <option value="">All classes</option>
            {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
          </Select>
          <Input type="date" placeholder="From date" value={filters.dateFrom} onChange={(e) => setFilter('dateFrom', e.target.value)} className="max-w-[150px]" />
          <Input type="date" placeholder="To date" value={filters.dateTo} onChange={(e) => setFilter('dateTo', e.target.value)} className="max-w-[150px]" />
          {(filters.feeType || filters.paymentMethod || filters.status || filters.academicYear || filters.term || filters.class || filters.dateFrom || filters.dateTo || filters.search || filters.student) && (
            <button
              onClick={() => {
                setPage(1);
                setFilters({ ...EMPTY_FORM, search: '', feeType: '', paymentMethod: '', status: '', academicYear: '', term: '', class: '', dateFrom: '', dateTo: '', student: params.get('student') || '' });
              }}
              className="text-sm font-medium text-red-600 dark:text-red-400 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="secondary" onClick={doPdf}><i className="bi bi-file-earmark-pdf" /> PDF</Button>
          <Button variant="secondary" onClick={doExcel}><i className="bi bi-file-earmark-excel" /> Excel</Button>
        </div>
      </Toolbar>

      {loading ? (
        <Spinner />
      ) : (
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
            {
              key: 'student',
              label: 'Student',
              render: (r) =>
                r.student ? (
                  <Link to={`/app/students/${r.student._id}`} className="font-medium text-gray-900 dark:text-gray-100 hover:text-green-700">
                    {r.student.firstName} {r.student.lastName}
                    <span className="ml-1 text-xs text-gray-400 dark:text-gray-500">({r.student.studentId})</span>
                  </Link>
                ) : (
                  '—'
                ),
            },
            { key: 'class', label: 'Class', render: (r) => r.student?.class?.name || '—' },
            { key: 'feeType', label: 'Fee Type', render: (r) => feeTypeLabel(r.feeType) },
            { key: 'amount', label: 'Amount', className: 'text-right font-semibold', render: (r) => money(r.amount) },
            { key: 'paymentMethod', label: 'Method', render: (r) => paymentMethodLabel(r.paymentMethod) },
            {
              key: 'payerName',
              label: 'Paid by',
              render: (r) =>
                r.payerName ? (
                  <span className="font-medium text-gray-700 dark:text-gray-200">{r.payerName}</span>
                ) : (
                  <span className="text-gray-300 dark:text-gray-600">—</span>
                ),
            },
            {
              key: 'paymentDate',
              label: 'Date',
              render: (r) => (
                <span>
                  {formatDate(r.paymentDate)}
                  {r.dueDate ? <span className="block text-xs text-amber-600">due {formatDate(r.dueDate)}</span> : null}
                </span>
              ),
            },
            { key: 'status', label: 'Status', render: (r) => <Badge className={statusColor(r.status)}>{r.status}</Badge> },
            {
              key: 'recordedBy',
              label: 'By',
              render: (r) => <span className="text-gray-500 dark:text-gray-400">{r.recordedBy?.fullName || '—'}</span>,
            },
            {
              key: 'actions',
              label: '',
              className: 'text-right',
              render: (r) => (
                <span className="flex justify-end gap-3 text-sm whitespace-nowrap">
                  <Link to={`/app/payments/${r._id}/receipt`} className="font-medium text-green-700 dark:text-green-400 hover:underline">Receipt</Link>
                  {can('payments:update') && r.status === 'ACTIVE' && (
                    <button onClick={() => openEdit(r)} className="font-medium text-green-700 dark:text-green-400 hover:underline">Edit</button>
                  )}
                  {can('payments:reverse') && r.status === 'ACTIVE' && (
                    <>
                      <button onClick={() => setConfirm({ id: r._id, type: 'REVERSAL', label: r.receiptNumber, amount: r.amount })} className="font-medium text-amber-600 hover:underline">Reverse</button>
                      <button onClick={() => setConfirm({ id: r._id, type: 'VOID', label: r.receiptNumber, amount: r.amount })} className="font-medium text-red-600 dark:text-red-400 hover:underline">Void</button>
                    </>
                  )}
                </span>
              ),
            },
          ]}
          rows={rows}
          emptyTitle="No payments found"
          page={page}
          pages={pages}
          total={total}
          onPage={setPage}
        />
      )}

      {/* Record payment */}
      <Modal
        open={modal === 'create'}
        onClose={() => setModal(null)}
        title="Record Payment"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving || summaryLoading}>{saving ? 'Recording…' : 'Record Payment'}</Button>
          </>
        }
      >
        <form onSubmit={save} className="space-y-4">
          <Field label="Student" required>
            <StudentPicker value={form.student} onChange={onStudentChange} />
          </Field>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Fees being paid</p>
              <button type="button" onClick={addLine} disabled={summaryLoading || !feeTypesForPayment.length} className="text-sm font-medium text-green-700 dark:text-green-400 hover:underline disabled:opacity-50">
                <i className="bi bi-plus-circle" /> Add another fee
              </button>
            </div>
            {lines.map((line, idx) => {
              const row = summary?.rows?.find((r) => r.feeType === line.feeType);
              const amt = Number(line.amount) || 0;
              const availableBalance = row?.activationAfterFirstPayment && row.paid <= 0 ? row.chargeAmount : row?.balance || 0;
              const lineRemaining = row ? Math.max(0, availableBalance - amt) : 0;
              return (
                <div key={idx} className="rounded-lg border border-gray-100 dark:border-gray-800 p-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr,1fr,auto] sm:items-end">
                    <Field label="Fee Type" required>
                      <Select value={line.feeType} onChange={(e) => setLine(idx, { feeType: e.target.value })} disabled={summaryLoading || !feeTypesForPayment.length}>
                        {!feeTypesForPayment.length && <option value="">{summaryLoading ? 'Loading term fees…' : 'Select a student first'}</option>}
                        {FEE_TYPES.filter((t) => feeTypesForPayment.includes(t)).map((t) => <option key={t} value={t}>{feeTypeLabel(t)}</option>)}
                      </Select>
                    </Field>
                    <Field label="Amount (RWF)" required>
                      <Input type="number" min="1" value={line.amount} onChange={(e) => setLine(idx, { amount: e.target.value })} placeholder="e.g. 40000" />
                    </Field>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        className="mb-1 rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  {row && (
                    <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                      Outstanding: <span className="font-medium text-gray-700 dark:text-gray-200">{money(row.activationAfterFirstPayment && row.paid <= 0 ? row.chargeAmount : row.balance)}</span>
                      {amt > 0 && <> · Remaining after: <span className="font-medium text-gray-700 dark:text-gray-200">{money(lineRemaining)}</span></>}
                      {row.optional && <span className="ml-2 rounded bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5">optional</span>}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {form.student && summary && !summaryLoading && !feeTypesForPayment.length && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
              No payable fee structures are configured for this student in {form.term}.
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Payment Method" required>
              <Select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                {PAYMENT_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{paymentMethodLabel(m)}</option>)}
              </Select>
            </Field>
            <Field label="Term" required>
              <Select value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} disabled={!paymentYear?.terms?.length}>
                <option value="">Select term...</option>
                {(paymentYear?.terms || []).map((t) => <option key={t._id || t.name} value={t.name}>{t.name}</option>)}
              </Select>
            </Field>
            <Field label="Payment Date (funds reached account)">
              <Input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} />
            </Field>
            <Field label="Received/Acknowledged Date" required>
              <Input type="date" value={form.receivedDate} onChange={(e) => setForm({ ...form, receivedDate: e.target.value })} />
            </Field>
            <Field label="Paid by (depositor name)" required hint="The name of the person who actually paid (parent, guardian or student).">
              <Input value={form.payerName} onChange={(e) => setForm({ ...form, payerName: e.target.value })} placeholder="e.g. Jean Bosco" />
            </Field>
            {needsDueDate && (
              <Field label="Come back to pay by" required hint={`Remaining balance: ${money(overallRemaining + uniformRemaining)}`}>
                <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
              </Field>
            )}
          </div>

          {summary && preview.length > 0 && (
            <div className="rounded-lg bg-green-50 dark:bg-green-950/40 p-3 text-sm">
              <p className="mb-1 font-medium text-green-800">This payment will be recorded as:</p>
              <ul className="space-y-0.5">
                {preview.map((p) => (
                  <li key={p.feeType} className="flex justify-between text-gray-800 dark:text-gray-100">
                    <span>{feeTypeLabel(p.feeType)}</span>
                    <span className="font-semibold">{money(p.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1 flex justify-between border-t border-green-200 dark:border-green-900 pt-1 text-xs font-semibold text-green-800 dark:text-green-300">
                <span>Total</span><span>{money(totalEntered)}</span>
              </p>
              <p className="mt-1 text-xs text-green-700 dark:text-green-400">
                Student balance after this payment: {money(overallRemaining)}
              </p>
            </div>
          )}

          {/* Uniform: paid so far vs remaining (optional — student may buy any part) */}
          {uniformBal && (
            <div className="rounded-lg bg-blue-50 p-3 text-sm">
              <p className="mb-1 font-medium text-blue-800">
                Uniform — optional
                <span className="ml-2 text-xs font-normal text-blue-600">a student may buy none, one part, or the full package</span>
              </p>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div><p className="text-xs text-blue-600">Package</p><p className="break-words font-semibold text-gray-900 dark:text-gray-100">{money(uniformBal.packageTotal)}</p></div>
                <div><p className="text-xs text-blue-600">Already Paid</p><p className="break-words font-semibold text-gray-900 dark:text-gray-100">{money(uniformBal.paid)}</p></div>
                <div>
                  <p className="text-xs text-blue-600">Remaining</p>
                  <p className={`break-words font-semibold ${uniformBal.remaining > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'}`}>{money(uniformBal.remaining)}</p>
                </div>
              </div>
              {uniformBal.items?.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {uniformBal.items.map((it) => (
                    <span
                      key={it.uniformItem}
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        it.status === 'PAID' ? 'bg-green-100 dark:bg-green-950/60 text-green-700 dark:text-green-400' : it.status === 'PARTIAL' ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                      }`}
                      title={it.status === 'PAID' ? 'Fully covered' : `${money(it.itemRemaining)} still needed`}
                    >
                      {it.name} · {money(it.covered)}/{money(it.price)}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-2">
                {lines.some((l) => l.feeType === 'UNIFORM') ? (
                  <button type="button" onClick={removeUniformLines} className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline">
                    Remove the uniform line
                  </button>
                ) : (
                  uniformBal.remaining > 0 && (
                    <button
                      type="button"
                      onClick={addUniformLine}
                      className="rounded-lg border border-blue-300 bg-white dark:bg-gray-900 px-3 py-2 text-sm font-medium text-blue-700 dark:border-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/40"
                    >
                      <i className="bi bi-tag" /> Add a uniform line ({money(uniformBal.remaining)} remaining)
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          <Field label="Note">
            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </form>
      </Modal>

      {/* Edit / correction */}
      <Modal
        open={modal && modal._id}
        onClose={() => setModal(null)}
        title={`Correct Payment ${modal?.receiptNumber || ''}`}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
            <Button onClick={doEdit} disabled={saving || !form.reason?.trim()}>{saving ? 'Saving…' : 'Save Correction'}</Button>
          </>
        }
      >
        <form onSubmit={doEdit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount (RWF)" required>
              <Input type="number" min="1" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Payment Method">
              <Select value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}>
                {modal?.paymentMethod === 'MOBILE_MONEY' && <option value="MOBILE_MONEY">Mobile Money (existing payment)</option>}
                {PAYMENT_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{paymentMethodLabel(m)}</option>)}
              </Select>
            </Field>
            <Field label="Paid by (depositor name)" required hint="The name of the person who actually paid (parent, guardian or student).">
              <Input value={form.payerName} onChange={(e) => setForm({ ...form, payerName: e.target.value })} placeholder="e.g. Jean Bosco" />
            </Field>
          </div>
          <Field label="Payment Date (funds reached account)">
            <Input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} />
          </Field>
          <Field label="Received/Acknowledged Date">
            <Input type="date" value={form.receivedDate} onChange={(e) => setForm({ ...form, receivedDate: e.target.value })} />
          </Field>
          <Field label="Come back to pay by" hint="Required if the student still has a balance after this payment.">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </Field>
          <Field label="Note">
            <Textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
          <Field label="Reason for correction" required hint="Required. The original value stays in the audit trail.">
            <Textarea rows={2} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="e.g. Incorrect amount entered" />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={doReverseOrVoid}
        loading={saving}
        title={confirm?.type === 'VOID' ? 'Void this payment?' : 'Reverse this payment?'}
        message={`${confirm?.label || ''} (${money(confirm?.amount || 0)}) — the original record remains in the audit trail and is never permanently deleted.`}
        reasonLabel="Reason (required)"
        reasonRequired
        confirmLabel={confirm?.type === 'VOID' ? 'Void Payment' : 'Reverse Payment'}
        confirmClass={confirm?.type === 'VOID' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-600 hover:bg-amber-700'}
      />
    </div>
  );
}
