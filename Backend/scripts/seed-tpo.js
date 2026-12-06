import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';

const email = process.env.TPO_SEED_EMAIL?.trim().toLowerCase();
const password = process.env.TPO_SEED_PASSWORD;
const name = process.env.TPO_SEED_NAME?.trim();

const seedTpo = async () => {
  if (!email || !password) {
    throw new Error('TPO_SEED_EMAIL and TPO_SEED_PASSWORD must be set before running this script.');
  }

  await mongoose.connect(process.env.MONGO_URI);
  let user = await User.findOne({ email });
  const isNew = !user;
  if (!user) user = new User({ email, name: name || 'TPO' });

  if (name) user.name = name;
  user.email = email;
  user.password = password;
  user.role = 'tpo';
  await user.save();

  console.log(isNew ? `TPO account created for ${email}.` : `TPO account updated for ${email}.`);
  await mongoose.disconnect();
};

seedTpo().catch(async (error) => {
  console.error(`TPO seed failed: ${error.message}`);
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  process.exitCode = 1;
});
