import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post, apiDelete } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatDate, money, paymentMethodLabel, PAYMENT_METHOD_OPTIONS } from '../utils/format.js';
import { isIntInRange, isPositive } from '../utils/validate.js';
import { Badge, PageHeader, Spinner, StatCard, Toolbar } from '../components/ui.jsx';
import Table from '../components/Table.jsx';
import { Modal } from '../components/Modal.jsx';
import { Button, Field, Input, Select, Textarea } from '../components/Fields.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

function StudentPicker({ onChange }) {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!query.trim()) return setStudents([]);
    const timer = setTimeout(async () => {
      try {
        const data = await get('/students', { search: query, limit: 8, status: 'ACTIVE' });
        setStudents(data.items || []);
      } catch (error) {
        toast.error(error.message);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, toast]);

  const choose = (student) => {
    setSelected(student);
    setQuery('');
    setOpen(false);
    onChange(student._id);
  };

  if (selected) return (
    <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-green-50 px-3 py-2 text-sm dark:border-gray-700 dark:bg-green-950/30">
      <span className="font-medium">{selected.firstName} {selected.lastName} <span className="ml-1 text-xs text-gray-500">{selected.studentId} · {selected.class?.name}</span></span>
      <button type="button" className="text-xs font-medium text-red-600 hover:underline" onClick={() => { setSelected(null); onChange(''); }}>Change</button>
    </div>
  );

  return (
    <div className="relative">
      <Input value={query} placeholder="Search student by name or ID" onChange={(event) => { setQuery(event.target.value); setOpen(true); }} onFocus={() => setOpen(true)} />
      {open && students.length > 0 && <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
        {students.map((student) => <button key={student._id} type="button" onClick={() => choose(student)} className="block w-full px-3 py-2 text-left text-sm hover:bg-green-50 dark:hover:bg-green-950/40">
          <span className="font-medium">{student.firstName} {student.lastName}</span><span className="ml-2 text-xs text-gray-500">{student.studentId} · {student.class?.name}</span>
        </button>)}
      </div>}
    </div>
  );
}

