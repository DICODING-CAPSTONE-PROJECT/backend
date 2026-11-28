import express from 'express';
import {
    getAiAnalytics,
    getDashboardStats,
    getDataQuality,
    getMonthlyRevenue,
    getOrders,
    getSalesReport,
    recordManualSale
} from '../controllers/dashboardController.js';
import { verifyAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.use(verifyAdmin);

router.get('/summary', getDashboardStats);
router.get('/stats', getDashboardStats);
router.get('/revenue/monthly', getMonthlyRevenue);
router.get('/data-quality', getDataQuality);
router.get('/orders', getOrders);
router.get('/sales-report', getSalesReport);
router.post('/sales', recordManualSale);
router.get('/ai-analytics', getAiAnalytics);

export default router;