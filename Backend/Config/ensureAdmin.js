import User from '../models/User.js';

const ensureAdmin = async () => {
    const email = process.env.ADMIN_EMAIL || 'admin@gmail.com';
    const password = process.env.ADMIN_PASSWORD || 'admin@123';
    const name = process.env.ADMIN_NAME || 'Admin';

    try {
        let user = await User.findOne({ email });
        if (!user) {
            
            user = await User.create({ name, email, password, role: 'admin' });
            console.log(`[ensureAdmin] Admin account created: ${email}`);
        } else {
            
            let changed = false;
            if (user.role !== 'admin') {
                user.role = 'admin';
                changed = true;
            }
            
            if (!(await user.matchPassword(password))) {
                user.password = password; 
                changed = true;
            }
            if (changed) {
                await user.save();
                console.log(`[ensureAdmin] Admin account synced: ${email}`);
            }
        }
    } catch (err) {
        console.error('[ensureAdmin] Failed:', err.message);
    }
};

export default ensureAdmin;