export default function Transport() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [years, setYears] = useState([]);
  const [yearId, setYearId] = useState('');
  const [term, setTerm] = useState('');
  const [month, setMonth] = useState(thisMonth());
  const [items, setItems] = useState([]);
  const [totals, setTotals] = useState({ enrolled: 0, expected: 0, paid: 0, balance: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({ student: '', route: '', frequency: 'MONTHLY', amountPerPeriod: '', startPeriod: thisMonth() });
  const [payForm, setPayForm] = useState({ amount: '', paymentMethod: 'CASH', payerName: '', paymentDate: today(), receivedDate: today(), dueDate: '', note: '' });

  useEffect(() => {
    get('/academic-years').then((data) => {
      const options = data.items || [];
      setYears(options);
      const active = options.find((year) => year.isActive) || options[0];
      if (active) {
        setYearId(active._id);
        setTerm(active.terms?.find((item) => item.status === 'ACTIVE')?.name || active.terms?.[0]?.name || '');
      }
    }).catch((error) => toast.error(error.message));
  }, [toast]);

  const activeYear = years.find((year) => year._id === yearId);
  const load = useCallback(async () => {
    if (!yearId) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await get('/transport/enrollments', { academicYear: yearId, month, term });
      setItems(data.items || []);
      setTotals(data.totals || { enrolled: 0, expected: 0, paid: 0, balance: 0 });
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  }, [yearId, month, term, toast]);

  useEffect(() => { load(); }, [load]);

  const openAdd = () => {
    setForm({ student: '', route: '', frequency: 'MONTHLY', amountPerPeriod: '', startPeriod: thisMonth() });
    setModal({ type: 'enroll' });
  };

  const saveEnrollment = async (event) => {
    event.preventDefault();
    if (!form.student) return toast.error('Select a student');
    if (!form.route.trim()) return toast.error('Enter the route or destination');
    if (!isPositive(form.amountPerPeriod) || !isIntInRange(form.amountPerPeriod, 1)) return toast.error('Enter a whole-number price greater than zero');
    setSaving(true);
    try {
      await post('/transport/enrollments', { ...form, amountPerPeriod: Number(form.amountPerPeriod) });
      toast.success('Student added to transport');
      setModal(null);
      load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const openPay = (enrollment) => {
    setPayForm({ amount: String(enrollment.balance), paymentMethod: 'CASH', payerName: '', paymentDate: today(), receivedDate: today(), dueDate: '', note: '' });
    setModal({ type: 'pay', enrollment });
  };

  const savePayment = async (event) => {
    event.preventDefault();
    const enrollment = modal?.enrollment;
    if (!enrollment) return;
    if (!isPositive(payForm.amount) || !isIntInRange(payForm.amount, 1)) return toast.error('Enter a whole-number payment greater than zero');
    if (Number(payForm.amount) > enrollment.balance) return toast.error(`The remaining transport amount is ${money(enrollment.balance)}`);
    if (!payForm.payerName.trim()) return toast.error('Enter who paid');
    if (enrollment.balance > Number(payForm.amount) && !payForm.dueDate) return toast.error('Enter a date for the remaining amount');
    setSaving(true);
    try {
      const data = await post(`/transport/enrollments/${enrollment._id}/payments`, { ...payForm, period: enrollment.period, term, amount: Number(payForm.amount) });
      toast.success(`Transport payment recorded · ${data.item.receiptNumber}`);
      setModal(null);
      load();
      navigate(`/app/payments/${data.item._id}/receipt`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (item) => {
    if (!window.confirm(`Remove ${item.student?.firstName} ${item.student?.lastName} from transport? Past payments will stay recorded.`)) return;
    try {
      await apiDelete(`/transport/enrollments/${item._id}`);
      toast.success('Student removed from active transport');
      load();
    } catch (error) {
      toast.error(error.message);
    }
  };

  return <div>
    <PageHeader title="Transport" subtitle="Enroll only students who use transport. Monthly and term payments are recorded with standard receipts." actions={can('transport:manage') && <Button onClick={openAdd}><i className="bi bi-person-plus mr-1" /> Add Student to Transport</Button>} />
    <Toolbar>
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <Select value={yearId} onChange={(event) => { const next = years.find((year) => year._id === event.target.value); setYearId(event.target.value); setTerm(next?.terms?.find((item) => item.status === 'ACTIVE')?.name || next?.terms?.[0]?.name || ''); }}>
          {years.map((year) => <option key={year._id} value={year._id}>{year.name}</option>)}
        </Select>
        <Select value={term} onChange={(event) => setTerm(event.target.value)}>
          {(activeYear?.terms || []).map((item) => <option key={item._id || item.name} value={item.name}>{item.name}</option>)}
        </Select>
        <Input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="max-w-40" />
      </div>
    </Toolbar>

    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard label="Students Enrolled" value={totals.enrolled} icon="bi-people" />
      <StatCard label="Expected This Period" value={money(totals.expected)} tone="green" icon="bi-calendar-check" />
      <StatCard label="Paid This Period" value={money(totals.paid)} icon="bi-cash-stack" />
      <StatCard label="Outstanding" value={money(totals.balance)} tone={totals.balance > 0 ? 'red' : 'green'} icon="bi-exclamation-circle" />
    </div>

    {loading ? <Spinner /> : <Table columns={[
      { key: 'student', label: 'Student', render: (item) => <div><Link to={`/app/students/${item.student?._id}`} className="font-semibold text-gray-900 hover:text-green-700 dark:text-gray-100">{item.student?.firstName} {item.student?.lastName}</Link><p className="text-xs text-gray-500">{item.student?.studentId} · {item.student?.class?.name} · {item.academicYear?.name}</p></div> },
      { key: 'route', label: 'Route / Destination', render: (item) => <span className="font-medium">{item.route}</span> },
      { key: 'frequency', label: 'Payment Plan', render: (item) => <div><Badge className="bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">{item.frequency === 'MONTHLY' ? 'Monthly' : 'Per term'}</Badge><p className="mt-1 text-xs text-gray-500">{money(item.amountPerPeriod)} / {item.frequency === 'MONTHLY' ? 'month' : 'term'}</p></div> },
      { key: 'period', label: 'Period', render: (item) => item.frequency === 'MONTHLY' ? item.period : item.period || '—' },
      { key: 'paid', label: 'Paid', className: 'text-right', render: (item) => money(item.paid) },
      { key: 'balance', label: 'Due', className: 'text-right font-semibold', render: (item) => <span className={item.balance > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-green-700 dark:text-green-400'}>{item.due ? money(item.balance) : 'Not started'}</span> },
      { key: 'actions', label: '', className: 'text-right', render: (item) => <div className="flex justify-end gap-3 whitespace-nowrap text-sm">{item.status === 'ACTIVE' && item.due && item.balance > 0 && can('payments:create') && <button onClick={() => openPay(item)} className="font-medium text-green-700 hover:underline">Record payment</button>}{item.status === 'ACTIVE' && can('transport:manage') && <button onClick={() => deactivate(item)} className="font-medium text-red-600 hover:underline">Remove</button>}</div> },
    ]} rows={items} emptyTitle="No transport students" emptyMessage="Add a student who uses transport to begin tracking their route and payments." />}

    <Modal open={modal?.type === 'enroll'} onClose={() => setModal(null)} title="Add Student to Transport" size="md" footer={<><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button onClick={saveEnrollment} disabled={saving}>{saving ? 'Saving…' : 'Add Student'}</Button></>}>
      <form onSubmit={saveEnrollment} className="space-y-4">
        <Field label="Student" required><StudentPicker onChange={(student) => setForm((current) => ({ ...current, student }))} /></Field>
        <Field label="Route / Destination" required hint="Enter the area or pickup route; transport prices may differ by destination."><Input value={form.route} onChange={(event) => setForm({ ...form, route: event.target.value })} placeholder="e.g. Gisozi - Kimironko" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Payment frequency" required><Select value={form.frequency} onChange={(event) => setForm({ ...form, frequency: event.target.value, startPeriod: event.target.value === 'MONTHLY' ? thisMonth() : term })}><option value="MONTHLY">Monthly</option><option value="TERM">Per term</option></Select></Field>
          <Field label="Amount per period (RWF)" required><Input type="number" min="1" value={form.amountPerPeriod} onChange={(event) => setForm({ ...form, amountPerPeriod: event.target.value })} /></Field>
        </div>
        {form.frequency === 'MONTHLY' ? <Field label="Start month" required><Input type="month" value={form.startPeriod} onChange={(event) => setForm({ ...form, startPeriod: event.target.value })} /></Field> : <Field label="Start term" required><Select value={form.startPeriod} onChange={(event) => setForm({ ...form, startPeriod: event.target.value })}>{(activeYear?.terms || []).map((item) => <option key={item._id || item.name} value={item.name}>{item.name}</option>)}</Select></Field>}
      </form>
    </Modal>

    <Modal open={modal?.type === 'pay'} onClose={() => setModal(null)} title={`Transport Payment · ${modal?.enrollment?.student?.firstName || ''} ${modal?.enrollment?.student?.lastName || ''}`} size="md" footer={<><Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button onClick={savePayment} disabled={saving}>{saving ? 'Saving…' : 'Record Payment'}</Button></>}>
      <form onSubmit={savePayment} className="space-y-4">
        <div className="rounded-lg bg-blue-50 p-3 text-sm dark:bg-blue-950/30"><p className="font-semibold">{modal?.enrollment?.route}</p><p className="mt-1 text-xs text-gray-600 dark:text-gray-300">{modal?.enrollment?.frequency === 'MONTHLY' ? 'Month' : 'Term'}: {modal?.enrollment?.period} · Remaining: {money(modal?.enrollment?.balance || 0)}</p></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount (RWF)" required><Input type="number" min="1" max={modal?.enrollment?.balance} value={payForm.amount} onChange={(event) => setPayForm({ ...payForm, amount: event.target.value })} /></Field>
          <Field label="Payment Method" required><Select value={payForm.paymentMethod} onChange={(event) => setPayForm({ ...payForm, paymentMethod: event.target.value })}>{PAYMENT_METHOD_OPTIONS.map((method) => <option key={method} value={method}>{paymentMethodLabel(method)}</option>)}</Select></Field>
          <Field label="Paid by" required><Input value={payForm.payerName} onChange={(event) => setPayForm({ ...payForm, payerName: event.target.value })} /></Field>
          <Field label="Payment Date"><Input type="date" value={payForm.paymentDate} onChange={(event) => setPayForm({ ...payForm, paymentDate: event.target.value })} /></Field>
          <Field label="Received/Acknowledged Date" required><Input type="date" value={payForm.receivedDate} onChange={(event) => setPayForm({ ...payForm, receivedDate: event.target.value })} /></Field>
          {Number(payForm.amount) < Number(modal?.enrollment?.balance || 0) && <Field label="Come back to pay by" required><Input type="date" value={payForm.dueDate} onChange={(event) => setPayForm({ ...payForm, dueDate: event.target.value })} /></Field>}
        </div>
        <Field label="Note"><Textarea rows={2} value={payForm.note} onChange={(event) => setPayForm({ ...payForm, note: event.target.value })} /></Field>
      </form>
    </Modal>
  </div>;
}
