import Profile from './Profile';
import { academicYears } from '../config/interviewOptions';

const StudentProfile = () => <Profile required yearOptions={academicYears} />;

export default StudentProfile;
