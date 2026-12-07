import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Session from '../models/SessionModel.js';
import { readinessLabel } from '../Config/readiness.js';
import {
  departments,
  jobCategories,
  jobRolesByCategory,
  interviewerDesignations,
  interviewTypes,
  difficulties,
} from '../Config/interviewOptions.js';

const profiles = [
  { name: 'Aarav Mehta', department: 'CSE', score: 82 },
  { name: 'Ananya Rao', department: 'CSE', score: 78 },
  { name: 'Ishita Nair', department: 'CSE', score: 80 },
  { name: 'Rohan Iyer', department: 'CSE', score: 70 },
  { name: 'Kavya Sharma', department: 'IT', score: 90, drop: true },
  { name: 'Arjun Patel', department: 'IT', score: 85 },
  { name: 'Meera Joshi', department: 'IT', score: 77 },
  { name: 'Diya Kulkarni', department: 'AI/ML', score: 73, stale: true },
  { name: 'Vihaan Reddy', department: 'AI/ML', score: 68 },
  { name: 'Sana Khan', department: 'AI/ML', score: 60 },
  { name: 'Kabir Menon', department: 'ECE', score: 72 },
  { name: 'Tara Krishnan', department: 'ECE', score: 65 },
  { name: 'Dev Malhotra', department: 'ECE', score: 50 },
  { name: 'Neha Verma', department: 'Mechanical', score: 62 },
  { name: 'Vikram Singh', department: 'Mechanical', score: 48, drop: true },
  { name: 'Priya Nair', department: 'Civil', score: 60 },
  { name: 'Farhan Ali', department: 'Civil', noSessions: true },
  { name: 'Nisha Gupta', department: 'Electrical', score: 45 },
  { name: 'Karan Desai', department: 'Electrical', noSessions: true },
  { name: 'Aditi Bose', department: 'BBA', score: 40 },
  { name: 'Ritu Shah', department: 'BBA', noSessions: true },
  { name: 'Manav Kapoor', department: 'MBA', score: 30 },
  { name: 'Simran Kaur', department: 'MBA', score: 25, stale: true },
  { name: 'Zoya Merchant', department: 'Others', score: 20, stale: true },
];

const topics = ['Arrays', 'Data Structures', 'System Design', 'Communication', 'Problem Solving', 'DBMS', 'OOP', 'Teamwork', 'Leadership'];
const roleByDepartment = {
  CSE: ['Software Development', 'Software Engineer'],
  IT: ['Software Development', 'Backend Developer'],
  'AI/ML': ['AI/ML & Data Science', 'Data Scientist'],
  ECE: ['Core Engineering', 'Electronics Engineer'],
  Mechanical: ['Core Engineering', 'Mechanical Engineer'],
  Civil: ['Core Engineering', 'Civil Engineer'],
  Electrical: ['Core Engineering', 'Electrical Engineer'],
  BBA: ['Business & Management', 'Business Analyst'],
  MBA: ['Business & Management', 'Operations Manager'],
  Others: ['General / Graduate Trainee', 'Graduate Trainee'],
};
const questionBank = [
  'How would you explain the main idea behind this topic to a teammate?',
  'What trade-off would you consider when choosing an approach here?',
  'Can you describe a practical example where this concept is useful?',
  'How would you investigate this problem before proposing a solution?',
  'What common mistake should someone avoid when working on this?',
  'How would you explain your decision and its impact to a team?',
  'What would you improve if you had more time to revisit this work?',
  'How would you check that your approach works for an edge case?',
];
const designationFor = (category, index) => category === 'Business & Management' || category === 'General / Graduate Trainee'
  ? interviewerDesignations[index % 3]
  : ['Senior Software Engineer', 'Tech Lead', 'Engineering Manager', 'AI/ML Lead', 'CTO'][index % 5];
const roundFor = (index) => interviewTypes[index % interviewTypes.length];
const numberInRange = (value, min, max) => Math.max(min, Math.min(max, value));
const addDays = (date, days) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
const sessionAttemptsFor = (profileIndex) => 1 + (profileIndex % 3);

const clearExistingDemoData = async () => {
  const demoUsers = await User.find({ isDemo: true }).select('_id').lean();
  const demoUserIds = demoUsers.map(({ _id }) => _id);
  const deletedSessions = await Session.deleteMany({
    $or: [{ isDemo: true }, ...(demoUserIds.length ? [{ user: { $in: demoUserIds } }] : [])],
  });
  const deletedUsers = await User.deleteMany({ isDemo: true });
  return { users: deletedUsers.deletedCount || 0, sessions: deletedSessions.deletedCount || 0 };
};

