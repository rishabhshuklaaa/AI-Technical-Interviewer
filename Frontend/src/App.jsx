import React , { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import useSocket from './hooks/useSocket';
import { ToastContainer } from 'react-toastify';
import Header from './components/Header';
import Login from './pages/Login';
import ProtectedRoute from './components/ProtectedRoute';
import RoleRoute from './components/RoleRoute';
import Dashboard from './pages/Dashboard';
import Profile from './pages/Profile';
import InterviewRunner from './pages/InterviewRunner';
import SessionReview from './pages/SessionReview';
import NotFound from './pages/NotFound';
import StudentProfile from './pages/StudentProfile';
import TpoDashboard from './pages/TpoDashboard';
import TpoStudentDetail from './pages/TpoStudentDetail';
import { useSelector } from 'react-redux';

const App = () => {
  useSocket();
  const { user } = useSelector((state) => state.auth);
  const location = useLocation();
  const showHeader = location.pathname !== '/login' && location.pathname !== '/register';

  // 2. Wake-up Logic implement karo
  useEffect(() => {
    const wakeUp = async () => {
      const backendUrl = "https://ai-interviewer-backend-ptp0.onrender.com/";
      const aiServiceUrl = "https://ai-technical-interviewer-services.onrender.com/";
      
      try {
        console.log("Initiating background wake-up for Render services...");
        // 'no-cors' use kar rahe hain taaki opaque response mile aur error na aaye
        await Promise.all([
          fetch(backendUrl, { mode: 'no-cors' }),
          fetch(aiServiceUrl, { mode: 'no-cors' })
        ]);
      } catch (err) {
        console.log("Ping sent, services spinning up...");
      }
    };

    wakeUp();
  }, []);
  return (
    <div className='app-shell min-h-screen bg-[#050509] w-full overflow-x-hidden'>
      {showHeader && <Header />}
      <main className='app-main w-full'>
        <Routes>
          <Route path='/login' element={<Login />} />
          <Route path='/register' element={<Login />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/review/:sessionId" element={<SessionReview />} />
            <Route element={<RoleRoute role="student" />}>
              <Route path='/' element={<Navigate to={user?.profileCompleted ? "/student" : "/student/profile"} replace />} />
              <Route path='/student' element={user?.profileCompleted ? <Dashboard /> : <Navigate to="/student/profile" replace />} />
              <Route path='/student/profile' element={<StudentProfile />} />
              <Route path='/profile' element={<Profile />} />
              <Route path='/interview/:sessionId' element={<InterviewRunner />} />
            </Route>
            <Route element={<RoleRoute role="tpo" />}>
              <Route path='/tpo' element={<TpoDashboard />} />
              <Route path='/tpo/students/:id' element={<TpoStudentDetail />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>

      </main>
      <ToastContainer position='top-right' autoClose={3000}/>

    </div>
  )
}

export default App
