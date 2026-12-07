import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import { Bar, Radar } from 'react-chartjs-2';
import { Chart as ChartJS, CategoryScale, LinearScale, BarElement, RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend } from 'chart.js';
import { getSessionById, regenerateReport } from '../features/sessions/sessionSlice';
import { readinessThresholds } from '../config/readiness';
import { toList } from '../utils/toList';
import { applyChartTheme, chartTheme, chartRadarOptions } from '../utils/chartTheme';

ChartJS.register(CategoryScale, LinearScale, BarElement, RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend);
applyChartTheme(ChartJS);

const scoreColor = (score) => score >= readinessThresholds.placementReady ? chartTheme.colors.placementReady : score >= readinessThresholds.almostReady ? chartTheme.colors.almostReady : chartTheme.colors.needsImprovement;
const dateLabel = (value) => value ? new Date(value).toLocaleString() : '—';
const durationLabel = (start, end) => {
  if (!start || !end) return '—';
  const minutes = Math.max(0, Math.floor((new Date(end) - new Date(start)) / 60000));
  return `${minutes} min`;
};
const average = (questions, key) => {
  const evaluated = questions.filter((question) => question.status === 'evaluated');
  if (!evaluated.length) return 0;
  return Math.round(evaluated.reduce((sum, question) => sum + (question[key] || 0), 0) / evaluated.length);
};
const hasFragmentedReportText = (value) => Array.isArray(value) && value.length > 1 && value.every((item) => typeof item === 'string' && item.length === 1);