const buildQuestion = (profile, questionIndex, targetScore, round, sessionIndex) => {
  const topic = topics[(questionIndex + sessionIndex + profiles.indexOf(profile)) % topics.length];
  const questionText = questionBank[(questionIndex + sessionIndex) % questionBank.length];
  const isSkipped = questionIndex === 5 && (profiles.indexOf(profile) + sessionIndex) % 4 === 0;
  const isCodingRound = ['Coding / DSA Round', 'System Design Round'].includes(round);
  const isCompleteMock = round === 'Complete Mock Interview';
  const questionType = isCodingRound || (isCompleteMock && questionIndex % 3 === 1) ? 'coding' : 'oral';
  const offsets = questionIndex % 2 === 0 ? [3, 1, -1, -3] : [2, -2, 2, -2];
  const scores = offsets.map((offset) => numberInRange(targetScore + offset, 0, 100));
  const improvedAnswer = `A strong ${topic.toLowerCase()} response defines the key idea, explains a suitable approach, considers relevant trade-offs and edge cases, and communicates the reasoning clearly.`;
  return {
    questionText,
    questionType,
    topic,
    status: isSkipped ? 'skipped' : 'evaluated',
    idealAnswer: improvedAnswer,
    userAnswerText: isSkipped ? '' : `I would approach ${topic.toLowerCase()} by clarifying the goal, comparing options, and explaining the trade-offs. I would verify the result with a concrete example and relevant edge cases.`,
    typedAnswer: '',
    userSubmittedCode: '',
    isSubmitted: true,
    isEvaluated: !isSkipped,
    technicalScore: isSkipped ? 0 : scores[0],
    problemSolving: isSkipped ? 0 : scores[1],
    communication: isSkipped ? 0 : scores[2],
    confidenceScore: isSkipped ? 0 : scores[3],
    reason: isSkipped ? '' : `Shows ${readinessLabel(targetScore).toLowerCase()} understanding of ${topic.toLowerCase()} with room to add more precise examples.`,
    improvedAnswer: isSkipped ? improvedAnswer : improvedAnswer,
    recommendation: isSkipped ? `Not attempted - review ${topic.toLowerCase()} and practise explaining one example.` : `Practise a concise ${topic.toLowerCase()} explanation with one example.`,
    aiFeedback: isSkipped ? 'Not attempted.' : `Reviewed ${topic.toLowerCase()} response.`,
  };
};

const buildSession = (userId, profile, profileIndex, attemptIndex, attemptCount, now) => {
  const [jobCategory, jobRole] = roleByDepartment[profile.department];
  const interviewerDesignation = designationFor(jobCategory, profileIndex + attemptIndex);
  const interviewRound = roundFor(profileIndex + attemptIndex * 2);
  const difficulty = difficulties[(profileIndex + attemptIndex) % difficulties.length];
  const finalScore = profile.score;
  const hasDropped = profile.drop && attemptIndex === attemptCount - 2;
  const previousScore = hasDropped
    ? Math.min(98, finalScore + 9)
    : Math.max(12, finalScore - (attemptCount - attemptIndex - 1) * 7);
  const targetScore = attemptIndex === attemptCount - 1 ? finalScore : previousScore;
  const count = 5 + ((profileIndex + attemptIndex) % 4);
  const questions = Array.from({ length: count }, (_, index) => buildQuestion(profile, index, targetScore, interviewRound, attemptIndex));
  const answered = questions.filter((question) => question.status === 'evaluated' && question.isSubmitted);
  const overallScore = Math.round(answered.reduce((sum, question) => sum + (
    question.technicalScore + question.problemSolving + question.communication + question.confidenceScore
  ) / 4, 0) / answered.length);
  const metrics = {
    avgTechnical: Math.round(answered.reduce((sum, question) => sum + question.technicalScore, 0) / answered.length),
    avgProblemSolving: Math.round(answered.reduce((sum, question) => sum + question.problemSolving, 0) / answered.length),
    avgCommunication: Math.round(answered.reduce((sum, question) => sum + question.communication, 0) / answered.length),
    avgConfidence: Math.round(answered.reduce((sum, question) => sum + question.confidenceScore, 0) / answered.length),
  };
  const topicsAsked = [...new Set(questions.map((question) => question.topic))];
  const report = {
    overallReason: `The student earned ${overallScore}% in this ${difficulty.toLowerCase()} ${interviewRound.toLowerCase()}. Their answers show ${readinessLabel(overallScore).toLowerCase()} performance, with opportunities to make examples and reasoning more specific.`,
    topicAnalysis: topicsAsked.map((topic, index) => ({
      topic,
      level: questions.some((question) => question.topic === topic && question.status === 'evaluated')
        ? overallScore >= 75 ? 'strong' : overallScore >= 55 ? 'average' : 'weak'
        : 'not-attempted',
      note: overallScore >= 75 ? `Consistent understanding of ${topic.toLowerCase()}.` : overallScore >= 55 ? `Build more depth and examples in ${topic.toLowerCase()}.` : `Review core ${topic.toLowerCase()} concepts and practise with guided examples.`,
    })),
    strengths: overallScore >= 55 ? ['Explains the main idea clearly', 'Uses a structured approach'] : ['Shows willingness to reason through a problem', 'Identifies useful next steps'],
    weaknesses: overallScore >= 75 ? ['Add more detail to edge-case discussion'] : ['Use specific examples', 'Explain trade-offs more clearly'],
    verdict: `The interview reflects ${readinessLabel(overallScore).toLowerCase()} performance. Continued practice with structured explanations and role-specific examples will strengthen readiness.`,
    focusAreas: ['Problem-solving structure', 'Technical depth', 'Clear examples'],
    studySuggestions: ['Review the core concepts for this role', 'Practise explaining one example aloud', 'Work through edge cases and trade-offs'],
    readinessLevel: readinessLabel(overallScore),
  };
  const staleDays = profile.stale ? [8, 12, 10][profileIndex % 3] : (profileIndex * 3) % 7;
  const earlierDays = attemptCount - attemptIndex - 1;
  const daysAgo = staleDays + earlierDays * 24;
  const startTime = addDays(now, -daysAgo);
  startTime.setHours(9 + ((profileIndex + attemptIndex) % 8), (profileIndex * 7 + attemptIndex * 11) % 60, 0, 0);
  const durationMinutes = 5 + ((profileIndex * 3 + attemptIndex * 5) % 21);
  const endTime = new Date(startTime.getTime() + durationMinutes * 60 * 1000);
  const isCodingType = ['Coding / DSA Round', 'System Design Round'].includes(interviewRound);
  return {
    user: userId,
    role: jobRole,
    jobRole,
    department: profile.department,
    jobCategory,
    interviewerDesignation,
    interviewRound,
    difficulty,
    questionCount: count,
    level: difficulty,
    interviewType: isCodingType ? 'coding-mix' : 'oral-only',
    status: 'completed',
    reportStatus: 'ready',
    report,
    overallScore,
    metrics,
    questions,
    startTime,
    endTime,
    isDemo: true,
  };
};

