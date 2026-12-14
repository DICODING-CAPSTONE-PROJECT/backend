import express from 'express';
import {
    getAiAnalytics,
    getDailyRevenue,
    getDashboardStats,
    getDataQuality,
    getMonthlyRevenue,
    getOrders,
    getSalesReport,
    getTopProducts,
    recordManualSale,
    updateOrderStatus
} from '../controllers/dashboardController.js';
import { verifyAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.use(verifyAdmin);

router.get('/summary', getDashboardStats);
router.get('/stats', getDashboardStats);
router.get('/revenue/monthly', getMonthlyRevenue);
router.get('/data-quality', getDataQuality);
router.get('/orders', getOrders);
router.put('/orders/:id/status', updateOrderStatus);
router.get('/sales-report', getSalesReport);
router.post('/sales', recordManualSale);
router.get('/ai-analytics', getAiAnalytics);
router.get('/top-products', getTopProducts);
router.get('/revenue/daily', getDailyRevenue);

export default router;