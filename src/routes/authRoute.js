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

router.post('/login', loginAdmin);
router.post('/register', verifySuperAdmin, registerAdmin);
router.get('/me', verifyAdmin, getCurrentAdmin);
router.get('/admins', verifySuperAdmin, getAllAdmins);
router.patch('/admins/:id/reset-password', verifySuperAdmin, resetAdminPassword);
router.delete('/admins/:id', verifySuperAdmin, deleteAdmin);

export default router;