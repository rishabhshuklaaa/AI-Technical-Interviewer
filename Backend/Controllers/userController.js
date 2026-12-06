import asyncHandler from 'express-async-handler';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Helper function to generate token and set cookie
const sendToken = (user, statusCode, res) => {
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
        expiresIn: '1d',
    });

    const cookieOptions = {
        expires: new Date(Date.now() + 24 * 60 * 60 * 1000), // 1 Day
        httpOnly: true, // XSS protection
        secure: 'true',
        sameSite: 'none',
    };

    res.status(statusCode).cookie('jwt', token, cookieOptions).json({
        _id: user._id,
        name: user.name,
        email: user.email,
        preferredRole: user.preferredRole,
        role: user.role,
        department: user.department,
        rollNumber: user.rollNumber,
        year: user.year,
        cgpa: user.cgpa,
        profileCompleted: user.profileCompleted,
        // Token body mein bhi bhej rahe hain for backward compatibility
        token: token, 
    });
};

const registerUser = asyncHandler(async (req, res) => {
    // Account role is always assigned by the model default and never accepted from the client.
    const { name, email, password } = req.body;
    if (!name || !email || !password) {
        res.status(400);
        throw new Error('Please enter all required fields.');
    }
    const userExists = await User.findOne({ email });
    if (userExists) {
        res.status(400);
        throw new Error('User already exists.');
    }
    const user = await User.create({ name, email, password });
    if (user) {
        sendToken(user, 201, res);
    } else {
        res.status(400);
        throw new Error('Invalid user data.');
    }
});

const loginUser = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (user && (await user.matchPassword(password))) {
        sendToken(user, 200, res);
    } else {
        res.status(401);
        throw new Error('Invalid email or password.');
    }
});

const googleLogin = asyncHandler(async (req, res) => {
    const { token } = req.body;
    const ticket = await client.verifyIdToken({
        idToken: token,
        audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    const { email_verified, name, email, sub: googleId } = payload;

    if (!email_verified) {
        res.status(401);
        throw new Error('Google email not verified.');
    }
    let user = await User.findOne({ email });
    if (user) {
        if (!user.googleId) {
            user.googleId = googleId;
            await user.save();
        }
    } else {
        // New Google users are students by default; role is never taken from the client.
        user = await User.create({ name, email, googleId, password: null });
    }
    sendToken(user, 200, res);
});

const getUserProfile = asyncHandler(async (req, res) => {
    if (req.user) {
        res.json({
            _id: req.user._id,
            name: req.user.name,
            email: req.user.email,
            preferredRole: req.user.preferredRole,
            role: req.user.role,
            department: req.user.department,
            rollNumber: req.user.rollNumber,
            year: req.user.year,
            cgpa: req.user.cgpa,
            profileCompleted: req.user.profileCompleted,
        });
    } else {
        res.status(404);
        throw new Error('User not found');
    }
});

const updateUserProfile = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    if (user) {
        const allowedFields = ['department', 'rollNumber', 'year', 'cgpa'];
        const unexpectedField = Object.keys(req.body).find((field) => !allowedFields.includes(field));
        if (unexpectedField) {
            res.status(400);
            throw new Error(`Unsupported profile field: ${unexpectedField}`);
        }
        const departments = ["CSE", "IT", "AI/ML", "ECE", "Mechanical", "Civil", "Electrical", "BBA", "MBA", "Others"];
        const { department, rollNumber, year, cgpa } = req.body;
        if (department !== undefined && !departments.includes(department)) {
            res.status(400);
            throw new Error('Invalid department.');
        }
        if (year !== undefined && (!Number.isInteger(Number(year)) || Number(year) < 1 || Number(year) > 6)) {
            res.status(400);
            throw new Error('Year must be an integer from 1 to 6.');
        }
        if (cgpa !== undefined && cgpa !== '' && (!Number.isFinite(Number(cgpa)) || Number(cgpa) < 0 || Number(cgpa) > 10)) {
            res.status(400);
            throw new Error('CGPA must be between 0 and 10.');
        }
        if (department !== undefined) user.department = department;
        if (rollNumber !== undefined) user.rollNumber = String(rollNumber).trim();
        if (year !== undefined) user.year = Number(year);
        if (cgpa !== undefined) user.cgpa = cgpa === '' ? undefined : Number(cgpa);
        user.profileCompleted = Boolean(user.department && user.rollNumber && user.year);
        const updatedUser = await user.save();
        sendToken(updatedUser, 200, res);
    } else {
        res.status(404);
        throw new Error("User not found");
    }
});

export { registerUser, loginUser, googleLogin, getUserProfile, updateUserProfile };
