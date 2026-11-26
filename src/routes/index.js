import express from 'express';
import authRoute from './authRoute.js';
import productRoute from './productRoute.js';
import dashboardRoute from './dashboardRoute.js';
import eventRoute from './eventRoute.js';
import aiRoute from './aiRoute.js';

const router = express.Router();

router.use('/auth', authRoute);
router.use('/products', productRoute);
router.use('/dashboard', dashboardRoute);
router.use('/events', eventRoute);
router.use('/ai', aiRoute);

export default router;