import express from 'express';
import {
    deleteAdmin,
    getAllAdmins,
    getCurrentAdmin,
    loginAdmin,
    registerAdmin,
    resetAdminPassword
} from '../controllers/authController.js';
import { verifyAdmin, verifySuperAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Rate limiter untuk mencegah serangan brute-force / spam pada endpoint login
const loginAttempts = new Map();
const WINDOW_MS = 15 * 60 * 1000; // 15 menit
const MAX_ATTEMPTS = 10;

function loginRateLimiter(req, res, next) {
    const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(clientIp);

    if (record && now - record.windowStart < WINDOW_MS) {
        if (record.count >= MAX_ATTEMPTS) {
            const retryAfterSec = Math.ceil((WINDOW_MS - (now - record.windowStart)) / 1000);
            res.set('Retry-After', String(retryAfterSec));
            return res.status(429).json({
                status: 'error',
                message: `Terlalu banyak percobaan login. Silakan coba lagi dalam ${Math.ceil(retryAfterSec / 60)} menit.`
            });
        }
        record.count += 1;
    } else {
        loginAttempts.set(clientIp, { count: 1, windowStart: now });
    }

    // Pembersihan berkala agar Map tidak menumpuk di memori
    if (loginAttempts.size > 500) {
        for (const [ip, entry] of loginAttempts.entries()) {
            if (now - entry.windowStart >= WINDOW_MS) {
                loginAttempts.delete(ip);
            }
        }
    }

    return next();
}

router.post('/login', loginRateLimiter, loginAdmin);
router.post('/register', verifySuperAdmin, registerAdmin);
router.get('/me', verifyAdmin, getCurrentAdmin);
router.get('/admins', verifySuperAdmin, getAllAdmins);
router.patch('/admins/:id/reset-password', verifySuperAdmin, resetAdminPassword);
router.delete('/admins/:id', verifySuperAdmin, deleteAdmin);

export default router;