const SessionReview = () => {
  const { sessionId } = useParams();
  const dispatch = useDispatch();
  const { activeSession } = useSelector((state) => state.sessions);
  const { user } = useSelector((state) => state.auth);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState('');
  const isCurrentSession = String(activeSession?._id || '') === sessionId;

  const refresh = useCallback(async () => {
    setLoading(true);
    const result = await dispatch(getSessionById(sessionId));
    if (getSessionById.rejected.match(result)) setError(result.payload || 'Could not load this report.');
    else setError('');
    setLoading(false);
  }, [dispatch, sessionId]);

  useEffect(() => {
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!isCurrentSession) return undefined;
    const pendingEval = activeSession.questions?.some((question) => question.status === 'answered' || question.status === 'evaluation-pending' || (question.status === 'skipped' && !question.isEvaluated));
    if (activeSession.reportStatus !== 'generating' && activeSession.reportStatus !== 'pending' && !pendingEval) return undefined;
    const timer = setInterval(() => dispatch(getSessionById(sessionId)), 4000);
    return () => clearInterval(timer);
  }, [activeSession, dispatch, isCurrentSession, sessionId]);

  const session = isCurrentSession ? activeSession : null;
  const questions = useMemo(() => session?.questions || [], [session?.questions]);
  const report = session?.report;
  const topicAnalysis = Array.isArray(report?.topicAnalysis)
    ? report.topicAnalysis.filter((item) => item && typeof item === 'object')
    : toList(report?.topicAnalysis).map((note) => ({ topic: 'General', level: 'average', note }));
  const focusAreas = toList(report?.focusAreas);
  const studySuggestions = toList(report?.studySuggestions);
  const reportStatus = session?.reportStatus || 'pending';
  const metrics = useMemo(() => ({
    technical: session?.metrics?.avgTechnical ?? average(questions, 'technicalScore'),
    problemSolving: session?.metrics?.avgProblemSolving ?? average(questions, 'problemSolving'),
    communication: session?.metrics?.avgCommunication ?? average(questions, 'communication'),
    confidence: session?.metrics?.avgConfidence ?? average(questions, 'confidenceScore'),
  }), [session, questions]);

  const counts = {
    answered: questions.filter((question) => ['answered', 'evaluation-pending', 'evaluated'].includes(question.status) && question.isSubmitted).length,
    skipped: questions.filter((question) => question.status === 'skipped').length,
    failed: questions.filter((question) => question.status === 'failed').length,
  };
  const barData = useMemo(() => ({
    labels: questions.map((_, index) => `Q${index + 1}`),
    datasets: [{
      data: questions.map((question) => question.status === 'evaluated' ? Math.round(((question.technicalScore || 0) + (question.problemSolving || 0) + (question.communication || 0) + (question.confidenceScore || 0)) / 4) : question.status === 'skipped' || question.status === 'failed' ? 3 : 0),
      backgroundColor: questions.map((question) => question.status === 'skipped' || question.status === 'failed' ? '#64748b' : question.status !== 'evaluated' ? '#475569' : scoreColor((question.technicalScore + question.problemSolving + question.communication + question.confidenceScore) / 4)),
      borderRadius: 9,
      barThickness: 18,
    }],
  }), [questions]);
  const radarData = useMemo(() => ({
    labels: ['Technical', 'Problem solving', 'Communication', 'Confidence'],
    datasets: [{
      data: [metrics.technical, metrics.problemSolving, metrics.communication, metrics.confidence],
      backgroundColor: 'rgba(13, 148, 136, .18)',
      borderColor: chartTheme.colors.teal,
      pointBackgroundColor: chartTheme.colors.teal,
      pointBorderColor: '#0f172a',
      borderWidth: 2,
    }],
  }), [metrics]);

  const onRegenerate = async () => {
    setRegenerating(true);
    setError('');
    try {
      await dispatch(regenerateReport(sessionId)).unwrap();
      await dispatch(getSessionById(sessionId));
    } catch (failure) {
      setError(typeof failure === 'string' ? failure : failure?.message || 'Report regeneration failed.');
    } finally {
      setRegenerating(false);
    }
  };

  if (loading && !session) return <div className="min-h-screen bg-[#050509] flex items-center justify-center text-white/55">Loading interview report…</div>;
  if (!session) return <div className="min-h-screen bg-[#050509] flex items-center justify-center text-white/60">{error || 'Session not found.'}</div>;

  const reportReady = reportStatus === 'ready' && Boolean(report);
  const needsReportRepair = [report?.strengths, report?.weaknesses, report?.focusAreas, report?.studySuggestions].some(hasFragmentedReportText);
  const pendingEvaluation = questions.some((question) => question.status === 'answered' || question.status === 'evaluation-pending' || (question.status === 'skipped' && !question.isEvaluated));
  const score = Math.round(session.overallScore || 0);
  const noAnswers = counts.answered === 0;

  return (
    <main className="report-page min-h-screen bg-[#050509] text-white px-4 sm:px-7 pt-28 pb-20">
      <div className="max-w-6xl mx-auto">
        <div className="print-hide mb-8 flex flex-wrap items-center justify-between gap-4">
          <Link to={user?.role === 'tpo' ? '/tpo' : '/student'} className="text-xs text-white/45 hover:text-teal-200">← Back to {user?.role === 'tpo' ? 'TPO portal' : 'interviews'}</Link>
          <div className="flex gap-3">
            <button onClick={() => window.print()} className="rounded-full border border-white/10 px-4 py-2.5 text-xs font-semibold text-white/70 hover:border-teal-200/40 hover:text-white">Download PDF</button>
            {(reportStatus === 'failed' || needsReportRepair) && <button onClick={onRegenerate} disabled={regenerating} className="rounded-full bg-teal-300 px-4 py-2.5 text-xs font-bold text-[#050509] disabled:opacity-50">{regenerating ? 'Retrying…' : 'Regenerate report'}</button>}
          </div>
        </div>

        {reportStatus === 'generating' || reportStatus === 'pending' ? <div className="mb-7 rounded-2xl border border-indigo-300/15 bg-indigo-300/[0.06] px-5 py-4 text-sm text-indigo-100/75">Your report is being prepared. You can leave this page and return later.</div> : null}
        {needsReportRepair && reportStatus === 'ready' && <div role="status" className="print-hide mb-7 rounded-2xl border border-amber-300/15 bg-amber-300/[0.05] px-5 py-4 text-sm text-amber-100/80">Some report text was saved incompletely. Regenerate this report to restore the full strengths and growth areas.</div>}
        {pendingEvaluation && reportReady && <div className="print-hide mb-7 rounded-2xl border border-amber-300/15 bg-amber-300/[0.05] px-5 py-4 text-xs text-amber-100/70">Some answer evaluations are still pending. The report will refresh when they finish.</div>}
        {reportStatus === 'failed' && <div role="alert" className="mb-7 rounded-2xl border border-rose-300/20 bg-rose-300/[0.06] px-5 py-4 text-sm text-rose-100/80">{error || 'The report could not be generated.'} Use Regenerate report to try again.</div>}
        {error && reportStatus !== 'failed' && <div role="alert" className="print-hide mb-7 rounded-2xl border border-rose-300/20 bg-rose-300/[0.06] px-5 py-4 text-sm text-rose-100/80">{error}</div>}

        <header className="mb-9 border-b border-white/[0.08] pb-7">
          <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-teal-200">Interview performance report</p>
          <h1 className="mt-3 text-3xl sm:text-4xl font-black tracking-tight">{session.jobRole || session.role}</h1>
          <p className="mt-2 text-sm text-white/45">{session.interviewerDesignation || 'Interviewer'} <span className="mx-2 text-white/20">·</span> {session.interviewRound || session.interviewType} <span className="mx-2 text-white/20">·</span> {session.difficulty || session.level}</p>
        </header>

        <section className="mb-12">
          <SectionTitle number="01" title="Performance overview" />
          <div className="grid grid-cols-1 lg:grid-cols-[.8fr_1.2fr] gap-5">
            <article className="report-card flex flex-col items-center justify-center rounded-3xl p-7 text-center">
              <div className="score-ring" style={{ '--score': `${Math.max(0, Math.min(score, 100))}%`, '--score-color': scoreColor(score) }}><div><span className="text-4xl font-black">{score}</span><span className="text-sm text-white/45">%</span></div></div>
              <p className="mt-5 text-[10px] uppercase tracking-[0.2em] text-white/40">Overall score</p>
              {reportReady && <span className="mt-3 rounded-full border border-teal-200/20 bg-teal-200/[0.08] px-3 py-1.5 text-xs font-semibold text-teal-100">{report.readinessLevel}</span>}
              <p className="mt-4 max-w-md text-sm leading-6 text-white/60">{reportReady ? report.overallReason : noAnswers ? 'No answers were scored. Skipped and failed questions do not reduce your score.' : 'Scores are calculated from completed answer evaluations.'}</p>
            </article>

            <article className="report-card rounded-3xl p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3 mb-3"><h3 className="text-sm font-bold">Question scores</h3><span className="text-[10px] text-white/35">Skipped questions appear in grey</span></div>
              {questions.length ? <div className="h-56"><Bar data={barData} options={{ maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (context) => questions[context.dataIndex]?.status === 'skipped' ? 'Not answered' : `${context.raw}%` } } }, scales: { y: { beginAtZero: true, max: 100, grid: { color: chartTheme.grid }, ticks: { color: chartTheme.text } }, x: { grid: { display: false }, ticks: { color: chartTheme.text } } } }} /></div> : <p className="py-16 text-center text-sm text-white/35">No questions in this session.</p>}
              <div className="mt-3 flex flex-wrap gap-2">{questions.map((question, index) => <span key={question._id || index} className={`rounded-full px-2.5 py-1 text-[9px] ${question.status === 'skipped' || question.status === 'failed' ? 'bg-slate-600/30 text-slate-300' : question.status !== 'evaluated' ? 'bg-indigo-300/10 text-indigo-200' : 'bg-white/[0.06] text-white/60'}`}>Q{index + 1}: {question.status === 'skipped' ? 'Not answered' : question.status === 'failed' ? 'Voice failed' : question.status === 'evaluated' ? `${Math.round((question.technicalScore + question.problemSolving + question.communication + question.confidenceScore) / 4)}%` : 'Pending'}</span>)}</div>
            </article>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr] gap-5 mt-5">
            <article className="report-card rounded-3xl p-5 sm:p-7">
              <h3 className="text-sm font-bold mb-4">Skill profile</h3>
              <div className="mx-auto h-64 max-w-md"><Radar data={radarData} options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { r: { min: 0, max: 100, ...chartRadarOptions, ticks: { ...chartRadarOptions.ticks, display: false, stepSize: 25 }, pointLabels: { ...chartRadarOptions.pointLabels, font: { size: 12 } } } } }} /></div>
            </article>
            <article className="report-card rounded-3xl p-5 sm:p-7">
              <h3 className="text-sm font-bold">Topic analysis</h3>
              {reportReady && topicAnalysis.length ? <div className="mt-4 space-y-3">{topicAnalysis.map((item, index) => <div key={`${item.topic}-${index}`} className="rounded-2xl bg-white/[0.035] p-4"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{item.topic}</p><span className={`rounded-full px-2.5 py-1 text-[9px] uppercase tracking-wide ${levelClass(item.level)}`}>{item.level}</span></div><p className="mt-2 text-xs leading-5 text-white/50">{item.note}</p></div>)}</div> : <p className="mt-5 text-sm text-white/40">{reportReady ? 'No topic notes were generated.' : 'Topic notes appear when the report is ready.'}</p>}
            </article>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
            <CountCard label="Answered" count={counts.answered} tone="teal" />
            <CountCard label="Skipped" count={counts.skipped} tone="slate" />
            <CountCard label="Failed" count={counts.failed} tone="rose" />
            <CountCard label="Questions" count={questions.length} tone="indigo" />
          </div>
          <div className="report-card mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 rounded-3xl p-5 sm:p-7">
            <Info label="Role" value={session.jobRole || session.role} /><Info label="Interviewer" value={session.interviewerDesignation || '—'} /><Info label="Round" value={session.interviewRound || session.interviewType} /><Info label="Difficulty" value={session.difficulty || session.level} /><Info label="Date" value={dateLabel(session.createdAt)} /><Info label="Duration" value={durationLabel(session.startTime, session.endTime)} />
          </div>
        </section>

        <section className="mb-12">
          <SectionTitle number="02" title="Question-by-question review" />
          <div className="space-y-3">
            {questions.map((question, index) => <details key={question._id || index} open={index === 0} className="report-card review-question rounded-2xl overflow-hidden">
              <summary className="flex cursor-pointer list-none items-start gap-4 p-5 sm:p-6"><span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-300/10 text-[10px] font-bold text-indigo-100">{String(index + 1).padStart(2, '0')}</span><div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-6">{question.questionText}</p><p className="mt-1 text-[10px] text-white/35">{question.topic || 'General'} · {question.status}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-[9px] ${question.status === 'evaluated' ? 'bg-teal-300/10 text-teal-100' : question.status === 'skipped' || question.status === 'failed' ? 'bg-slate-400/10 text-slate-300' : 'bg-amber-300/10 text-amber-100'}`}>{question.status === 'skipped' ? 'Not answered' : question.status === 'failed' ? 'Failed' : question.status === 'evaluated' ? `${Math.round((question.technicalScore + question.problemSolving + question.communication + question.confidenceScore) / 4)}%` : 'Pending'}</span></summary>
              <div className="review-detail-body border-t border-white/[0.07] p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-4">
                  <div><p className="text-[9px] uppercase tracking-[0.2em] text-white/35">Your answer</p>{renderAnswer(question)}</div>
                  {question.status === 'evaluated' && <div className="rounded-2xl border border-indigo-300/10 bg-indigo-300/[0.04] p-4"><div className="flex items-center justify-between"><p className="text-[9px] uppercase tracking-[0.2em] text-indigo-100/50">Score · reason</p><span className="text-sm font-bold text-teal-100">{Math.round((question.technicalScore + question.problemSolving + question.communication + question.confidenceScore) / 4)}%</span></div><p className="mt-2 text-xs leading-5 text-white/60">{question.reason || question.aiFeedback || 'No reason provided.'}</p><div className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-white/45"><span>Technical {question.technicalScore ?? '—'}</span><span>Problem solving {question.problemSolving ?? '—'}</span><span>Communication {question.communication ?? '—'}</span><span>Confidence {question.confidenceScore ?? '—'}</span></div></div>}
                </div>
                <div className="space-y-4">
                  <div><p className="text-[9px] uppercase tracking-[0.2em] text-teal-100/50">Better version</p>{question.improvedAnswer || question.idealAnswer ? <pre className={`mt-2 whitespace-pre-wrap break-words rounded-2xl bg-[#070a10] p-4 text-xs leading-5 text-white/75 ${question.questionType === 'coding' ? 'font-mono' : 'font-sans'}`}>{question.improvedAnswer || question.idealAnswer}</pre> : <p className="mt-2 rounded-xl bg-white/[0.03] p-4 text-xs text-white/35">The improved answer will appear when evaluation is ready.</p>}</div>
                  {question.recommendation && <div className="rounded-2xl border border-teal-300/10 bg-teal-300/[0.04] p-4"><p className="text-[9px] uppercase tracking-[0.2em] text-teal-100/50">AI recommendation</p><p className="mt-2 text-xs leading-5 text-white/65">{question.recommendation}</p></div>}
                </div>
              </div>
            </details>)}
          </div>
        </section>

        <section>
          <SectionTitle number="03" title="Final verdict" />
          {reportReady ? <div className="report-card rounded-3xl p-6 sm:p-8">
            <p className="whitespace-pre-line text-sm leading-7 text-white/75">{report.verdict || report.overallReason}</p>
            <div className="mt-7 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div><p className="text-[10px] uppercase tracking-[0.2em] text-teal-100/55">Top focus areas</p><ol className="mt-3 space-y-2">{focusAreas.slice(0, 3).map((item, index) => <li key={`${index}-${item}`} className="flex gap-3 text-sm text-white/70"><span className="text-teal-200">0{index + 1}</span>{item}</li>)}</ol></div>
              <div><p className="text-[10px] uppercase tracking-[0.2em] text-indigo-100/55">Study suggestions</p><ul className="mt-3 space-y-2">{studySuggestions.map((item, index) => <li key={`${index}-${item}`} className="flex gap-2 text-sm text-white/65"><span className="text-indigo-200">•</span>{item}</li>)}</ul></div>
            </div>
          </div> : <div className="report-card rounded-3xl p-7 text-sm text-white/50">{reportStatus === 'failed' ? 'A final verdict is unavailable until the report is regenerated.' : 'The final verdict will appear here when report generation completes.'}</div>}
        </section>
      </div>
    </main>
  );
};

