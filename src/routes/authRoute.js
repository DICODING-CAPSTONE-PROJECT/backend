import express from 'express';
import { loginAdmin, registerAdmin } from '../controllers/authController.js';
import { verifySuperAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.post('/login', loginAdmin);
router.post('/register', verifySuperAdmin, registerAdmin);

export default router;