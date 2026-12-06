import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { academicYears, departments } from '../config/interviewOptions';
import { login, register, reset, tpoLogin } from '../features/auth/authSlice';

const features = [
  { icon: 'path', title: 'Shape your interview', text: 'Choose your department, job category, role, and interviewer: HR Manager, Tech Lead, CTO, and more.' },
  { icon: 'voice', title: 'Practice by voice', text: 'Answer aloud in realistic mock interviews with a speaking AI interviewer.' },
  { icon: 'score', title: 'Understand your skills', text: 'Review technical, problem solving, communication, and confidence scores.' },
  { icon: 'track', title: 'Track readiness', text: 'See where you are improving and what to work on before placements.' },
];

const benefits = [
  'Build confidence before the real interview',
  'Find skill gaps early, while there is time to improve',
  'Practice with different interviewer designations',
  'Track your improvement over time',
];

const Login = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading, isError, isSuccess, message } = useSelector((state) => state.auth);
  const [accountType, setAccountType] = useState('student');
  const [activeTab, setActiveTab] = useState(location.pathname === '/register' ? 'signup' : 'signin');
  const [showPassword, setShowPassword] = useState(false);
  const [clientError, setClientError] = useState('');
  const [formData, setFormData] = useState({
    name: '', email: '', password: '', department: '', rollNumber: '', year: '', cgpa: '',
  });
  const isSignup = accountType === 'student' && activeTab === 'signup';

  useEffect(() => {
    setActiveTab(location.pathname === '/register' ? 'signup' : 'signin');
  }, [location.pathname]);

  useEffect(() => {
    if ((isSuccess || user) && user) {
      navigate(user.role === 'tpo' ? '/tpo' : '/student', { replace: true });
      dispatch(reset());
    }
  }, [user, isSuccess, navigate, dispatch]);

  const onChange = (event) => {
    setClientError('');
    if (isError) dispatch(reset());
    setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  };

  const selectAccountType = (type) => {
    if (isLoading) return;
    dispatch(reset());
    setClientError('');
    setAccountType(type);
    setShowPassword(false);
    if (type === 'tpo') {
      setActiveTab('signin');
      navigate('/login', { replace: true });
    }
  };

  const selectTab = (tab) => {
    if (isLoading) return;
    dispatch(reset());
    setClientError('');
    setShowPassword(false);
    setActiveTab(tab);
    navigate(tab === 'signup' ? '/register' : '/login', { replace: true });
  };

  const onSubmit = (event) => {
    event.preventDefault();
    setClientError('');
    if (isSignup && (!academicYears.includes(Number(formData.year)) || !departments.includes(formData.department))) {
      setClientError('Choose a valid department and Year 1–4.');
      return;
    }
    if (isSignup && formData.cgpa !== '' && (Number(formData.cgpa) < 0 || Number(formData.cgpa) > 10)) {
      setClientError('CGPA must be between 0 and 10.');
      return;
    }

    const credentials = { email: formData.email.trim(), password: formData.password };
    if (isSignup) {
      dispatch(register({
        ...credentials,
        name: formData.name.trim(),
        department: formData.department,
        rollNumber: formData.rollNumber.trim(),
        year: Number(formData.year),
        ...(formData.cgpa === '' ? {} : { cgpa: Number(formData.cgpa) }),
      }));
    } else if (accountType === 'tpo') {
      dispatch(tpoLogin(credentials));
    } else {
      dispatch(login(credentials));
    }
  };

  const visibleError = clientError || (isError ? message : '');

  return (
    <main className="auth-shell min-h-screen lg:h-screen lg:overflow-hidden bg-[#050509] text-white lg:grid lg:grid-cols-2">
      <section className="auth-showcase relative isolate overflow-hidden px-6 py-9 sm:px-10 lg:px-12 xl:px-16 lg:py-10 flex flex-col justify-center lg:overflow-y-auto">
        <div className="auth-glow auth-glow-one" />
        <div className="auth-glow auth-glow-two" />
        <div className="relative z-10 max-w-2xl mx-auto w-full">
          <div className="flex items-center gap-3 mb-8 lg:mb-10">
            <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-teal-400 flex items-center justify-center shadow-lg shadow-teal-500/20">
              <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5l-5 5v-5Z" /></svg>
            </div>
            <div className="text-sm font-black uppercase tracking-[0.16em]">AI <span className="text-teal-300">Interviewer</span></div>
          </div>

          <p className="text-[11px] uppercase tracking-[0.28em] font-bold text-teal-300 mb-3">Practice with purpose</p>
          <h1 className="text-4xl sm:text-5xl xl:text-6xl font-black tracking-[-0.04em] leading-[1.04] max-w-2xl">
            Practice interviews that feel real. <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-300 to-indigo-300">Get placement-ready.</span>
          </h1>
          <p className="mt-5 text-sm sm:text-base leading-7 text-slate-300/80 max-w-xl">
            An AI interviewer speaks questions aloud. You answer by voice, then get detailed feedback to help you improve.
          </p>

          <div className="hidden lg:block mt-8">
            <p className="text-[10px] uppercase tracking-[0.24em] font-black text-white/45 mb-3">What you can do</p>
            <div className="grid grid-cols-2 gap-3">
              {features.map((feature) => <FeatureCard key={feature.title} {...feature} />)}
            </div>
          </div>

          <div className="hidden lg:grid grid-cols-[1.1fr_.9fr] gap-6 mt-7">
            <div>
              <p className="text-[10px] uppercase tracking-[0.24em] font-black text-white/45 mb-3">Why prepare here</p>
              <ul className="space-y-2.5">
                {benefits.map((benefit) => <li key={benefit} className="flex gap-2.5 text-xs leading-5 text-slate-300/75"><span className="text-teal-300">✓</span><span>{benefit}</span></li>)}
              </ul>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4 self-end">
              <p className="text-[9px] uppercase tracking-[0.2em] text-teal-300 font-bold">How it works</p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['01', 'Choose your interview'], ['02', 'Answer by voice'], ['03', 'Get your readiness report']].map(([number, label]) => <div key={number}><span className="text-xs font-black text-indigo-300">{number}</span><p className="mt-1 text-[10px] leading-4 text-white/65">{label}</p></div>)}
              </div>
            </div>
          </div>

          <div className="hidden lg:flex mt-6 rounded-2xl border border-white/10 bg-[#0b101b]/75 backdrop-blur-md p-4 items-center gap-4 max-w-xl">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-indigo-400/10 text-indigo-200 flex items-center justify-center"><svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 18v3m-4 0h8M8 14a6 6 0 1 1 8 0c-1 .8-1.5 1.5-1.5 2.5h-5C9.5 15.5 9 14.8 8 14Z" /></svg></div>
            <div className="min-w-0"><p className="text-[9px] uppercase tracking-[0.2em] text-white/40">Interviewer preview</p><p className="text-xs text-white/80 mt-1">“Tell me about a project you’re proud of.”</p></div>
            <div className="ml-auto flex h-7 items-center gap-1" aria-label="Audio waveform"><i className="wave-bar"/><i className="wave-bar wave-bar-tall"/><i className="wave-bar wave-bar-mid"/><i className="wave-bar"/><i className="wave-bar wave-bar-tall"/></div>
          </div>
        </div>
      </section>

      <section className="auth-panel relative flex items-center justify-center px-5 py-8 sm:px-10 lg:px-12 xl:px-16 lg:overflow-y-auto">
        <div className="w-full max-w-md">
          <div className="relative grid grid-cols-2 rounded-2xl bg-[#0b101b] border border-white/10 p-1.5 mb-7" aria-label="Choose account type">
            <span className={`auth-segment-pill ${accountType === 'tpo' ? 'auth-segment-tpo' : ''}`} />
            <button type="button" disabled={isLoading} aria-pressed={accountType === 'student'} onClick={() => selectAccountType('student')} className={`relative z-10 rounded-xl py-3 text-sm font-bold transition-colors ${accountType === 'student' ? 'text-white' : 'text-white/45'}`}>Student</button>
            <button type="button" disabled={isLoading} aria-pressed={accountType === 'tpo'} onClick={() => selectAccountType('tpo')} className={`relative z-10 rounded-xl py-3 text-sm font-bold transition-colors ${accountType === 'tpo' ? 'text-white' : 'text-white/45'}`}>TPO</button>
          </div>

          <div className="mb-8">
            <p className="text-xs uppercase tracking-[0.22em] text-white/40 font-bold">Your next step</p>
            <h2 className="text-2xl sm:text-3xl font-black mt-2">{isSignup ? 'Create your student account' : accountType === 'tpo' ? 'TPO sign in' : 'Welcome back'}</h2>
            <p className="text-sm text-slate-400 mt-2">{accountType === 'tpo' ? 'Sign in to the placement portal.' : 'Sign in or create an account to start practicing.'}</p>
          </div>

          {accountType === 'student' ? <div className="grid grid-cols-2 border-b border-white/10 mb-6">
            <button type="button" disabled={isLoading} onClick={() => selectTab('signin')} className={`py-3 text-sm font-semibold transition-colors ${activeTab === 'signin' ? 'text-teal-300 border-b-2 border-teal-300' : 'text-white/45 hover:text-white/75'}`}>Sign In</button>
            <button type="button" disabled={isLoading} onClick={() => selectTab('signup')} className={`py-3 text-sm font-semibold transition-colors ${activeTab === 'signup' ? 'text-teal-300 border-b-2 border-teal-300' : 'text-white/45 hover:text-white/75'}`}>Sign Up</button>
          </div> : <div className="mb-6 rounded-xl border border-indigo-300/10 bg-indigo-300/[0.05] px-4 py-3 text-xs text-indigo-100/65">TPO accounts are created by the administrator.</div>}

          <div key={`${accountType}-${activeTab}`} className="auth-form-enter">
            <form onSubmit={onSubmit} className="space-y-4">
              {isSignup && <Field label="Name"><input required minLength={2} name="name" value={formData.name} onChange={onChange} autoComplete="name" className={inputClass} placeholder="Your full name" /></Field>}
              <Field label="Email"><input required type="email" name="email" value={formData.email} onChange={onChange} autoComplete="email" className={inputClass} placeholder="you@example.com" /></Field>
              <Field label="Password"><div className="relative mt-2"><input required minLength={isSignup ? 8 : undefined} type={showPassword ? 'text' : 'password'} name="password" value={formData.password} onChange={onChange} autoComplete={isSignup ? 'new-password' : 'current-password'} className={`${inputClass} pr-12`} placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'} /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-teal-300"><PasswordIcon visible={showPassword} /></button></div></Field>
              {isSignup && <>
                <Field label="Department"><select required name="department" value={formData.department} onChange={onChange} className={inputClass}><option value="">Choose your department</option>{departments.map((department) => <option key={department} value={department} className="bg-slate-900">{department}</option>)}</select></Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Field label="Roll number"><input required name="rollNumber" value={formData.rollNumber} onChange={onChange} className={inputClass} placeholder="Your roll number" /></Field>
                  <Field label="Year"><select required name="year" value={formData.year} onChange={onChange} className={inputClass}><option value="">Select year</option>{academicYears.map((year) => <option key={year} value={year} className="bg-slate-900">Year {year}</option>)}</select></Field>
                </div>
                <Field label="CGPA (optional)"><input type="number" min="0" max="10" step="0.01" name="cgpa" value={formData.cgpa} onChange={onChange} className={inputClass} placeholder="e.g. 8.5" /></Field>
              </>}

              {visibleError && <div role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/[0.08] px-4 py-3 text-sm text-rose-200">{visibleError}</div>}
              <button disabled={isLoading} className="w-full rounded-xl bg-gradient-to-r from-teal-400 to-indigo-500 hover:brightness-110 py-3.5 font-bold text-[#050509] transition-all disabled:cursor-wait disabled:opacity-60">
                {isLoading ? <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded-full border-2 border-black/30 border-t-black animate-spin" />{isSignup ? 'Creating account…' : 'Signing in…'}</span> : isSignup ? 'Create student account' : accountType === 'tpo' ? 'Sign in to TPO portal' : 'Sign in'}
              </button>
            </form>
          </div>
          {accountType === 'student' && <p className="text-center text-xs text-white/35 mt-6">Your details help tailor interview practice to your goals.</p>}
        </div>
      </section>
    </main>
  );
};

