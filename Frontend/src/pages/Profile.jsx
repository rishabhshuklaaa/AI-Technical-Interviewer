import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { academicYears, departments } from '../config/interviewOptions';
import { updateProfile, reset } from '../features/auth/authSlice';

const Profile = ({ required = false, yearOptions = academicYears }) => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user, isSuccess, isError, message, isProfileLoading } = useSelector((state) => state.auth);
  const [formData, setFormData] = useState({
    department: user?.department || '',
    rollNumber: user?.rollNumber || '',
    year: user?.year || '',
    cgpa: user?.cgpa ?? '',
  });

  useEffect(() => {
    if (isError) {
      toast.error(message);
      dispatch(reset());
    }
    if (isSuccess) {
      toast.success('Student profile saved');
      dispatch(reset());
      navigate(user?.role === 'tpo' ? '/tpo' : '/student');
    }
  }, [isError, isSuccess, message, dispatch, navigate, user?.role]);

  const handleChange = (event) => setFormData((previous) => ({ ...previous, [event.target.name]: event.target.value }));
  const handleSubmit = (event) => {
    event.preventDefault();
    dispatch(updateProfile({ ...formData, year: Number(formData.year), cgpa: formData.cgpa === '' ? '' : Number(formData.cgpa) }));
  };

  return (
    <div className="min-h-screen bg-[#050509] text-white flex items-center justify-center pt-28 pb-16 px-5">
      <form onSubmit={handleSubmit} className="w-full max-w-xl rounded-3xl border border-white/10 bg-white/5 p-8 sm:p-10 space-y-6">
        <div>
          <p className="text-teal-400 uppercase tracking-[0.2em] text-xs font-bold">Student profile</p>
          <h1 className="text-3xl font-black mt-2">{required ? 'Complete your profile' : 'Profile details'}</h1>
          {required && <p className="text-white/60 mt-2">Add these details before starting your first interview.</p>}
        </div>
        <Field label="Department">
          <select required name="department" value={formData.department} onChange={handleChange} className={inputClass}>
            <option value="">Choose department</option>
            {departments.map((item) => <option key={item} value={item} className="bg-slate-900">{item}</option>)}
          </select>
        </Field>
        <Field label="Roll number">
          <input required name="rollNumber" value={formData.rollNumber} onChange={handleChange} className={inputClass} />
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <Field label="Year">
            <select required name="year" value={formData.year} onChange={handleChange} className={inputClass}>
              <option value="">Choose year</option>
              {yearOptions.map((year) => <option key={year} value={year} className="bg-slate-900">Year {year}</option>)}
            </select>
          </Field>
          <Field label="CGPA (optional)">
            <input type="number" min="0" max="10" step="0.01" name="cgpa" value={formData.cgpa} onChange={handleChange} className={inputClass} />
          </Field>
        </div>
        <button disabled={isProfileLoading} className="w-full rounded-full bg-white text-black py-4 font-bold disabled:opacity-50">
          {isProfileLoading ? 'Saving…' : 'Save profile'}
        </button>
      </form>
    </div>
  );
};

const inputClass = 'w-full bg-white/5 border border-white/10 rounded-xl p-3 text-white outline-none focus:border-teal-400';
const Field = ({ label, children }) => <label className="block space-y-2 text-xs text-white/50 uppercase tracking-widest">{label}{children}</label>;

export default Profile;
