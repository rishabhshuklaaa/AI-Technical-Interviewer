import User from '../models/User.js';

const ensureAdmin = async () => {
    const email = process.env.TPO_EMAIL;
    if (!email) return;

    try {
        let user = await User.findOne({ email });
        if (user && user.role !== 'tpo') {
            user.role = 'tpo';
            await user.save();
            console.log(`[ensureAdmin] Existing account promoted to tpo: ${email}`);
        }
    } catch (err) {
        console.error('[ensureAdmin] Failed:', err.message);
    }
};

export default ensureAdmin;
