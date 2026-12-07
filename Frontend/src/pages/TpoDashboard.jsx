import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Bar, Doughnut, Line, Radar } from 'react-chartjs-2';
import { Chart as ChartJS, ArcElement, CategoryScale, LinearScale, BarElement, RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend } from 'chart.js';
import { departments } from '../config/interviewOptions';
import { fetchTpoActivity, fetchTpoAttention, fetchTpoBreakdown, fetchTpoDepartments, fetchTpoInsights, fetchTpoLeaderboard, fetchTpoOverview, fetchTpoReadiness, fetchTpoSkills, fetchTpoStudents, fetchTpoTopics, fetchTpoTrend, exportTpoStudents, deleteTpoStudent } from '../features/tpo/tpoSlice';
import { toList } from '../utils/toList';
import { readinessThresholds } from '../config/readiness';
import { applyChartTheme, chartTheme, chartRadarOptions } from '../utils/chartTheme';

ChartJS.register(ArcElement, CategoryScale, LinearScale, BarElement, RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend);
applyChartTheme(ChartJS);

const tabs = ['Overview', 'Departments', 'Skill Gap', 'Students'];
const readinessOrder = ['Placement Ready', 'Almost Ready', 'Needs Improvement', 'Not Evaluated'];
const readinessStyle = {
  'Placement Ready': 'border-emerald-300/20 bg-emerald-300/10 text-emerald-100',
  'Almost Ready': 'border-amber-300/20 bg-amber-300/10 text-amber-100',
  'Needs Improvement': 'border-rose-300/20 bg-rose-300/10 text-rose-100',
  'Not Evaluated': 'border-slate-300/15 bg-slate-300/[0.06] text-slate-200/70',
};
const departmentAvatar = { CSE: 'from-cyan-400/30 to-blue-500/25 text-cyan-100', IT: 'from-indigo-400/30 to-violet-500/25 text-indigo-100', 'AI/ML': 'from-fuchsia-400/30 to-violet-500/25 text-fuchsia-100', ECE: 'from-amber-400/30 to-orange-500/25 text-amber-100', Mechanical: 'from-slate-300/25 to-slate-500/25 text-slate-100', Civil: 'from-lime-400/25 to-emerald-500/25 text-lime-100', Electrical: 'from-yellow-300/25 to-amber-500/25 text-yellow-100', BBA: 'from-rose-400/25 to-pink-500/25 text-rose-100', MBA: 'from-teal-400/25 to-cyan-500/25 text-teal-100', Others: 'from-violet-400/25 to-indigo-500/25 text-violet-100' };
const scoreTone = (score) => score == null ? 'text-white/40 bg-white/[0.05]' : score >= readinessThresholds.placementReady ? 'text-emerald-100 bg-emerald-300/10' : score >= readinessThresholds.almostReady ? 'text-amber-100 bg-amber-300/10' : 'text-rose-100 bg-rose-300/10';

