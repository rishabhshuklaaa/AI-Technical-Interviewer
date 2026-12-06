import 'dotenv/config';
import mongoose from 'mongoose';

const migrate = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const users = mongoose.connection.collection('users');
  const [students, tpos] = await Promise.all([
    users.updateMany({ role: 'candidate' }, { $set: { role: 'student' } }),
    users.updateMany({ role: 'admin' }, { $set: { role: 'tpo' } }),
  ]);
  console.log(`Migrated ${students.modifiedCount} candidate(s) to student and ${tpos.modifiedCount} admin(s) to tpo.`);
  await mongoose.disconnect();
};

migrate().catch(async (error) => {
  console.error('Role migration failed:', error.message);
  await mongoose.disconnect();
  process.exitCode = 1;
});
