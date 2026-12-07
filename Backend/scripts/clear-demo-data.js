import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Session from '../models/SessionModel.js';

const clearDemoData = async () => {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to clear demo data in production. Set ALLOW_DEMO_SEED=true to explicitly allow it.');
  }
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI must be set before running this script.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  const demoUsers = await User.find({ isDemo: true }).select('_id').lean();
  const demoUserIds = demoUsers.map(({ _id }) => _id);
  const sessions = await Session.deleteMany({
    $or: [{ isDemo: true }, ...(demoUserIds.length ? [{ user: { $in: demoUserIds } }] : [])],
  });
  const users = await User.deleteMany({ isDemo: true });
  console.log(`Demo data cleared. Deleted ${users.deletedCount || 0} demo users and ${sessions.deletedCount || 0} demo sessions.`);
};

clearDemoData().catch(async (error) => {
  console.error(`Demo data clear failed: ${error.message}`);
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  process.exitCode = 1;
}).finally(async () => {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
});