const levelClass = (level) => ({ strong: 'bg-emerald-300/10 text-emerald-100', average: 'bg-amber-300/10 text-amber-100', weak: 'bg-rose-300/10 text-rose-100', 'not-attempted': 'bg-slate-300/10 text-slate-300' }[level] || 'bg-white/10 text-white/50');
const SectionTitle = ({ number, title }) => <div className="mb-5 flex items-center gap-3"><span className="text-[10px] font-bold tracking-[0.16em] text-teal-200">{number}</span><h2 className="text-xl sm:text-2xl font-bold tracking-tight">{title}</h2><span className="h-px flex-1 bg-white/[0.08]" /></div>;
const CountCard = ({ label, count, tone }) => <div className="report-card rounded-2xl p-4"><p className="text-[9px] uppercase tracking-[0.17em] text-white/35">{label}</p><p className={`mt-2 text-2xl font-black ${tone === 'teal' ? 'text-teal-100' : tone === 'rose' ? 'text-rose-200' : tone === 'indigo' ? 'text-indigo-100' : 'text-white/70'}`}>{count}</p></div>;
const Info = ({ label, value }) => <div><p className="text-[9px] uppercase tracking-[0.17em] text-white/35">{label}</p><p className="mt-1 text-xs font-medium text-white/75">{value || '—'}</p></div>;

const renderAnswer = (question) => {
  const pieces = [];
  if (question.status === 'skipped' || (!question.userAnswerText && !question.typedAnswer && !question.userSubmittedCode)) return <p className="mt-2 rounded-xl bg-white/[0.035] p-4 text-xs italic text-white/45">Not answered</p>;
  if (question.userAnswerText) pieces.push(<p key="voice" className="mt-2 rounded-xl bg-white/[0.035] p-4 text-xs leading-5 text-white/70">Voice transcript: {question.userAnswerText}</p>);
  if (question.typedAnswer) pieces.push(<p key="text" className="mt-2 rounded-xl bg-white/[0.035] p-4 text-xs leading-5 text-white/70">{question.typedAnswer}</p>);
  if (question.userSubmittedCode) pieces.push(<pre key="code" className="mt-2 overflow-x-auto rounded-xl bg-[#070a10] p-4 text-xs text-teal-100/75 font-mono">{question.userSubmittedCode}</pre>);
  return <>{pieces}</>;
};

export default SessionReview;