const seedDemoData = async () => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to seed demo data in production. Set ALLOW_DEMO_SEED=true to explicitly allow it.');
  }
  if (!process.env.DEMO_SEED_PASSWORD) {
    throw new Error('DEMO_SEED_PASSWORD must be set before running this script.');
  }
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI must be set before running this script.');
  }
  if (departments.length !== 10 || jobCategories.length !== 7 || Object.values(jobRolesByCategory).flat().length === 0) {
    throw new Error('Interview option configuration is incomplete.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  const removed = await clearExistingDemoData();
  const now = new Date();
  const users = [];

  for (const [index, profile] of profiles.entries()) {
    const departmentCode = profile.department.replace(/[^A-Z]/g, '').slice(0, 3).padEnd(3, 'X');
    const user = await User.create({
      name: profile.name,
      email: `demo.student${String(index + 1).padStart(2, '0')}@example.com`,
      password: process.env.DEMO_SEED_PASSWORD,
      role: 'student',
      department: profile.department,
      rollNumber: `DEMO-${departmentCode}-${String(index + 1).padStart(3, '0')}`,
      year: (index % 4) + 1,
      cgpa: Number((6 + ((index * 7) % 36) / 10).toFixed(1)),
      profileCompleted: true,
      isDemo: true,
    });
    users.push(user);
  }

  let sessionCount = 0;
  for (const [index, profile] of profiles.entries()) {
    if (profile.noSessions) continue;
    const attempts = sessionAttemptsFor(index);
    for (let attemptIndex = 0; attemptIndex < attempts; attemptIndex += 1) {
      await Session.create(buildSession(users[index]._id, profile, index, attemptIndex, attempts, now));
      sessionCount += 1;
    }
  }

  const departmentSummary = Object.fromEntries(departments.map((department) => [
    department,
    profiles.filter((profile) => profile.department === department).length,
  ]));
  const readinessSummary = { 'Placement Ready': 0, 'Almost Ready': 0, 'Needs Improvement': 0, 'Not Evaluated': 0 };
  profiles.forEach((profile) => {
    readinessSummary[profile.noSessions ? 'Not Evaluated' : readinessLabel(profile.score)] += 1;
  });
  console.log(`Demo seed complete. Removed ${removed.users} prior demo users and ${removed.sessions} prior demo sessions.`);
  console.log(`Created ${users.length} demo students and ${sessionCount} completed demo sessions.`);
  console.log(`Students per department: ${JSON.stringify(departmentSummary)}`);
  console.log(`Latest readiness distribution: ${JSON.stringify(readinessSummary)}`);
};

seedDemoData().catch(async (error) => {
  console.error(`Demo seed failed: ${error.message}`);
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});