const ReadinessChip = ({ value }) => <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold whitespace-nowrap ${readinessStyle[value] || readinessStyle['Not Evaluated']}`}>{value || 'Not Evaluated'}</span>;
const Card = ({ children, className = '' }) => <section className={`rounded-3xl border border-white/[0.08] bg-white/[0.035] ${className}`}>{children}</section>;
const SectionHeading = ({ eyebrow, title, children }) => <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-teal-200/65">{eyebrow}</p><h2 className="mt-1 text-xl font-bold tracking-tight">{title}</h2></div>{children}</div>;
const Skeleton = ({ className = '' }) => <div className={`animate-pulse rounded-2xl bg-white/[0.06] ${className}`} />;
const ErrorState = ({ message, onRetry }) => <div className="rounded-2xl border border-rose-300/15 bg-rose-300/[0.05] p-5 text-sm text-rose-100/80"><p>{message || 'Could not load this dashboard data.'}</p><button onClick={onRetry} className="mt-3 rounded-full border border-rose-100/20 px-4 py-2 text-xs font-semibold hover:bg-rose-100/10">Retry</button></div>;
const AnimatedValue = ({ value }) => {
  const numericTarget = Number(String(value ?? 0).replace('%', '')) || 0;
  const suffix = String(value ?? '').endsWith('%') ? '%' : '';
  const [count, setCount] = useState(0);
  useEffect(() => {
    const started = performance.now();
    let frame;
    const tick = (now) => {
      const progress = Math.min((now - started) / 700, 1);
      setCount(Math.round(numericTarget * (1 - ((1 - progress) ** 3))));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [numericTarget]);
  return <>{count}{suffix}</>;
};
const KpiIcon = ({ type }) => {
  const paths = {
    students: <><circle cx="9" cy="8" r="3"/><path d="M3.5 20v-1.5A4.5 4.5 0 0 1 8 14h2a4.5 4.5 0 0 1 4.5 4.5V20M16 5.5a3 3 0 0 1 0 5.8M17 14h.5a4 4 0 0 1 4 4v2"/></>,
    profile: <><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h5M8 16h8"/></>,
    active: <><path d="M3 12h4l3-8 4 16 3-8h4"/></>,
    interviews: <><path d="M4 5h16v12H9l-5 4V5Z"/><path d="M8 9h8M8 13h5"/></>,
    score: <><path d="M4 19V9m6 10V5m6 14v-7m6 7H2"/><path d="m4 6 5-3 5 4 6-4"/></>,
    completion: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
  };
  return <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[type] || paths.students}</svg>;
};

const TpoDashboard = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const data = useSelector((state) => state.tpo);
  const [tab, setTab] = useState('Overview');
  const [skillDepartment, setSkillDepartment] = useState('');
  const [breakdownBy, setBreakdownBy] = useState('role');
  const [studentDepartment, setStudentDepartment] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [readiness, setReadiness] = useState('');
  const [year, setYear] = useState('');
  const [sort, setSort] = useState('registered');
  const [page, setPage] = useState(1);

  const loadTab = useCallback((selected = tab, refreshInsights = false) => {
    if (selected === 'Overview') {
      dispatch(fetchTpoOverview());
      dispatch(fetchTpoReadiness());
      dispatch(fetchTpoAttention());
      dispatch(fetchTpoLeaderboard());
      dispatch(fetchTpoTrend());
      dispatch(fetchTpoTopics());
      dispatch(fetchTpoActivity());
    }
    if (selected === 'Departments') dispatch(fetchTpoDepartments());
    if (selected === 'Skill Gap') {
      dispatch(fetchTpoSkills(skillDepartment));
      dispatch(fetchTpoInsights({ department: skillDepartment, refresh: refreshInsights }));
      dispatch(fetchTpoBreakdown(breakdownBy));
    }
    if (selected === 'Students') dispatch(fetchTpoStudents({ search: debouncedSearch, department: studentDepartment, readiness, year, sort, page, limit: 10 }));
  }, [dispatch, tab, skillDepartment, breakdownBy, studentDepartment, debouncedSearch, readiness, year, sort, page]);

  useEffect(() => { loadTab(tab); }, [loadTab, tab]);
  useEffect(() => { const timer = setTimeout(() => { setPage(1); setDebouncedSearch(search.trim()); }, 300); return () => clearTimeout(timer); }, [search]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) loadTab(tab); }, 60000);
    return () => clearInterval(timer);
  }, [loadTab, tab]);

  const hasStudents = (data.overview?.totalStudents || 0) > 0;
  const noInterviewSessions = (data.overview?.interviewsTotal || 0) === 0;
  const readinessData = useMemo(() => ({
    labels: readinessOrder,
    datasets: [{
      data: readinessOrder.map((label) => data.readiness?.[label] || 0),
      backgroundColor: [chartTheme.colors.placementReady, chartTheme.colors.almostReady, chartTheme.colors.needsImprovement, chartTheme.colors.notEvaluated],
      borderColor: '#ffffff',
      borderWidth: 3,
      hoverOffset: 6,
    }],
  }), [data.readiness]);
  const readinessOptions = { cutout: '76%', plugins: { legend: { display: false } } };

  const removeStudent = async (event, student) => {
    event.stopPropagation();
    const warning = 'This permanently removes the student and all interview data. They will need to sign up again.';
    if (!window.confirm(warning)) return;
    try {
      await dispatch(deleteTpoStudent(student._id)).unwrap();
      loadTab('Students');
      dispatch(fetchTpoOverview());
      dispatch(fetchTpoReadiness());
    } catch { /* The slice keeps the request error visible on refresh. */ }
  };

  const retryCurrent = () => loadTab(tab);

  return (
    <div className="tpo-dashboard-enter min-h-screen bg-[#050509] px-4 pb-16 pt-28 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-[10px] font-bold uppercase tracking-[0.24em] text-teal-200">Placement operations</p><h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">TPO Dashboard</h1><p className="mt-2 text-sm text-white/45">Live student readiness and interview progress.</p></div>
          <button onClick={() => loadTab(tab)} className="rounded-full border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-white/70 transition hover:border-teal-200/30 hover:text-white">↻ Refresh data</button>
        </header>

        <div role="tablist" className="mb-7 flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.07] bg-white/[0.025] p-1.5">
          {tabs.map((item) => <button key={item} role="tab" aria-selected={tab === item} onClick={() => setTab(item)} className={`shrink-0 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${tab === item ? 'bg-gradient-to-r from-teal-300/15 to-indigo-300/15 text-teal-100 shadow-inner' : 'text-white/45 hover:text-white/80'}`}>{item}</button>)}
        </div>

        <div key={tab} className="tpo-tab-enter">
          {tab === 'Overview' && <OverviewTab data={data} hasStudents={hasStudents} noInterviews={noInterviewSessions} chartData={readinessData} chartOptions={readinessOptions} retry={retryCurrent} openStudent={(id) => navigate(`/tpo/students/${id}`)} />}
          {tab === 'Departments' && <DepartmentsTab data={data} retry={retryCurrent} />}
          {tab === 'Skill Gap' && <SkillsTab data={data} department={skillDepartment} setDepartment={setSkillDepartment} breakdownBy={breakdownBy} setBreakdownBy={setBreakdownBy} onRegenerate={() => loadTab('Skill Gap', true)} retry={retryCurrent} />}
          {tab === 'Students' && <StudentsTab data={data} search={search} setSearch={setSearch} department={studentDepartment} setDepartment={(value) => { setStudentDepartment(value); setPage(1); }} readiness={readiness} setReadiness={(value) => { setReadiness(value); setPage(1); }} year={year} setYear={(value) => { setYear(value); setPage(1); }} sort={sort} setSort={(value) => { setSort(value); setPage(1); }} page={page} setPage={setPage} openStudent={(id) => navigate(`/tpo/students/${id}`)} removeStudent={removeStudent} retry={retryCurrent} onExport={() => dispatch(exportTpoStudents({ search: debouncedSearch, department: studentDepartment, readiness, year }))} />}
        </div>
      </div>
    </div>
  );
};

const OverviewTab = ({ data, hasStudents, noInterviews, chartData, chartOptions, retry, openStudent }) => {
  const kpis = [
    ['Total students', data.overview?.totalStudents, 'All registered student accounts', 'students', 'teal'],
    ['Profile incomplete', data.overview?.profileIncomplete, 'Students still completing setup', 'profile', 'violet'],
    ['Active · 30 days', data.overview?.activeStudents, 'Students with a recent interview', 'active', 'blue'],
    ['Interviews completed', data.overview?.interviewsCompleted, `${data.overview?.interviewsPending || 0} pending or in progress`, 'interviews', 'teal'],
    ['Average latest score', data.overview?.averageScore == null ? null : `${data.overview.averageScore}%`, 'Latest completed interview per student', 'score', 'amber'],
    ['Completion rate', data.overview?.completionRate == null ? null : `${data.overview.completionRate}%`, 'Completed sessions across all attempts', 'completion', 'blue'],
  ];
  if (data.loading.overview && !data.overview) return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{kpis.map((item) => <Skeleton key={item[0]} className="h-32" />)}<Skeleton className="h-80 sm:col-span-2 xl:col-span-3" /></div>;
  if (data.errors.overview || data.errors.readiness) return <ErrorState message={data.errors.overview || data.errors.readiness} onRetry={retry} />;
  if (!hasStudents) return <div className="grid gap-5 lg:grid-cols-2"><Card className="p-12 text-center lg:col-span-2"><EmptyState icon="students" title="No students registered yet" body="Registered students will appear here automatically." /></Card><Card className="p-6"><SectionHeading eyebrow="College trend" title="Weekly average score" /><EmptyState icon="score" title="No interviews yet" body="The trend will appear after completed interviews." /></Card><Card className="p-6"><SectionHeading eyebrow="Recent activity" title="Latest completions" /><EmptyState icon="interviews" title="No interviews yet" body="Completed interviews will appear here." /></Card></div>;
  return <div className="space-y-6">
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{kpis.map(([label, value, hint, icon, tone]) => { const delta = (data.overview?.completedSessionsLast7Days || 0) - (data.overview?.completedSessionsPrevious7Days || 0); const showTrend = label === 'Interviews completed' && (data.overview?.completedSessionsPrevious7Days || 0) > 0; return <Card key={label} className="group relative overflow-hidden p-5 shadow-[0_10px_35px_rgba(45,212,191,.035)] transition duration-300 hover:-translate-y-0.5 hover:border-white/15 hover:bg-white/[0.05]"><div className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full blur-3xl ${tone === 'teal' ? 'bg-teal-300/10' : tone === 'violet' ? 'bg-violet-300/10' : tone === 'amber' ? 'bg-amber-300/10' : 'bg-indigo-300/10'}`} /><span className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-teal-300/70 via-indigo-300/60 to-violet-300/50" /><div className="relative flex items-start justify-between"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/42">{label}</p><p className="mt-3 text-3xl font-black tracking-tight">{value == null ? <span className="text-white/25">—</span> : <AnimatedValue value={value} />}</p></div><span className={`flex h-11 w-11 items-center justify-center rounded-2xl border ${tone === 'teal' ? 'border-teal-200/15 bg-teal-200/[0.08] text-teal-100' : tone === 'violet' ? 'border-violet-200/15 bg-violet-200/[0.08] text-violet-100' : tone === 'amber' ? 'border-amber-200/15 bg-amber-200/[0.08] text-amber-100' : 'border-indigo-200/15 bg-indigo-200/[0.08] text-indigo-100'}`}><KpiIcon type={icon} /></span></div><p className="relative mt-2 text-xs text-white/40">{hint}</p>{showTrend && <p className={`relative mt-2 text-[10px] font-semibold ${delta >= 0 ? 'text-emerald-200/80' : 'text-rose-200/80'}`}>{delta > 0 ? `+${delta}` : delta} vs last week</p>}</Card>; })}</div>
    {noInterviews && <Card className="p-5 text-sm text-white/55">No interviews yet. Student accounts will remain visible with “Not Evaluated” readiness until their first interview is completed.</Card>}
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Readiness distribution" title="Student readiness" /><div className="relative mx-auto h-64 max-w-xs"><Doughnut data={chartData} options={chartOptions} /><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center"><span className="text-4xl font-black">{data.overview?.placementReadinessPercent || 0}%</span><span className="mt-1 text-[9px] uppercase tracking-[.18em] text-white/40">Placement ready</span></div></div><div className="mt-3 grid grid-cols-2 gap-3">{readinessOrder.map((label, index) => <div key={label} className="flex items-center justify-between rounded-xl bg-white/[0.025] px-3 py-2.5"><span className="flex items-center gap-2 text-[10px] text-white/55"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: [chartTheme.colors.placementReady, chartTheme.colors.almostReady, chartTheme.colors.needsImprovement, chartTheme.colors.notEvaluated][index] }} />{label}</span><strong className="text-xs">{data.readiness?.[label] || 0}</strong></div>)}</div></Card>
      <Card className="relative flex flex-col justify-between overflow-hidden p-6 sm:p-8"><div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-indigo-300/[0.08] blur-3xl" /><div className="relative"><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-indigo-200/60">Institution snapshot</p><h3 className="mt-3 text-2xl font-bold">Placement readiness score</h3><p className="mt-3 max-w-xl text-sm leading-6 text-white/50">Average latest completed score across evaluated students. Students without a completed interview remain in the readiness distribution as Not Evaluated.</p></div><div className="relative mt-7 flex flex-wrap items-center gap-6"><div className="relative h-[92px] w-44" role="img" aria-label={`College readiness score ${data.overview?.collegeReadinessScore || 0} out of 100`}><svg viewBox="0 0 200 110" className="h-full w-full overflow-visible"><path d="M 16 100 A 84 84 0 0 1 184 100" fill="none" stroke="#cbd5e1" strokeWidth="15" strokeLinecap="round"/><path d="M 16 100 A 84 84 0 0 1 184 100" fill="none" stroke="#0d9488" strokeWidth="15" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - (data.overview?.collegeReadinessScore || 0)} /></svg><div className="absolute inset-x-0 bottom-0 text-center"><strong className="text-4xl font-black tracking-tight">{data.overview?.collegeReadinessScore || 0}</strong><span className="ml-1 text-[9px] uppercase tracking-[.16em] text-white/35">/ 100</span></div></div><div><p className="text-sm font-semibold text-white/80">College readiness</p><p className="mt-2 max-w-xs text-xs leading-5 text-white/40">Average latest score across students with a completed interview.</p></div></div></Card>
    </div>
    <OverviewInsights data={data} retry={retry} openStudent={openStudent} />
  </div>;
};

