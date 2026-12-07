import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bar, Line, Radar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, RadialLinearScale, Tooltip, Legend, Filler } from 'chart.js';
import { deleteTpoSession, deleteTpoStudent, fetchTpoStudent } from '../features/tpo/tpoSlice';
import { readinessLabel, readinessThresholds } from '../config/readiness';
import { toList } from '../utils/toList';
import { applyChartTheme, chartTheme, chartRadarOptions } from '../utils/chartTheme';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, RadialLinearScale, Tooltip, Legend, Filler);
applyChartTheme(ChartJS);

const TpoStudentDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { studentDetail, loading, errors } = useSelector((state) => state.tpo);

  useEffect(() => { dispatch(fetchTpoStudent(id)); }, [dispatch, id]);

  const detail = studentDetail?.student?._id === id ? studentDetail : null;
  const skills = detail?.skillAverages;
  const skillEntries = useMemo(() => skills ? [
    ['Technical', skills.technical], ['Problem solving', skills.problemSolving],
    ['Communication', skills.communication], ['Confidence', skills.confidence],
  ] : [], [skills]);
  const scoreTrend = detail?.scoreTrend || [];
  const trendData = {
    labels: scoreTrend.map((attempt) => new Date(attempt.date).toLocaleDateString()),
    datasets: [{ data: scoreTrend.map((attempt) => attempt.score), borderColor: chartTheme.colors.teal, backgroundColor: (context) => { const { chart } = context; const { ctx, chartArea } = chart; if (!chartArea) return 'rgba(13,148,136,.12)'; const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom); gradient.addColorStop(0, 'rgba(13,148,136,.24)'); gradient.addColorStop(1, 'rgba(79,70,229,.015)'); return gradient; }, fill: true, tension: .32, pointRadius: 4, pointBackgroundColor: chartTheme.colors.teal }],
  };
  const chartOptions = { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } }, x: { grid: { display: false }, ticks: { color: chartTheme.text } } } };
  const skillData = { labels: skillEntries.map(([label]) => label), datasets: [{ data: skillEntries.map(([, value]) => value), backgroundColor: skillEntries.map(([, value]) => value < readinessThresholds.almostReady ? chartTheme.colors.needsImprovement : value < readinessThresholds.placementReady ? chartTheme.colors.almostReady : chartTheme.colors.placementReady), borderRadius: 8, barThickness: 18 }] };
  const skillRadarData = { labels: skillEntries.map(([label]) => label), datasets: [{ data: skillEntries.map(([, value]) => value), backgroundColor: 'rgba(13,148,136,.18)', borderColor: chartTheme.colors.teal, pointBackgroundColor: chartTheme.colors.teal, pointBorderColor: '#0f172a', borderWidth: 2 }] };
  const skillRadarOptions = { maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { r: { min: 0, max: 100, ...chartRadarOptions, ticks: { ...chartRadarOptions.ticks, display: false } } } };

  const removeStudent = async () => {
    if (!window.confirm('This permanently removes the student and all interview data. They will need to sign up again.')) return;
    try {
      await dispatch(deleteTpoStudent(id)).unwrap();
      navigate('/tpo', { replace: true });
    } catch { /* The slice exposes the failure below. */ }
  };

  const removeSession = async (event, session) => {
    event.preventDefault();
    event.stopPropagation();
    if (!window.confirm('Permanently delete this interview and its report? This cannot be undone.')) return;
    try {
      await dispatch(deleteTpoSession(session._id)).unwrap();
      dispatch(fetchTpoStudent(id));
    } catch { /* The slice exposes the failure below. */ }
  };

  if (loading.student && !detail) return <main className="min-h-screen bg-[#050509] px-5 pt-32 text-white"><div className="mx-auto max-w-7xl animate-pulse space-y-4"><div className="h-10 w-64 rounded-xl bg-white/[0.06]" /><div className="h-48 rounded-3xl bg-white/[0.06]" /><div className="h-80 rounded-3xl bg-white/[0.06]" /></div></main>;
  if (!detail) return <main className="min-h-screen bg-[#050509] px-5 pt-32 text-white"><div className="mx-auto max-w-3xl rounded-3xl border border-rose-200/10 bg-rose-200/[0.04] p-8 text-center"><p>{errors.student || 'Student details could not be loaded.'}</p><button onClick={() => dispatch(fetchTpoStudent(id))} className="mt-4 rounded-full border border-white/10 px-4 py-2 text-xs">Retry</button><Link to="/tpo" className="ml-3 text-xs text-teal-200">Back to students</Link></div></main>;

  const profile = detail.student;
  const latestReportSession = detail.history?.find((session) => session.status === 'completed');
  const readinessTone = {
    'Placement Ready': 'border-emerald-300/20 bg-emerald-300/10 text-emerald-100',
    'Almost Ready': 'border-amber-300/20 bg-amber-300/10 text-amber-100',
    'Needs Improvement': 'border-rose-300/20 bg-rose-300/10 text-rose-100',
    'Not Evaluated': 'border-slate-300/15 bg-slate-300/[0.06] text-slate-200/70',
  };
  return <main className="tpo-dashboard-enter tpo-student-report min-h-screen bg-[#050509] px-4 pb-16 pt-28 text-white sm:px-6 lg:px-8">
    <div className="mx-auto max-w-7xl">
      <div className="print-hide mb-5 flex flex-wrap items-center justify-between gap-3"><Link to="/tpo" className="text-xs text-white/45 hover:text-teal-100">← Students</Link><div className="flex gap-2"><button onClick={() => window.print()} className="rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-white/65 hover:text-white">Download PDF</button><button onClick={removeStudent} disabled={loading.deleteStudent} className="rounded-full border border-rose-200/20 px-4 py-2 text-xs font-semibold text-rose-100/80 hover:bg-rose-200/10 disabled:opacity-50">{loading.deleteStudent ? 'Deleting…' : 'Delete student'}</button></div></div>
      {(errors.deleteStudent || errors.deleteSession) && <p role="alert" className="print-hide mb-4 rounded-xl border border-rose-200/15 bg-rose-200/[0.05] p-3 text-xs text-rose-100/80">{errors.deleteStudent || errors.deleteSession}</p>}

      <header className="mb-6 rounded-3xl border border-white/[0.08] bg-gradient-to-br from-teal-300/[0.07] via-white/[0.025] to-indigo-300/[0.06] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-5"><div><p className="text-[10px] font-bold uppercase tracking-[.22em] text-teal-200/65">Student profile</p><div className="mt-2 flex items-center gap-4"><span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-teal-200/15 bg-gradient-to-br from-teal-300/15 to-indigo-300/15 text-sm font-black text-teal-100">{(profile.name || '?').trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</span><div><h1 className="text-3xl font-black tracking-tight">{profile.name}</h1><p className="mt-1 text-sm text-white/50">{profile.email}</p></div></div><div className="mt-4 flex flex-wrap gap-2 text-[10px] text-white/55">{[profile.department, profile.rollNumber, profile.year ? `Year ${profile.year}` : null, profile.cgpa != null ? `CGPA ${profile.cgpa}` : null].filter(Boolean).map((value) => <span key={value} className="rounded-full border border-white/10 bg-black/15 px-3 py-1.5">{value}</span>)}</div><p className="mt-3 text-[10px] text-white/35">Registered {new Date(profile.registeredAt).toLocaleString()} · Profile {profile.profileCompleted ? 'complete' : 'incomplete'}</p></div><div className="flex flex-col items-start gap-2 sm:items-end"><span className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${readinessTone[detail.readiness] || readinessTone['Not Evaluated']}`}>{detail.readiness || readinessLabel(detail.latestScore)}</span><span className="text-[10px] text-white/35">Latest completed interview</span><strong className="text-4xl font-black">{detail.latestScore == null ? '—' : `${Math.round(detail.latestScore)}%`}</strong></div></div>
      </header>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Latest score" value={detail.latestScore == null ? '—' : `${Math.round(detail.latestScore)}%`} /><Stat label="Best score" value={detail.bestScore == null ? '—' : `${Math.round(detail.bestScore)}%`} /><Stat label="Interview attempts" value={detail.attempts} /><Stat label="Improvement" value={detail.improvementDelta == null ? '—' : <span className={detail.improvementDelta > 0 ? 'text-emerald-200' : detail.improvementDelta < 0 ? 'text-rose-200' : 'text-white/70'}>{detail.improvementDelta > 0 ? '↑' : detail.improvementDelta < 0 ? '↓' : '•'} {detail.improvementDelta > 0 ? '+' : ''}{detail.improvementDelta} pts</span>} /></div>

      <div className="mb-6 grid gap-5 lg:grid-cols-2"><Panel title="Score trend" eyebrow="Completed interviews">{scoreTrend.length ? <div className="h-64"><Line data={trendData} options={chartOptions} /></div> : <Empty>No interviews yet. The score trend will appear after a completed interview.</Empty>}</Panel><Panel title="Skill breakdown" eyebrow="Latest completed session">{skillEntries.length ? <div className="grid gap-3 sm:grid-cols-2"><div className="h-56"><Radar data={skillRadarData} options={skillRadarOptions} /></div><div className="h-56"><Bar data={skillData} options={{ ...chartOptions, indexAxis: 'y', scales: { x: { min: 0, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } }, y: { grid: { display: false }, ticks: { color: chartTheme.textStrong } } } }} /></div></div> : <Empty>No evaluated answers yet.</Empty>}</Panel></div>

      {detail.reportTextIncomplete && <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200/15 bg-amber-200/[0.05] p-4 text-xs text-amber-100/80"><p>The latest report saved these lists incompletely, so the original wording cannot be displayed. Regenerate the interview report to refresh them.</p>{latestReportSession && <Link to={`/review/${latestReportSession._id}`} className="shrink-0 rounded-full border border-amber-100/20 px-3 py-2 font-semibold hover:bg-amber-100/10">Open latest report</Link>}</div>}
      <div className="mb-6 grid gap-5 lg:grid-cols-2"><Panel title="Strengths" eyebrow="Latest report"><BulletList items={detail.strengths} empty={detail.reportTextIncomplete ? 'This report text was incomplete. Regenerate the report to restore this list.' : 'No strengths identified yet'} tone="teal" /></Panel><Panel title="Growth areas" eyebrow="Latest report"><BulletList items={detail.weaknesses} empty={detail.reportTextIncomplete ? 'This report text was incomplete. Regenerate the report to restore this list.' : 'No growth areas identified yet'} tone="rose" /></Panel></div>

      <div className="mb-6 grid gap-5 lg:grid-cols-2"><Panel title="AI recommendations" eyebrow="Focus areas"><BulletList items={detail.focusAreas} empty="No focus areas are available yet." tone="indigo" /><div className="my-4 border-t border-white/[0.06]" /><BulletList items={detail.studySuggestions} empty="Study suggestions will appear with the latest report." tone="teal" /></Panel><Panel title="Topic frequency" eyebrow="Across evaluated interviews">{detail.topicFrequency?.length ? <div className="flex flex-wrap gap-2">{detail.topicFrequency.map((topic) => <div key={topic.topic} className="rounded-2xl border border-white/[0.07] bg-black/15 px-3 py-2"><p className="text-xs font-semibold">{topic.topic}</p><p className="mt-1 text-[10px] text-white/40">{topic.count} · avg {topic.averageScore}%</p></div>)}</div> : <Empty>No evaluated topic history yet.</Empty>}</Panel></div>

      <Panel title="Interview history" eyebrow="All attempts, including student-hidden reports">
        {detail.history?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left"><thead className="text-[9px] uppercase tracking-[.15em] text-white/35"><tr>{['Date', 'Role', 'Interviewer', 'Round', 'Difficulty', 'Status', 'Score', ''].map((label) => <th key={label} className="border-b border-white/[0.06] px-3 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-white/[0.05]">{detail.history.map((session) => <tr key={session._id} onClick={() => navigate(`/review/${session._id}`)} className="cursor-pointer text-xs transition hover:bg-white/[0.025]"><td className="px-3 py-3.5 text-white/55">{new Date(session.createdAt).toLocaleDateString()}{session.deletedByStudent && <span className="mt-1 block"><span className="rounded-full bg-slate-300/10 px-2 py-0.5 text-[8px] text-slate-200/65">Deleted by student</span></span>}</td><td className="px-3 py-3.5 font-medium">{session.jobRole || session.role}</td><td className="px-3 py-3.5 text-white/55">{session.interviewerDesignation || '—'}</td><td className="px-3 py-3.5 text-white/55">{session.interviewRound || '—'}</td><td className="px-3 py-3.5 text-white/55">{session.difficulty || '—'}</td><td className="px-3 py-3.5 capitalize text-white/55">{session.status}</td><td className="px-3 py-3.5"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${session.status === 'completed' ? 'border-teal-200/15 bg-teal-200/[0.07] text-teal-100' : 'border-white/10 bg-white/[0.03] text-white/45'}`}>{session.status === 'completed' ? `${Math.round(session.overallScore || 0)}%` : '—'}</span></td><td className="px-3 py-3.5 text-right"><button onClick={(event) => removeSession(event, session)} title="Permanently delete interview" aria-label="Permanently delete interview" className="print-hide rounded-lg p-2 text-white/30 hover:bg-rose-300/10 hover:text-rose-200"><TrashIcon /></button></td></tr>)}</tbody></table></div> : <Empty>No interviews yet. Interview history will appear after the student starts a session.</Empty>}
      </Panel>
    </div>
  </main>;
};

const Panel = ({ title, eyebrow, children }) => <section className="rounded-3xl border border-white/[0.08] bg-white/[0.035] p-5 sm:p-6"><p className="text-[9px] font-bold uppercase tracking-[.2em] text-teal-200/55">{eyebrow}</p><h2 className="mb-4 mt-1 text-lg font-bold">{title}</h2>{children}</section>;
const Stat = ({ label, value }) => <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4"><p className="text-[9px] uppercase tracking-[.15em] text-white/35">{label}</p><p className="mt-2 truncate text-xl font-black">{value ?? '—'}</p></div>;
const Empty = ({ children }) => <p className="rounded-2xl border border-dashed border-white/10 bg-black/10 p-6 text-center text-xs leading-5 text-white/40">{children}</p>;
const BulletList = ({ items, empty, tone }) => {
  const normalizedItems = toList(items);
  return normalizedItems.length ? <ul className="space-y-2">{normalizedItems.map((item, index) => <li key={`${index}-${item}`} className="flex gap-2 text-xs leading-5 text-white/60"><span className={tone === 'rose' ? 'text-amber-200' : tone === 'indigo' ? 'text-indigo-200' : 'text-emerald-200'}>{tone === 'teal' ? '✓' : tone === 'rose' ? '↗' : '•'}</span>{item}</li>)}</ul> : <p className="rounded-xl border border-dashed border-white/10 bg-black/10 px-4 py-5 text-center text-xs text-white/40">{empty}</p>;
};
const TrashIcon = () => <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" /></svg>;

export default TpoStudentDetail;
