import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { money, formatDate, feeTypeLabel, paymentMethodLabel, roleLabel } from '../utils/format.js';
import { getSchoolSettings, schoolBranding } from '../utils/export.js';
import { PageHeader, StatCard, Spinner, Badge, EmptyState } from '../components/ui.jsx';
import Table from '../components/Table.jsx';
import { Button, Select } from '../components/Fields.jsx';

function BrandHeader({ brand, user, role, years, year, term, setYear, setTerm, terms }) {
  return (
    <div className="lux-topline relative mb-5 overflow-hidden rounded-3xl border border-gold-400/25 shadow-lux-lg">
      <img src="/img/hall.jpg" alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
      <div className="lux-photo-overlay absolute inset-0" />
      <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
      <div className="flex items-center gap-4">
        {brand?.logo ? (
          <img
            src={brand.logo}
            alt={`${brand.name} logo`}
            className="h-14 w-14 shrink-0 rounded-2xl border border-gold-400/40 object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <img src="/img/light-peace-academy-logo.jpg" alt="" aria-hidden="true" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-0.5 drop-shadow-lg" />
        )}
        <div>
          <p className="lux-eyebrow !text-gold-300">Welcome back</p>
          <p className="font-display text-xl font-semibold text-white">{brand?.name || 'School Management System'}</p>
          <p className="mt-0.5 text-xs text-emerald-50/80">
            {user?.fullName} · {roleLabel(role)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
            setTerm('');
          }}
        >
          <option value="">Active year</option>
          {years.map((y) => (
            <option key={y._id} value={y._id}>{y.name}</option>
          ))}
        </Select>
        <Select value={term} onChange={(e) => setTerm(e.target.value)}>
          <option value="">All terms</option>
          {terms.map((t) => (
            <option key={t._id || t.name} value={t.name}>{t.name}</option>
          ))}
        </Select>
      </div>
      </div>
    </div>
  );
}

function StaffDashboard({ data }) {
  const { finances, collectionRate } = data;
  const studentCount = data.role === 'SUPER_ADMIN' && Number.isFinite(data.totalStudentsAll)
    ? data.totalStudentsAll
    : finances?.totalStudents;
  return (
    <>
      {finances && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total Expected" value={money(finances.expected)} icon="bi-bullseye" tone="green" sub={`${data.feeStructureTotal ? `Fee structure: ${money(data.feeStructureTotal)}` : ''}`} />
            <StatCard label="Total Collected" value={money(finances.collected)} icon="bi-cash-coin" tone="green" sub={`${data.termPayments || 0} payments this term`} />
            <StatCard label="Outstanding Balance" value={money(finances.outstanding)} icon="bi-hourglass-split" tone={finances.outstanding > 0 ? 'amber' : 'green'} sub={`${collectionRate}% collected`} />
            <StatCard label="Today's Collection" value={money(data.todayCollection)} icon="bi-calendar-check" sub={`${data.todayPayments} payments today`} />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total Students" value={studentCount} icon="bi-people" />
            <StatCard label="Fully Paid" value={finances.paid} icon="bi-check-circle-fill" tone="green" />
            <StatCard label="Partially Paid" value={finances.partial} icon="bi-halfmarks" tone="amber" />
            <StatCard label="Unpaid" value={finances.unpaid} icon="bi-x-circle-fill" tone="red" />
          </div>
        </>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Uniforms Issued" value={data.uniformIssued} icon="bi-tag" />
        <StatCard label="Unread Notifications" value={data.unreadNotifications} icon="bi-bell-fill" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-2 text-sm font-semibold text-gray-700 dark:text-gray-200">Recent Payments</h2>
          <Table
            columns={[
              { key: 'receiptNumber', label: 'Receipt', render: (r) => <span className="font-medium text-green-700 dark:text-green-400">{r.receiptNumber}</span> },
              {
                key: 'student',
                label: 'Student',
                render: (r) => (r.student ? `${r.student.firstName} ${r.student.lastName}` : '—'),
              },
              { key: 'feeType', label: 'Fee', render: (r) => feeTypeLabel(r.feeType) },
              { key: 'amount', label: 'Amount', className: 'text-right font-medium', render: (r) => money(r.amount) },
              { key: 'paymentMethod', label: 'Method', render: (r) => paymentMethodLabel(r.paymentMethod) },
              { key: 'paymentDate', label: 'Date', render: (r) => formatDate(r.paymentDate) },
            ]}
            rows={data.recentPayments || []}
            emptyTitle="No payments yet"
            emptyMessage="Recorded payments will appear here."
          />
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-200">Recent Activity</h2>
              <Link to="/app/audit" className="text-xs font-medium text-green-700 dark:text-green-400 hover:underline">Audit log</Link>
            </div>
            {(data.recentAudit || []).length === 0 ? (
              <p className="lux-card rounded-2xl p-4 text-sm text-gray-500 dark:text-gray-400">No activity recorded yet.</p>
            ) : (
              <ul className="lux-card divide-y divide-gold-100/60 dark:divide-ink-800 overflow-hidden rounded-2xl">
                {data.recentAudit.map((a) => (
                  <li key={a._id} className="px-4 py-2.5 text-sm">
                    <p className="text-gray-700 dark:text-gray-200">
                      <span className="font-medium">{a.user?.fullName || 'System'}</span> {a.action.toLowerCase()}{' '}
                      <span className="text-gray-500 dark:text-gray-400">({a.module})</span>
                    </p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">{a.recordLabel} · {formatDate(a.createdAt, true)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {data.role === 'SUPER_ADMIN' && (data.recentNotifications || []).length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-200">Latest Notifications</h2>
                <Link to="/app/notifications" className="text-xs font-medium text-green-700 dark:text-green-400 hover:underline">View all</Link>
              </div>
              <ul className="lux-card divide-y divide-gold-100/60 dark:divide-ink-800 overflow-hidden rounded-2xl">
                {data.recentNotifications.slice(0, 5).map((n) => (
                  <li key={n._id} className="px-4 py-2.5 text-sm">
                    <p className="font-medium text-gray-700 dark:text-gray-200">{n.title}</p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">{formatDate(n.createdAt, true)}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [years, setYears] = useState([]);
  const [brand, setBrand] = useState(null);
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    get('/academic-years').then((d) => setYears(d.items || [])).catch(() => {});
    getSchoolSettings().then((s) => setBrand(schoolBranding(s))).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (year) params.academicYear = year;
      if (term) params.term = term;
      const d = await get('/dashboard', params);
      setData(d);
    } catch (e) {
      setError(e.message || 'Could not load dashboard data.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [year, term]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <Spinner />;
  if (!data) {
    return (
      <EmptyState
        title="Dashboard unavailable"
        message={error || 'Could not load dashboard data.'}
        action={<Button onClick={load}><i className="bi bi-arrow-clockwise" /> Try again</Button>}
      />
    );
  }

  const { role } = data;
  const activeYear = years.find((y) => y._id === year) || years.find((y) => y.isActive) || years[0];
  const terms = activeYear?.terms || [];

  return (
    <div>
      <BrandHeader
        brand={brand}
        user={user}
        role={role}
        years={years}
        year={year}
        term={term}
        setYear={setYear}
        setTerm={setTerm}
        terms={terms}
      />

      <PageHeader
        title={`Dashboard — ${roleLabel(role)}`}
        subtitle={`${data.academicYear?.name || 'No academic year'} · ${data.term || '—'}`}
      />

      <StaffDashboard data={data} />
    </div>
  );
}
