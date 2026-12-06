export const departments = ["CSE", "IT", "AI/ML", "ECE", "Mechanical", "Civil", "Electrical", "BBA", "MBA", "Others"];
export const academicYears = [1, 2, 3, 4];
export const isValidAcademicYear = (year) =>
  (typeof year === 'number' || typeof year === 'string') &&
  String(year).trim() !== '' && Number.isInteger(Number(year)) && academicYears.includes(Number(year));
export const jobCategories = ["Software Development", "AI/ML & Data Science", "Core Engineering", "Business & Management", "Sales & Marketing", "HR & Operations", "General / Graduate Trainee"];
export const jobRolesByCategory = {
  "Software Development": ["Software Engineer", "Full Stack Developer", "Backend Developer", "Frontend Developer"],
  "AI/ML & Data Science": ["AI Engineer", "Data Analyst", "Data Scientist"],
  "Core Engineering": ["Mechanical Engineer", "Civil Engineer", "Electrical Engineer", "Electronics Engineer"],
  "Business & Management": ["Business Analyst", "Operations Manager"],
  "Sales & Marketing": ["Business Development Executive", "Digital Marketing Executive"],
  "HR & Operations": ["HR Executive", "Operations Executive"],
  "General / Graduate Trainee": ["Graduate Trainee"],
};
export const interviewerDesignations = ["HR Manager", "Talent Acquisition Manager", "Technical Recruiter", "Senior Software Engineer", "Senior Backend / Frontend Engineer", "Tech Lead", "Engineering Manager", "AI/ML Lead", "Product Manager", "Senior Product Manager", "Project Manager", "CTO", "VP of Engineering", "CEO / Founder"];
export const interviewTypes = ["Technical Interview", "HR Interview", "Behavioural Interview", "Coding / DSA Round", "System Design Round", "Project Discussion", "Case Study / Problem Solving", "Complete Mock Interview"];
export const difficulties = ["Beginner", "Intermediate", "Advanced"];
export const isValidInterview = ({ department, jobCategory, jobRole, interviewerDesignation, interviewRound, difficulty, count }) =>
  departments.includes(department) && jobCategories.includes(jobCategory) &&
  jobRolesByCategory[jobCategory]?.includes(jobRole) && interviewerDesignations.includes(interviewerDesignation) &&
  interviewTypes.includes(interviewRound) && difficulties.includes(difficulty) &&
  Number.isInteger(count) && count >= 3 && count <= 15;
