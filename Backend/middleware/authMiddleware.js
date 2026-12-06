import jwt from 'jsonwebtoken'
import asyncHandler from 'express-async-handler'
import User from '../models/User.js'

const protect = asyncHandler(async (req, res, next) => {
    let token;

    // 1. Check for token in Cookies
    if (req.cookies && req.cookies.jwt) {
        token = req.cookies.jwt;
    } 
    // 2. Fallback to Authorization Header (Bearer token)
    else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
        token = req.headers.authorization.split(' ')[1];
    }

    if (token) {
        try {
            const decoded = jwt.verify(token, process.env.JWT_SECRET);
            req.user = await User.findById(decoded.id).select("-password");
            
            if (!req.user) {
                res.status(401);
                throw new Error('User not found');
            }
            next();
        } catch (error) {
            console.error(error);
            res.status(401);
            throw new Error("Not authorized, token failed.");
        }
    } else {
        res.status(401);
        throw new Error("Not authorized, no token found.");
    }
});

// Role-based access control. Usage: router.use(protect, authorize("admin"))
// 403 if the authenticated user's role is not in the allowed list.
const authorize = (...roles) => asyncHandler(async (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
        res.status(403);
        throw new Error(`Forbidden: requires one of [${roles.join(", ")}].`);
    }
    next();
});

export { protect, authorize };