const OverviewInsights = ({ data, retry, openStudent }) => {
  const trend = data.trend?.weeks || [];
  const trendData = { labels: trend.map((item) => new Date(`${item.weekStart}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), datasets: [{ label: 'Average score', data: trend.map((item) => item.averageScore), borderColor: chartTheme.colors.teal, backgroundColor: (context) => { const chart = context.chart; const { ctx, chartArea } = chart; if (!chartArea) return 'rgba(13,148,136,.12)'; const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom); gradient.addColorStop(0, 'rgba(13,148,136,.24)'); gradient.addColorStop(1, 'rgba(79,70,229,.015)'); return gradient; }, fill: true, tension: 0.38, pointRadius: 3, pointBackgroundColor: chartTheme.colors.teal, spanGaps: false }] };
  const trendOptions = { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => context.raw == null ? 'No completed sessions' : `${context.raw}% average` } } }, scales: { x: { grid: { display: false }, ticks: { color: chartTheme.text, maxTicksLimit: 6 } }, y: { min: 0, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } } } };
  const topicRows = (data.topics?.topics || []).slice(0, 7);
  const topicChart = { labels: topicRows.map((item) => item.topic), datasets: [{ data: topicRows.map((item) => item.count), backgroundColor: topicRows.map((_, index) => index === 0 ? chartTheme.colors.needsImprovement : chartTheme.colors.indigo), borderRadius: 7, barThickness: 16 }] };
  const topicOptions = { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => `${context.raw} weak reports` } } }, scales: { x: { beginAtZero: true, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text, precision: 0 } }, y: { grid: { display: false }, ticks: { color: chartTheme.textStrong } } } };
  const loading = (key, value) => data.loading[key] && !value;
  return <div className="grid gap-5 xl:grid-cols-2">
    <Card className="p-5 sm:p-7 xl:col-span-2"><SectionHeading eyebrow="College score trend" title="Weekly average · last 12 weeks" />{loading('trend', data.trend) ? <Skeleton className="h-64" /> : !data.trend?.hasData ? <EmptyState icon="score" title="No interviews yet" body="Weekly scores appear after students complete interviews." /> : <div className="h-64"><Line data={trendData} options={trendOptions} /></div>}</Card>
    <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Student follow-up" title="Needs attention" />{loading('attention', data.attention) ? <Skeleton className="h-48" /> : data.errors.attention ? <ErrorState message={data.errors.attention} onRetry={retry} /> : data.attention?.length ? <div className="space-y-2">{data.attention.slice(0, 8).map((student) => <button key={student._id} onClick={() => openStudent(student._id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3 text-left transition hover:border-amber-200/20 hover:bg-amber-200/[0.035]"><span><span className="block text-xs font-semibold">{student.name}</span><span className="mt-1 block text-[10px] text-white/40">{student.department || 'Department not set'}{student.latestScore != null ? ` · ${student.latestScore}% latest` : ''}</span></span><span className="flex flex-wrap justify-end gap-1">{student.reasons.map((reason) => <span key={reason} className="rounded-full border border-amber-200/15 bg-amber-200/[0.07] px-2 py-1 text-[9px] text-amber-100/80">{reason}</span>)}</span></button>)}</div> : <EmptyState icon="active" title="No students need attention" body="Students with incomplete profiles, inactivity, or a score drop will appear here." />}</Card>
    <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Latest evaluated scores" title="Top performers · Needs support" />{loading('leaderboard', data.leaderboard) ? <Skeleton className="h-48" /> : data.errors.leaderboard ? <ErrorState message={data.errors.leaderboard} onRetry={retry} /> : !(data.leaderboard?.top || []).length ? <EmptyState icon="score" title="No evaluated students yet" body="Leaderboards appear after interviews are evaluated." /> : <div className="grid gap-4 sm:grid-cols-2"><LeaderboardList title="Top performers" rows={data.leaderboard.top} tone="emerald" openStudent={openStudent} /><LeaderboardList title="Needs support" rows={data.leaderboard.support} tone="rose" openStudent={openStudent} /></div>}</Card>
    <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Report topic analysis" title="Weakest topics" />{loading('topics', data.topics) ? <Skeleton className="h-48" /> : data.errors.topics ? <ErrorState message={data.errors.topics} onRetry={retry} /> : topicRows.length ? <><div className="h-56"><Bar data={topicChart} options={topicOptions} /></div><div className="mt-3 flex flex-wrap gap-2">{topicRows.slice(0, 4).map((item) => <span key={item.topic} className="rounded-full border border-white/[0.07] px-2.5 py-1 text-[9px] text-white/55">{item.topic} · {item.count} ({item.share}%)</span>)}</div></> : <EmptyState icon="profile" title="No topic reports yet" body="Weak topics appear after completed interview reports are generated." />}</Card>
    <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Latest completions" title="Recent activity" />{loading('activity', data.activity) ? <Skeleton className="h-48" /> : data.errors.activity ? <ErrorState message={data.errors.activity} onRetry={retry} /> : data.activity?.length ? <div className="space-y-3">{data.activity.map((item) => <div key={item._id} className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-3 last:border-0"><div className="min-w-0"><p className="truncate text-xs text-white/75"><strong className="text-white">{item.studentName}</strong> completed {item.jobRole} interview, score {item.overallScore}%</p><p className="mt-1 text-[10px] text-white/35">{item.relativeTime}</p></div><span className="shrink-0 rounded-full bg-teal-200/[0.07] px-2.5 py-1 text-[10px] font-bold text-teal-100">{item.overallScore}%</span></div>)}</div> : <EmptyState icon="interviews" title="No interviews yet" body="Completed interviews will appear here." />}</Card>
  </div>;
};

const LeaderboardList = ({ title, rows, tone, openStudent }) => <div><p className={`mb-2 text-[10px] font-bold uppercase tracking-wide ${tone === 'emerald' ? 'text-emerald-200/75' : 'text-rose-200/75'}`}>{title}</p><div className="space-y-2">{rows.slice(0, 3).map((student, index) => <button key={student._id} onClick={() => openStudent(student._id)} className="flex w-full items-center justify-between rounded-xl bg-white/[0.025] px-3 py-2 text-left transition hover:bg-white/[0.06]"><span className="truncate text-[11px] text-white/65"><span className="mr-2 text-white/30">0{index + 1}</span>{student.name}</span><strong className={`ml-2 text-xs ${tone === 'emerald' ? 'text-emerald-200' : 'text-rose-200'}`}>{student.latestScore}%</strong></button>)}</div></div>;

const DepartmentsTab = ({ data, retry }) => {
  if (data.loading.departments && !data.departments) return <div className="space-y-4"><Skeleton className="h-80" /><Skeleton className="h-96" /></div>;
  if (data.errors.departments) return <ErrorState message={data.errors.departments} onRetry={retry} />;
  if (!data.departments) return <Card className="p-8 text-center text-sm text-white/45">Department analytics are loading.</Card>;
  const rows = [...(data.departments.departments || [])].sort((a, b) => (b.evaluatedCount > 0) - (a.evaluatedCount > 0) || (b.averageScore || 0) - (a.averageScore || 0));
  const scoreColor = (score, evaluated) => !evaluated ? chartTheme.colors.notEvaluated : score >= readinessThresholds.placementReady ? chartTheme.colors.placementReady : score >= readinessThresholds.almostReady ? chartTheme.colors.almostReady : chartTheme.colors.needsImprovement;
  const chart = { labels: rows.map((row) => row.department), datasets: [{ label: 'Latest average score', data: rows.map((row) => row.evaluatedCount ? row.averageScore : 0), backgroundColor: rows.map((row) => scoreColor(row.averageScore, row.evaluatedCount)), borderRadius: 8, maxBarThickness: 21 }] };
  const labelPlugin = { id: 'departmentLabelPlugin', afterDatasetsDraw(chartInstance) { const { ctx, scales: { x, y } } = chartInstance; ctx.save(); ctx.font = '10px sans-serif'; rows.forEach((row, index) => { const yPosition = y.getPixelForValue(index); if (!row.evaluatedCount) { ctx.fillStyle = '#64748b'; ctx.fillText('No data yet', x.getPixelForValue(2), yPosition + 3); } else { ctx.fillStyle = '#475569'; const label = `${row.studentCount} students`; const start = Math.min(x.getPixelForValue(row.averageScore) + 7, chartInstance.chartArea.right - 70); ctx.fillText(label, start, yPosition + 3); } }); ctx.restore(); } };
  const options = { indexAxis: 'y', maintainAspectRatio: false, layout: { padding: { right: 72 } }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: ({ dataIndex, raw }) => rows[dataIndex]?.evaluatedCount ? `${raw}% · ${rows[dataIndex].studentCount} students` : 'No data yet' } } }, scales: { x: { min: 0, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } }, y: { grid: { display: false }, ticks: { color: chartTheme.textStrong, font: { size: 12 } } } } };
  const ranked = [...rows].filter((row) => row.evaluatedCount).sort((a, b) => b.averageScore - a.averageScore);
  return <div className="space-y-5">
    <div className="grid gap-5 xl:grid-cols-[1.35fr_.65fr]">
      <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Across departments" title="Average latest score" /><div className="h-[410px]"><Bar data={chart} options={options} plugins={[labelPlugin]} /></div></Card>
      <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Department ranking" title="Readiness leaders" /><div className="space-y-3">{ranked.length ? ranked.slice(0, 8).map((row, index) => <div key={row.department} className="rounded-2xl border border-white/[0.06] bg-black/10 p-3"><div className="flex items-center justify-between gap-3"><span className="truncate text-xs font-semibold"><span className="mr-2 text-[10px] text-white/30">{String(index + 1).padStart(2, '0')}</span>{row.department}</span><span className="text-xs font-bold" style={{ color: scoreColor(row.averageScore, row.evaluatedCount) }}>{row.averageScore}%</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${row.averageScore}%`, backgroundColor: scoreColor(row.averageScore, row.evaluatedCount) }} /></div><div className="mt-2 flex flex-wrap gap-1.5">{row.department === data.departments.bestDepartment && <MiniBadge tone="teal">✓ Best</MiniBadge>}{row.department === data.departments.lowestDepartment && <MiniBadge tone="rose">↓ Lowest</MiniBadge>}{row.needsTraining && <MiniBadge tone="amber">⚠ Needs training</MiniBadge>}</div></div>) : <EmptyState icon="departments" title="No scores to rank yet" body="Departments appear here after students complete an evaluated interview." />}</div></Card>
    </div>
    <Card className="p-5 sm:p-7"><SectionHeading eyebrow="Readiness heatmap" title="Department coverage" /><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{rows.map((row) => <div key={row.department} className="rounded-2xl border border-white/[0.06] p-3" style={{ backgroundColor: row.evaluatedCount ? `${scoreColor(row.averageScore, row.evaluatedCount)}14` : '#f1f5f9' }}><p className="truncate text-[10px] font-semibold text-white/75">{row.department}</p><p className="mt-2 text-lg font-black" style={{ color: scoreColor(row.averageScore, row.evaluatedCount) }}>{row.averageScore == null ? '—' : `${row.averageScore}%`}</p><p className="mt-1 text-[9px] text-white/35">{row.studentCount} students · {row.evaluatedCount ? `${row.evaluatedCount} evaluated` : 'Not evaluated'}</p></div>)}</div></Card>
    <Card className="overflow-hidden"><div className="border-b border-white/[0.07] px-5 py-4"><SectionHeading eyebrow="Placement distribution" title="Department performance" /></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="sticky top-0 z-10 bg-[#0d111b] text-[9px] uppercase tracking-[.16em] text-white/35"><tr>{['Department', 'Students', 'Evaluated', 'Average score', 'Placement ready', 'Readiness'].map((name) => <th key={name} className="px-5 py-3 font-semibold">{name}</th>)}</tr></thead><tbody className="divide-y divide-white/[0.05]">{rows.map((row) => <tr key={row.department} className="text-xs transition hover:bg-white/[0.025]"><td className="px-5 py-4 font-semibold">{row.department}<div className="mt-1 flex flex-wrap gap-1.5">{row.department === data.departments.bestDepartment && <MiniBadge tone="teal">✓ Best</MiniBadge>}{row.department === data.departments.lowestDepartment && <MiniBadge tone="rose">↓ Lowest</MiniBadge>}{row.needsTraining && <MiniBadge tone="amber">⚠ Needs training</MiniBadge>}</div></td><td className="px-5 py-4 text-white/65">{row.studentCount}</td><td className="px-5 py-4 text-white/65">{row.evaluatedCount}</td><td className="px-5 py-4 font-bold">{row.averageScore == null ? <span className="text-white/35">Not evaluated</span> : `${row.averageScore}%`}</td><td className="px-5 py-4 text-white/65">{row.evaluatedCount ? `${row.readinessPercent}%` : '—'}</td><td className="px-5 py-4 text-white/55">{readinessOrder.map((key) => row.readiness?.[key] ? `${key.split(' ')[0]} ${row.readiness[key]}` : null).filter(Boolean).join(' · ') || 'No students'}</td></tr>)}</tbody></table></div></Card>
  </div>;
};

