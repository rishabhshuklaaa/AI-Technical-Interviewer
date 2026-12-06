import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import SessionCard from '../components/SessionCard';
import { createSession, deleteSession, getSessions, reset } from '../features/sessions/sessionSlice';
import { departments, jobCategories, jobRolesByCategory, interviewerDesignations, interviewTypes, difficulties } from '../config/interviewOptions';

const steps = [
  { key: 'department', title: 'Department', options: departments },
  { key: 'jobCategory', title: 'Job Category', options: jobCategories },
  { key: 'jobRole', title: 'Job Role' },
  { key: 'interviewerDesignation', title: 'Interviewer Designation', options: interviewerDesignations },
  { key: 'interviewRound', title: 'Interview Type', options: interviewTypes },
  { key: 'difficulty', title: 'Difficulty', options: difficulties },
];

const Dashboard = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const { sessions, isLoading, isGenerating, isError, message } = useSelector((state) => state.sessions);
  const [step, setStep] = useState(0);
  const [formData, setFormData] = useState({
    department: user?.department || departments[0],
    jobCategory: jobCategories[0],
    jobRole: jobRolesByCategory[jobCategories[0]][0],
    interviewerDesignation: interviewerDesignations[3],
    interviewRound: interviewTypes[0],
    difficulty: difficulties[0],
    count: 5,
  });

  const options = useMemo(() => step === 2 ? jobRolesByCategory[formData.jobCategory] : steps[step]?.options, [step, formData.jobCategory]);

  useEffect(() => { dispatch(getSessions()); }, [dispatch]);
  useEffect(() => {
    if (isError && message) {
      toast.error(message);
      dispatch(reset());
    }
  }, [isError, message, dispatch]);

  const choose = (value) => {
    if (step === 1) {
      setFormData((current) => ({ ...current, jobCategory: value, jobRole: jobRolesByCategory[value][0] }));
    } else {
      setFormData((current) => ({ ...current, [steps[step].key]: value }));
    }
  };
  const start = async () => {
    const result = await dispatch(createSession(formData));
    if (createSession.fulfilled.match(result)) toast.success('Session created. Preparing your questions…');
  };
  const viewSession = (session) => {
    if (session.status === 'completed') navigate(`/review/${session._id}`);
    else if (session.status === 'finalizing') navigate(`/review/${session._id}`);
    else if (session.status === 'in-progress') navigate(`/interview/${session._id}`);
    else if (session.status === 'failed') navigate(`/interview/${session._id}`);
    else toast.info('AI is preparing your session…');
  };
  const handleDelete = (event, sessionId) => {
    event.stopPropagation();
    if (window.confirm('This removes the report from your dashboard only. Your TPO may still see it.')) dispatch(deleteSession(sessionId));
  };

  return (
    <div className="min-h-screen bg-[#050509] text-white pt-32 pb-16 px-5">
      <div className="max-w-6xl mx-auto space-y-12">
        <header>
          <p className="text-teal-400 text-xs uppercase tracking-[0.2em] font-bold">Student hub</p>
          <h1 className="text-4xl sm:text-5xl font-black mt-3">Welcome, {user?.name?.split(' ')[0]}</h1>
          <p className="text-white/60 mt-3">Build an interview that matches the role you want.</p>
        </header>

        <section className="rounded-3xl border border-white/10 bg-white/5 p-6 sm:p-10 space-y-8">
          <div className="flex items-center justify-between gap-4">
            <div><p className="text-xs text-teal-400 uppercase tracking-widest">Step {step + 1} of 8</p><h2 className="text-2xl font-bold mt-2">{step < 6 ? steps[step].title : step === 6 ? 'Number of questions' : 'Review and start'}</h2></div>
            <span className="text-white/50 text-sm">{Math.round(((step + 1) / 8) * 100)}%</span>
          </div>
          <div className="h-2 bg-white/10 rounded-full overflow-hidden"><div className="h-full bg-teal-400 transition-all" style={{ width: `${((step + 1) / 8) * 100}%` }} /></div>

          {step < 6 && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {options.map((option) => <button key={option} onClick={() => choose(option)} className={`text-left p-4 rounded-xl border transition-colors ${formData[steps[step].key] === option ? 'border-teal-400 bg-teal-400/10 text-white' : 'border-white/10 bg-black/20 text-white/70 hover:border-white/30'}`}>{option}</button>)}
          </div>}

          {step === 6 && <div className="space-y-5"><input className="w-full accent-teal-400" type="range" min="3" max="15" value={formData.count} onChange={(event) => setFormData((current) => ({ ...current, count: Number(event.target.value) }))} /><p className="text-center text-3xl font-black">{formData.count} questions</p><div className="flex justify-between text-xs text-white/40"><span>3</span><span>15</span></div></div>}

          {step === 7 && <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">{[
            ['Department', formData.department], ['Job Category', formData.jobCategory], ['Job Role', formData.jobRole],
            ['Interviewer Designation', formData.interviewerDesignation], ['Interview Type', formData.interviewRound],
            ['Difficulty', formData.difficulty], ['Number of questions', formData.count],
          ].map(([label, value]) => <div key={label} className="rounded-xl bg-black/20 p-4"><dt className="text-xs uppercase tracking-widest text-white/40">{label}</dt><dd className="mt-2 font-semibold">{value}</dd></div>)}</dl>}

          <div className="flex justify-between gap-4 pt-2">
            <button disabled={step === 0 || isGenerating} onClick={() => setStep((current) => current - 1)} className="px-6 py-3 rounded-full border border-white/15 text-white/70 disabled:opacity-30">Back</button>
            {step < 7 ? <button onClick={() => setStep((current) => current + 1)} className="px-7 py-3 rounded-full bg-white text-black font-bold">Next</button> : <button disabled={isGenerating} onClick={start} className="px-7 py-3 rounded-full bg-teal-400 text-black font-bold disabled:opacity-50">{isGenerating ? 'Preparing…' : 'Start interview'}</button>}
          </div>
        </section>

        <section className="space-y-5">
          <h2 className="text-xl font-bold">Previous sessions</h2>
          {isLoading && sessions.length === 0 ? <p className="text-white/50">Loading sessions…</p> : sessions.length === 0 ? <p className="rounded-2xl border border-white/10 p-8 text-white/50">Your interview sessions will appear here.</p> : <div className="grid gap-4">{sessions.map((session) => <SessionCard key={session._id} session={session} onClick={viewSession} onDelete={handleDelete} />)}</div>}
        </section>
      </div>
    </div>
  );
};

export default Dashboard;
