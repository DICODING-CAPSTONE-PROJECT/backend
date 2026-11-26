import Joi from 'joi';
import db from '../config/database.js';

const manualSaleSchema = Joi.object({
    transaction_date: Joi.date().required(),
    customer_name: Joi.string().min(2).max(100).required(),
    order_type: Joi.string().valid('Bouquet', 'Event', 'Custom', 'Arrangement').required(),
    amount: Joi.number().positive().required(),
    notes: Joi.string().allow('', null)
});

export const getDashboardStats = async (req, res) => {
    try {
        const [[events]] = await db.query('SELECT COUNT(*) AS total FROM events WHERE event_date >= CURDATE()');
        const [[participants]] = await db.query('SELECT COUNT(*) AS total FROM event_participants');
        const [[revenue]] = await db.query(
            'SELECT COALESCE(SUM(amount), 0) AS total FROM sales WHERE MONTH(transaction_date) = MONTH(CURRENT_DATE()) AND YEAR(transaction_date) = YEAR(CURRENT_DATE())'
        );
        const [[outOfStock]] = await db.query("SELECT COUNT(*) AS total FROM products WHERE stock_status = 'Sold Out Today'");
        const [recentRegistrants] = await db.query(`
            SELECT p.id, p.participant_name, p.email, p.whatsapp, p.payment_status, e.title AS event_title, e.event_date
            FROM event_participants p
            JOIN events e ON p.event_id = e.id
            ORDER BY p.registration_date DESC LIMIT 5
        `);

        return res.json({
            status: 'success',
            data: {
                totalEvents: events.total,
                totalRegistrants: participants.total,
                monthlyRevenue: revenue.total,
                outOfStock: outOfStock.total,
                recentRegistrants
            }
        });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memuat statistik dasbor.' });
    }
};

export const getSalesReport = async (req, res) => {
    try {
        const [sales] = await db.query('SELECT * FROM sales ORDER BY transaction_date DESC');
        return res.json({ status: 'success', data: sales });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memuat laporan penjualan.' });
    }
};

export const recordManualSale = async (req, res) => {
    const { error, value } = manualSaleSchema.validate(req.body);
    if (error) return res.status(400).json({ status: 'error', message: error.details[0].message });

    const { transaction_date, customer_name, order_type, amount, notes } = value;
    try {
        await db.query(
            'INSERT INTO sales (transaction_date, customer_name, order_type, amount, notes, recorded_by) VALUES (?, ?, ?, ?, ?, ?)',
            [transaction_date, customer_name, order_type, amount, notes || null, req.user.id]
        );
        return res.status(201).json({ status: 'success', message: 'Penjualan manual berhasil dicatat.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal mencatat penjualan manual.' });
    }
};