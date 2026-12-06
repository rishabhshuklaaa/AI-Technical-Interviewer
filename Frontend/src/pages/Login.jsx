import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { departments } from '../config/interviewOptions';
import { login, register, reset, tpoLogin } from '../features/auth/authSlice';

const Login = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isLoading, isError, isSuccess, message } = useSelector((state) => state.auth);
  const [accountType, setAccountType] = useState('student');
  const [activeTab, setActiveTab] = useState(location.pathname === '/register' ? 'signup' : 'signin');
  const [formData, setFormData] = useState({
    name: '', email: '', password: '', department: '', rollNumber: '', year: '',
  });
  const isSignup = accountType === 'student' && activeTab === 'signup';

  useEffect(() => {
    setActiveTab(location.pathname === '/register' ? 'signup' : 'signin');
  }, [location.pathname]);

  useEffect(() => {
    if (isError) {
      toast.error(message);
      dispatch(reset());
    }
    if (isSuccess || user) {
      if (user) navigate(user.role === 'tpo' ? '/tpo' : '/student', { replace: true });
      dispatch(reset());
    }
  }, [user, isError, isSuccess, message, navigate, dispatch]);

  const onChange = (event) => setFormData((current) => ({ ...current, [event.target.name]: event.target.value }));
  const selectAccountType = (type) => {
    setAccountType(type);
    if (type === 'tpo') {
      setActiveTab('signin');
      navigate('/login', { replace: true });
    }
  };
  const selectTab = (tab) => {
    setActiveTab(tab);
    navigate(tab === 'signup' ? '/register' : '/login', { replace: true });
  };
  const onSubmit = (event) => {
    event.preventDefault();
    const credentials = accountType === 'student'
      ? { email: formData.email, password: formData.password }
      : { email: formData.email, password: formData.password };

    if (isSignup) {
      dispatch(register({
        ...credentials,
        name: formData.name,
        department: formData.department,
        rollNumber: formData.rollNumber,
        year: Number(formData.year),
      }));
    } else if (accountType === 'tpo') {
      dispatch(tpoLogin(credentials));
    } else {
      dispatch(login(credentials));
    }
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex items-center justify-center px-5 pt-24 pb-12">
      <div className="w-full max-w-lg rounded-3xl bg-[#111622] border border-slate-800 shadow-2xl p-7 sm:p-10">
        <div className="text-center mb-8">
          <p className="text-indigo-400 text-xs font-bold uppercase tracking-[0.25em]">AI Interview Coach</p>
          <h1 className="text-3xl sm:text-4xl font-black mt-3">{isSignup ? 'Create student account' : 'Welcome back'}</h1>
          <p className="text-slate-400 text-sm mt-2">{accountType === 'tpo' ? 'TPO portal sign in' : 'Practice real interviews and improve your answers.'}</p>
        </div>

        <div className="grid grid-cols-2 p-1 bg-[#090d16] border border-slate-800 rounded-xl mb-6" role="tablist" aria-label="Account type">
          {['student', 'tpo'].map((type) => <button key={type} type="button" role="tab" aria-selected={accountType === type} onClick={() => selectAccountType(type)} className={`rounded-lg py-2.5 text-sm font-bold capitalize transition-colors ${accountType === type ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}>{type === 'tpo' ? 'TPO' : 'Student'}</button>)}
        </div>

        {accountType === 'student' && <div className="grid grid-cols-2 border-b border-slate-800 mb-6">
          <button type="button" onClick={() => selectTab('signin')} className={`py-3 text-sm font-semibold ${activeTab === 'signin' ? 'text-indigo-400 border-b-2 border-indigo-400' : 'text-slate-500'}`}>Sign In</button>
          <button type="button" onClick={() => selectTab('signup')} className={`py-3 text-sm font-semibold ${activeTab === 'signup' ? 'text-indigo-400 border-b-2 border-indigo-400' : 'text-slate-500'}`}>Sign Up</button>
        </div>}

        <form onSubmit={onSubmit} className="space-y-4">
          {isSignup && <Field label="Full name"><input required name="name" value={formData.name} onChange={onChange} autoComplete="name" className={inputClass} /></Field>}
          <Field label="Email"><input required type="email" name="email" value={formData.email} onChange={onChange} autoComplete="email" className={inputClass} /></Field>
          <Field label="Password"><input required type="password" name="password" value={formData.password} onChange={onChange} autoComplete={isSignup ? 'new-password' : 'current-password'} className={inputClass} /></Field>
          {isSignup && <>
            <Field label="Department"><select required name="department" value={formData.department} onChange={onChange} className={inputClass}><option value="">Choose department</option>{departments.map((department) => <option key={department} value={department} className="bg-slate-900">{department}</option>)}</select></Field>
            <Field label="Roll number"><input required name="rollNumber" value={formData.rollNumber} onChange={onChange} className={inputClass} /></Field>
            <Field label="Year"><select required name="year" value={formData.year} onChange={onChange} className={inputClass}><option value="">Choose year</option>{[1, 2, 3, 4, 5, 6].map((year) => <option key={year} value={year} className="bg-slate-900">Year {year}</option>)}</select></Field>
          </>}
          <button disabled={isLoading} className="w-full rounded-xl bg-indigo-600 hover:bg-indigo-500 py-3.5 font-bold transition-colors disabled:opacity-50">{isLoading ? 'Please wait…' : isSignup ? 'Create Student Account' : accountType === 'tpo' ? 'Sign In to TPO Portal' : 'Sign In'}</button>
        </form>
      </div>
    </div>
  );
};

const inputClass = 'w-full mt-2 px-4 py-3 bg-[#090d16] border border-slate-800 rounded-xl text-sm text-white outline-none focus:border-indigo-500';
const Field = ({ label, children }) => <label className="block text-xs text-slate-400 font-semibold">{label}{children}</label>;

export default Login;