const SkillsTab = ({ data, department, setDepartment, breakdownBy, setBreakdownBy, onRegenerate, retry }) => {
  if (data.loading.skills && !data.skills) return <div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>;
  if (data.errors.skills) return <ErrorState message={data.errors.skills} onRetry={retry} />;
  const skills = data.skills?.skills;
  const entries = skills ? [['Technical', skills.technical], ['Problem solving', skills.problemSolving], ['Communication', skills.communication], ['Confidence', skills.confidence]] : [];
  const chartData = { labels: entries.map(([label]) => label), datasets: [{ data: entries.map(([, value]) => value), backgroundColor: 'rgba(13,148,136,.18)', borderColor: chartTheme.colors.teal, pointBackgroundColor: chartTheme.colors.teal, pointBorderColor: '#0f172a', borderWidth: 2 }] };
  const valueLabels = { id: 'radarValueLabels', afterDatasetsDraw(chart) { const meta = chart.getDatasetMeta(0); const ctx = chart.ctx; ctx.save(); ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = chartTheme.textStrong; meta.data.forEach((point, index) => { const position = point.getProps(['x', 'y'], true); ctx.fillText(`${entries[index]?.[1] ?? 0}`, position.x + 5, position.y - 7); }); ctx.restore(); } };
  const chartOptions = { maintainAspectRatio: false, layout: { padding: 24 }, plugins: { legend: { display: false } }, scales: { r: { min: 0, max: 100, ...chartRadarOptions } } };
  const barData = { labels: entries.map(([label]) => label), datasets: [{ data: entries.map(([, value]) => value), backgroundColor: entries.map(([label]) => label.toLowerCase().replace(' ', '') === skills?.weakestSkill ? chartTheme.colors.needsImprovement : chartTheme.colors.teal), borderRadius: 8, barThickness: 20 }] };
  const barOptions = { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { min: 0, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } }, y: { grid: { display: false }, ticks: { color: chartTheme.textStrong } } } };
  const breakdown = data.breakdown?.items || [];
  const breakdownData = { labels: breakdown.map((item) => item.label), datasets: [{ label: 'Average score', data: breakdown.map((item) => item.averageScore), backgroundColor: chartTheme.colors.indigo, borderRadius: 7, maxBarThickness: 22 }] };
  const breakdownOptions = { maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => `${context.raw}% · ${breakdown[context.dataIndex]?.attempts || 0} attempts` } } }, scales: { y: { min: 0, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } }, x: { grid: { display: false }, ticks: { color: chartTheme.textStrong } } } };
  const insight = data.insights;
  const recommendedActions = toList(insight?.recommendedActions);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-teal-200/60">Skill gap analysis</p><p className="mt-1 text-sm text-white/45">Averages use evaluated questions in each student’s latest completed session.</p></div><select aria-label="Filter skills by department" value={department} onChange={(event) => setDepartment(event.target.value)} className="rounded-xl border border-white/10 bg-[#10141e] px-3 py-2.5 text-xs text-white/75 outline-none"><option value="">All departments</option>{departments.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
    {!skills ? <Card className="p-10 text-center"><p className="font-semibold">No evaluated interviews yet</p><p className="mt-2 text-sm text-white/45">Skill averages and AI insights will appear after an interview is evaluated.</p></Card> : <div className="grid gap-5 lg:grid-cols-2"><Card className="p-5 sm:p-7"><SectionHeading eyebrow="College skill profile" title="Average scores" /><p className="-mt-3 mb-4 text-[10px] text-rose-200/75">Weakest skill: {entries.find(([label]) => label.toLowerCase().replace(' ', '') === skills.weakestSkill)?.[0] || skills.weakestSkill}</p><div className="h-[360px]"><Radar data={chartData} options={chartOptions} plugins={[valueLabels]} /></div></Card><Card className="p-5 sm:p-7"><SectionHeading eyebrow="Focus area" title="Skill comparison" /><div className="h-64"><Bar data={barData} options={barOptions} /></div><div className="mt-5 space-y-3">{entries.map(([label, value]) => { const isWeakest = label.toLowerCase().replace(' ', '') === skills.weakestSkill; const color = isWeakest ? chartTheme.colors.needsImprovement : value >= readinessThresholds.placementReady ? chartTheme.colors.placementReady : value >= readinessThresholds.almostReady ? chartTheme.colors.almostReady : chartTheme.colors.needsImprovement; return <div key={label}><div className="mb-1 flex items-center justify-between text-[10px]"><span className={isWeakest ? 'font-semibold text-rose-100' : 'text-white/55'}>{label}{isWeakest ? ' · weakest' : ''}</span><span className="font-bold" style={{ color }}>{value}%</span></div><div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${value}%`, backgroundColor: color }} /></div></div>; })}</div></Card></div>}
    <Card className="p-5 sm:p-7"><div className="flex flex-wrap items-end justify-between gap-3"><SectionHeading eyebrow="Interview patterns" title="Role / round breakdown" /><div className="flex rounded-xl border border-white/10 bg-black/15 p-1"><button onClick={() => setBreakdownBy('role')} className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${breakdownBy === 'role' ? 'bg-indigo-300/15 text-indigo-100' : 'text-white/45'}`}>Job role</button><button onClick={() => setBreakdownBy('round')} className={`rounded-lg px-3 py-2 text-[10px] font-semibold ${breakdownBy === 'round' ? 'bg-indigo-300/15 text-indigo-100' : 'text-white/45'}`}>Interview round</button></div></div>{data.loading.breakdown && !data.breakdown ? <Skeleton className="h-64" /> : data.errors.breakdown ? <ErrorState message={data.errors.breakdown} onRetry={retry} /> : breakdown.length ? <div className="h-72"><Bar data={breakdownData} options={breakdownOptions} /></div> : <EmptyState icon="interviews" title="No completed interviews yet" body="Role and round averages will appear as students complete interviews." />}</Card>
    <Card className="relative overflow-hidden border-indigo-200/15 bg-gradient-to-br from-indigo-300/[0.06] via-white/[0.035] to-teal-300/[0.04] p-5 sm:p-7"><div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-indigo-300/10 blur-3xl" /><div className="relative flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-indigo-200/15 bg-indigo-200/[0.08] text-indigo-100"><SparkleIcon /></span><div><p className="text-[10px] font-bold uppercase tracking-[.2em] text-indigo-200/65">AI insights</p><h3 className="mt-1 text-lg font-bold">Recommended institutional actions</h3></div></div><button onClick={onRegenerate} disabled={!skills || data.loading.insights} className="rounded-full border border-indigo-200/20 px-4 py-2 text-xs font-semibold text-indigo-100/75 hover:bg-indigo-200/10 disabled:opacity-40">{data.loading.insights ? 'Generating…' : 'Regenerate'}</button></div>
      {data.errors.insights && <div className="mt-4"><ErrorState message={data.errors.insights} onRetry={retry} /></div>}
      {insight?.empty ? <p className="mt-5 text-sm text-white/45">{insight.message}</p> : insight?.paragraph ? <><p className="mt-5 max-w-4xl text-sm leading-6 text-white/65">{insight.paragraph}</p><ol className="mt-5 grid gap-2 md:grid-cols-3">{recommendedActions.map((action, index) => <li key={`${index}-${action}`} className="rounded-2xl border border-white/[0.06] bg-black/15 p-4 text-xs leading-5 text-white/60"><span className="mr-2 font-bold text-teal-200">0{index + 1}</span>{action}</li>)}</ol><p className="mt-4 text-[10px] text-white/30">Generated {insight.generatedAt ? new Date(insight.generatedAt).toLocaleString() : '—'}{insight.cached ? ' · cached' : ''}{insight.stale ? ' · showing last available insight' : ''}</p></> : data.loading.insights ? <Skeleton className="mt-5 h-24" /> : <p className="mt-5 text-sm text-white/40">AI insights have not been generated yet.</p>}</Card>
  </div>;
};

const StudentsTab = ({ data, search, setSearch, department, setDepartment, readiness, setReadiness, year, setYear, sort, setSort, page, setPage, openStudent, removeStudent, retry, onExport }) => {
  if (data.loading.students && !data.students.length) return <div className="space-y-3"><Skeleton className="h-16" />{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-20" />)}</div>;
  if (data.errors.students && !data.students.length) return <ErrorState message={data.errors.students} onRetry={retry} />;
  const students = data.students || [];
  return <div>
    <div className="mb-4 flex flex-wrap gap-2.5">
      <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email, or roll number" className="min-w-[220px] flex-1 rounded-xl border border-white/10 bg-white/[0.035] px-4 py-2.5 text-xs text-white outline-none placeholder:text-white/30 focus:border-teal-200/35" />
      <select value={department} onChange={(event) => setDepartment(event.target.value)} className="rounded-xl border border-white/10 bg-[#10141e] px-3 py-2.5 text-xs text-white/75"><option value="">All departments</option>{departments.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={readiness} onChange={(event) => setReadiness(event.target.value)} className="rounded-xl border border-white/10 bg-[#10141e] px-3 py-2.5 text-xs text-white/75"><option value="">All readiness</option>{readinessOrder.map((item) => <option key={item}>{item}</option>)}</select>
      <select value={year} onChange={(event) => setYear(event.target.value)} className="rounded-xl border border-white/10 bg-[#10141e] px-3 py-2.5 text-xs text-white/75"><option value="">All years</option>{[1, 2, 3, 4].map((item) => <option key={item} value={item}>Year {item}</option>)}</select>
      <select value={sort} onChange={(event) => setSort(event.target.value)} className="rounded-xl border border-white/10 bg-[#10141e] px-3 py-2.5 text-xs text-white/75"><option value="registered">Recently registered</option><option value="recent">Latest interview</option><option value="name">Name</option><option value="score">Highest score</option><option value="readiness">Readiness</option></select>
      <button onClick={onExport} disabled={data.loading.exportStudents} className="rounded-xl border border-teal-200/20 bg-teal-200/[0.06] px-4 py-2.5 text-xs font-semibold text-teal-100 transition hover:bg-teal-200/10 disabled:opacity-50">{data.loading.exportStudents ? 'Preparing CSV…' : 'Export CSV'}</button>
    </div>
    {data.errors.students && <div className="mb-4"><ErrorState message={data.errors.students} onRetry={retry} /></div>}{data.errors.exportStudents && <div className="mb-4"><ErrorState message={data.errors.exportStudents} onRetry={onExport} /></div>}
    <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="sticky top-0 z-10 bg-[#0d111b] text-[9px] uppercase tracking-[.15em] text-white/35"><tr>{[['Student', 'name'], ['Department'], ['Year'], ['Latest score', 'score'], ['Readiness', 'readiness'], ['Attempts'], ['Last interview', 'recent'], ['']].map(([label, sortKey]) => <th key={label} className="px-4 py-3.5 font-semibold">{sortKey ? <button onClick={() => setSort(sortKey)} className={`transition hover:text-teal-100 ${sort === sortKey ? 'text-teal-100' : ''}`}>{label}{sort === sortKey ? ' ↑' : ''}</button> : label}</th>)}</tr></thead><tbody className="divide-y divide-white/[0.05]">{students.map((student) => <tr key={student._id} onClick={() => openStudent(student._id)} className="cursor-pointer transition hover:bg-teal-200/[0.035]"><td className="px-4 py-4"><p className="flex items-center gap-2 text-xs font-semibold"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-[10px] font-bold ${departmentAvatar[student.department] || departmentAvatar.Others}`}>{(student.name || '?').split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span>{student.name}{student.isNew && <span className="ml-2 rounded-full bg-indigo-300/10 px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide text-indigo-100">New</span>}</p><p className="mt-1 text-[10px] text-white/35">{student.email}{student.rollNumber ? ` · ${student.rollNumber}` : ''}</p></td><td className="px-4 py-4 text-xs text-white/60">{student.department || '—'}</td><td className="px-4 py-4 text-xs text-white/60">{student.year ? `Year ${student.year}` : '—'}</td><td className="px-4 py-4 text-xs font-bold"><div className="flex items-center gap-2">{student.previousScore != null && student.latestScore != null && <span aria-label={student.latestScore > student.previousScore ? 'Score up' : student.latestScore < student.previousScore ? 'Score down' : 'Score unchanged'} className={student.latestScore > student.previousScore ? 'text-emerald-200' : student.latestScore < student.previousScore ? 'text-rose-200' : 'text-white/35'}>{student.latestScore > student.previousScore ? '↑' : student.latestScore < student.previousScore ? '↓' : '→'}</span>}<span className={`rounded-full px-2 py-1 ${scoreTone(student.latestScore)}`}>{student.latestScore == null ? '—' : `${Math.round(student.latestScore)}%`}</span></div><div className="mt-1.5 h-1 w-20 overflow-hidden rounded-full bg-white/[0.07]"><div className={`h-full rounded-full ${student.latestScore == null ? 'bg-white/10' : student.latestScore >= readinessThresholds.placementReady ? 'bg-emerald-300' : student.latestScore >= readinessThresholds.almostReady ? 'bg-amber-300' : 'bg-rose-300'}`} style={{ width: `${student.latestScore || 0}%` }} /></div></td><td className="px-4 py-4"><ReadinessChip value={student.readiness} /></td><td className="px-4 py-4 text-xs text-white/60">{student.attempts || 0}</td><td className="px-4 py-4 text-[10px] text-white/45">{student.lastInterviewDate ? new Date(student.lastInterviewDate).toLocaleDateString() : '—'}</td><td className="px-4 py-4 text-right"><button onClick={(event) => removeStudent(event, student)} title="Delete student" aria-label={`Delete ${student.name}`} className="rounded-lg p-2 text-white/30 transition hover:bg-rose-300/10 hover:text-rose-200"><TrashIcon /></button></td></tr>)}</tbody></table></div>
      {!students.length && <div className="p-8 sm:p-12"><EmptyState icon="students" title={data.studentTotal ? 'No students match these filters' : 'No students registered yet'} body={data.studentTotal ? 'Try a different search or filter.' : 'Real student accounts will appear here after registration.'} /></div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-4 py-3.5"><p className="text-[10px] text-white/40">{data.studentTotal} students · Page {page} of {data.studentTotalPages}</p><div className="flex gap-2"><button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-full border border-white/10 px-3 py-1.5 text-[10px] text-white/65 disabled:opacity-30">Previous</button><button disabled={page >= data.studentTotalPages} onClick={() => setPage(page + 1)} className="rounded-full border border-white/10 px-3 py-1.5 text-[10px] text-white/65 disabled:opacity-30">Next</button></div></div>
    </Card>
  </div>;
};

const MiniBadge = ({ children, tone }) => <span className={`rounded-full px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide ${tone === 'teal' ? 'bg-teal-200/10 text-teal-100' : tone === 'rose' ? 'bg-rose-200/10 text-rose-100' : 'bg-amber-200/10 text-amber-100'}`}>{children}</span>;
const EmptyState = ({ icon, title, body }) => <div className="mx-auto flex max-w-sm flex-col items-center text-center"><span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-200/10 bg-gradient-to-br from-teal-200/[0.08] to-indigo-200/[0.08] text-teal-100/75"><KpiIcon type={icon} /></span><p className="mt-4 font-semibold text-white/85">{title}</p><p className="mt-2 text-sm leading-6 text-white/40">{body}</p></div>;
const SparkleIcon = () => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/></svg>;
const TrashIcon = () => <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" /></svg>;

export default TpoDashboard;
