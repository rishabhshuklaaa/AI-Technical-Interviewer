import { useState } from "react"
import { Link, useNavigate, useLocation } from "react-router-dom"
import { useSelector, useDispatch } from "react-redux"
import { logout, reset } from "../features/auth/authSlice"

const Header = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const location = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { user } = useSelector((state) => state.auth);
  const homePath = user?.role === 'tpo' ? '/tpo' : '/student';
  const onLogout = () => {
    dispatch(logout());
    dispatch(reset());
    navigate("/login");
  }
  const isActive = (path) => location.pathname === path;

  const navLink = (path, label, icon) => <Link to={path} onClick={() => setIsMenuOpen(false)} className={`app-nav-link ${isActive(path) ? 'is-active' : ''}`}><span className="app-nav-icon" aria-hidden="true">{icon}</span><span>{label}</span></Link>;

  return (
    <header className="app-sidebar print-hide">
      <Link to={homePath} className="app-brand">
        <span className="app-brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5l-5 5v-5z" /></svg></span>
        <span><strong>AI Interviewer</strong><small>Placement workspace</small></span>
      </Link>
      <button type="button" className="app-mobile-toggle" aria-label={isMenuOpen ? 'Close navigation' : 'Open navigation'} onClick={() => setIsMenuOpen((open) => !open)}><span>{isMenuOpen ? '×' : '☰'}</span></button>
      <nav className={`app-nav ${isMenuOpen ? 'is-open' : ''}`} aria-label="Main navigation">
        {navLink(homePath, user?.role === 'tpo' ? 'Overview' : 'Dashboard', <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg>)}
        {user?.role === 'student' && navLink('/profile', 'Profile', <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="4"/><path strokeLinecap="round" d="M4 21a8 8 0 0 1 16 0"/></svg>)}
      </nav>
      <div className="app-sidebar-footer">
        <div className="app-account"><span className="app-account-avatar">{user?.name?.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || 'U'}</span><span className="app-account-copy"><strong>{user?.name || 'Account'}</strong><small>{user?.role === 'tpo' ? 'TPO account' : 'Student account'}</small></span></div>
        <button type="button" onClick={onLogout} className="app-logout">Log out</button>
      </div>
      <div className="app-topbar"><span className="app-topbar-crumb">Placement workspace <span>›</span> {user?.role === 'tpo' ? 'TPO overview' : 'Interview practice'}</span><span className="app-topbar-status"><i /> Secure session</span></div>
    </header>
  )
}

export default Header