const inputClass = 'w-full mt-2 px-4 py-3 bg-[#090d16] border border-white/10 rounded-xl text-sm text-white outline-none placeholder:text-white/25 focus:border-teal-400/70 transition-colors';
const Field = ({ label, children }) => <label className="block text-[11px] text-white/55 font-semibold tracking-wide">{label}{children}</label>;

const FeatureCard = ({ icon, title, text }) => <article className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 min-h-[112px]">
  <div className="h-8 w-8 rounded-lg bg-teal-300/10 text-teal-200 flex items-center justify-center mb-3"><FeatureIcon name={icon} /></div>
  <h3 className="text-xs font-bold text-white/90">{title}</h3><p className="text-[10px] text-white/48 leading-4 mt-1">{text}</p>
</article>;

const FeatureIcon = ({ name }) => {
  const paths = {
    path: 'M4 5h6v6H4zM14 13h6v6h-6zM10 8h3a3 3 0 0 1 3 3v2M7 11v4a3 3 0 0 0 3 3h4',
    voice: 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8',
    score: 'M4 19V5m0 14h17M7 15l4-4 3 2 6-7M16 6h4v4',
    track: 'M4 19V5m0 14h17M7 15l3-3 3 2 5-6M15 8h3v3',
  };
  return <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
};

const PasswordIcon = ({ visible }) => <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{visible ? <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="3" /></> : <><path d="m3 3 18 18M10.6 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a15 15 0 0 1-3.2 3.8M6.2 6.3C3.5 8 2 12 2 12s3.5 6 10 6c1 0 1.9-.1 2.8-.4" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>}</svg>;

export default Login;
