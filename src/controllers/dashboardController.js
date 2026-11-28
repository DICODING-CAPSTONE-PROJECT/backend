import Joi from 'joi';
import { nanoid } from 'nanoid';
import db from '../config/database.js';

const manualSaleSchema = Joi.object({
    transaction_date: Joi.date().required(),
    customer_name: Joi.string().min(2).max(100).required(),
    whatsapp: Joi.string().max(20).allow('', null),
    order_type: Joi.string().valid('Bouquet', 'Event', 'Custom', 'Arrangement').required(),
    amount: Joi.number().integer().positive().required(),
    shipping_fee: Joi.number().integer().min(0).default(0),
    notes: Joi.string().allow('', null)
});

// GET /api/v1/dashboard/summary (juga tersedia di /stats)
export const getDashboardStats = async (req, res) => {
    try {
        const [
            eventsRes,
            participantsRes,
            monthlyRevRes,
            overallOrdersRes,
            outOfStockRes,
            recentRegistrantsRes
        ] = await Promise.all([
            db.query('SELECT COUNT(*)::int AS total FROM events WHERE event_date >= CURRENT_DATE'),
            db.query('SELECT COUNT(*)::int AS total FROM event_participants'),
            db.query(`
                SELECT COALESCE(SUM(total_price), 0)::bigint AS total
                FROM orders
                WHERE status != 'cancelled'
                  AND order_date IS NOT NULL
                  AND DATE_TRUNC('month', order_date) = DATE_TRUNC('month', CURRENT_DATE)
            `),
            db.query(`
                SELECT
                    COUNT(*)::int AS total_orders,
                    COALESCE(SUM(total_price), 0)::bigint AS total_revenue,
                    COALESCE(ROUND(AVG(total_price)), 0)::bigint AS average_order_value
                FROM orders
                WHERE status != 'cancelled'
            `),
            db.query("SELECT COUNT(*)::int AS total FROM products WHERE stock_status = 'Sold Out Today'"),
            db.query(`
                SELECT
                    p.id,
                    p.participant_name,
                    p.email,
                    p.whatsapp,
                    p.ticket_qty,
                    p.payment_status,
                    p.registration_date,
                    e.title AS event_title,
                    e.event_date
                FROM event_participants p
                JOIN events e ON p.event_id = e.id
                ORDER BY p.registration_date DESC
                LIMIT 5
            `)
        ]);

        const overall = overallOrdersRes.rows[0];

        return res.json({
            status: 'success',
            data: {
                totalEvents: eventsRes.rows[0].total,
                totalRegistrants: participantsRes.rows[0].total,
                monthlyRevenue: Number(monthlyRevRes.rows[0].total),
                totalRevenue: Number(overall.total_revenue),
                totalOrders: overall.total_orders,
                averageOrderValue: Number(overall.average_order_value),
                outOfStock: outOfStockRes.rows[0].total,
                recentRegistrants: recentRegistrantsRes.rows
            }
        });
    } catch (err) {
        console.error('getDashboardStats error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat statistik dasbor.' });
    }
};

// GET /api/v1/dashboard/revenue/monthly?year=2025&include_inferred=true
export const getMonthlyRevenue = async (req, res) => {
    const yearParam = req.query.year ? Number(req.query.year) : null;
    if (req.query.year && Number.isNaN(yearParam)) {
        return res.status(400).json({ status: 'error', message: 'Parameter year harus berupa angka.' });
    }
    const includeInferred = req.query.include_inferred !== 'false';

    try {
        const { rows } = await db.query(
            `SELECT
                TO_CHAR(order_date, 'YYYY-MM') AS month,
                EXTRACT(YEAR FROM order_date)::int AS year,
                EXTRACT(MONTH FROM order_date)::int AS month_number,
                COUNT(*)::int AS total_orders,
                COALESCE(SUM(total_price), 0)::bigint AS total_revenue,
                COALESCE(SUM(shipping_fee), 0)::bigint AS total_shipping_fee
             FROM orders
             WHERE status != 'cancelled'
               AND order_date IS NOT NULL
               AND ($1::int IS NULL OR EXTRACT(YEAR FROM order_date) = $1::int)
               AND ($2::boolean = TRUE OR date_quality = 'original')
             GROUP BY
                TO_CHAR(order_date, 'YYYY-MM'),
                EXTRACT(YEAR FROM order_date),
                EXTRACT(MONTH FROM order_date)
             ORDER BY month ASC`,
            [yearParam, includeInferred]
        );

        const data = rows.map((row) => ({
            month: row.month,
            year: row.year,
            month_number: row.month_number,
            total_orders: row.total_orders,
            total_revenue: Number(row.total_revenue),
            total_shipping_fee: Number(row.total_shipping_fee)
        }));

        return res.json({ status: 'success', data });
    } catch (err) {
        console.error('getMonthlyRevenue error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat tren pendapatan bulanan.' });
    }
};

// GET /api/v1/dashboard/data-quality
export const getDataQuality = async (req, res) => {
    try {
        const [summaryRes, byDateQualityRes, byDataSourceRes, byStatusRes, itemIssuesRes] =
            await Promise.all([
                db.query(`
                    SELECT
                        COUNT(*)::int AS total_orders,
                        COUNT(*) FILTER (WHERE is_historical = TRUE)::int AS historical_orders,
                        COUNT(*) FILTER (WHERE is_historical = FALSE)::int AS live_orders,
                        COUNT(*) FILTER (WHERE order_date IS NULL)::int AS orders_without_date,
                        COUNT(*) FILTER (WHERE customer_name IS NULL OR TRIM(customer_name) = '')::int AS orders_without_customer
                    FROM orders
                `),
                db.query(`
                    SELECT
                        date_quality,
                        COUNT(*)::int AS total_orders,
                        COALESCE(SUM(total_price), 0)::bigint AS total_revenue
                    FROM orders
                    GROUP BY date_quality
                    ORDER BY total_orders DESC
                `),
                db.query(`
                    SELECT
                        data_source,
                        COUNT(*)::int AS total_orders,
                        COALESCE(SUM(total_price), 0)::bigint AS total_revenue
                    FROM orders
                    GROUP BY data_source
                    ORDER BY total_orders DESC
                `),
                db.query(`
                    SELECT status, COUNT(*)::int AS total_orders
                    FROM orders
                    GROUP BY status
                    ORDER BY total_orders DESC
                `),
                db.query(`
                    SELECT
                        COUNT(*)::int AS total_items,
                        COUNT(*) FILTER (WHERE product_name_snapshot IS NULL OR TRIM(product_name_snapshot) = '')::int AS missing_product_name,
                        COUNT(*) FILTER (WHERE quantity IS NULL)::int AS missing_quantity,
                        COUNT(*) FILTER (WHERE product_id IS NULL)::int AS unlinked_catalog_product
                    FROM order_items
                `)
            ]);

        return res.json({
            status: 'success',
            data: {
                orders_summary: summaryRes.rows[0],
                by_date_quality: byDateQualityRes.rows.map((r) => ({
                    ...r,
                    total_revenue: Number(r.total_revenue)
                })),
                by_data_source: byDataSourceRes.rows.map((r) => ({
                    ...r,
                    total_revenue: Number(r.total_revenue)
                })),
                by_status: byStatusRes.rows,
                order_items_quality: itemIssuesRes.rows[0]
            }
        });
    } catch (err) {
        console.error('getDataQuality error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat audit kualitas data.' });
    }
};

// GET /api/v1/dashboard/orders?page=1&limit=50&status=&data_source=&date_quality=&start_date=&end_date=&search=
export const getOrders = async (req, res) => {
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 500);
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    if (req.query.status) {
        params.push(req.query.status);
        conditions.push(`o.status = $${params.length}`);
    }
    if (req.query.data_source) {
        params.push(req.query.data_source);
        conditions.push(`o.data_source = $${params.length}`);
    }
    if (req.query.date_quality) {
        params.push(req.query.date_quality);
        conditions.push(`o.date_quality = $${params.length}`);
    }
    if (req.query.start_date) {
        params.push(req.query.start_date);
        conditions.push(`o.order_date >= $${params.length}`);
    }
    if (req.query.end_date) {
        params.push(req.query.end_date);
        conditions.push(`o.order_date <= $${params.length}`);
    }
    if (req.query.search) {
        params.push(`%${req.query.search}%`);
        conditions.push(`(o.customer_name ILIKE $${params.length} OR o.id ILIKE $${params.length} OR o.notes ILIKE $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    try {
        const countRes = await db.query(
            `SELECT COUNT(*)::int AS total FROM orders o ${whereClause}`,
            params
        );

        const limitIdx = params.length + 1;
        const offsetIdx = params.length + 2;

        const { rows } = await db.query(
            `SELECT
                o.*,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', oi.id,
                            'product_id', oi.product_id,
                            'product_name_snapshot', oi.product_name_snapshot,
                            'quantity', oi.quantity,
                            'price_at_purchase', oi.price_at_purchase
                        )
                    ) FILTER (WHERE oi.id IS NOT NULL),
                    '[]'
                ) AS items
             FROM orders o
             LEFT JOIN order_items oi ON oi.order_id = o.id
             ${whereClause}
             GROUP BY o.id
             ORDER BY o.order_date DESC NULLS LAST, o.created_at DESC
             LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
            [...params, limit, offset]
        );

        const total = countRes.rows[0].total;

        return res.json({
            status: 'success',
            meta: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            },
            data: rows
        });
    } catch (err) {
        console.error('getOrders error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar transaksi.' });
    }
};

// GET /api/v1/dashboard/sales-report?start_date=&end_date=&status=&data_source=
export const getSalesReport = async (req, res) => {
    const conditions = [];
    const params = [];

    if (req.query.start_date) {
        params.push(req.query.start_date);
        conditions.push(`o.order_date >= $${params.length}`);
    }
    if (req.query.end_date) {
        params.push(req.query.end_date);
        conditions.push(`o.order_date <= $${params.length}`);
    }
    if (req.query.status) {
        params.push(req.query.status);
        conditions.push(`o.status = $${params.length}`);
    }
    if (req.query.data_source) {
        params.push(req.query.data_source);
        conditions.push(`o.data_source = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    try {
        const { rows } = await db.query(
            `SELECT
                o.id,
                o.order_date,
                o.date_quality,
                o.customer_name,
                o.whatsapp,
                o.shipping_fee,
                o.total_price,
                o.status,
                o.data_source,
                o.is_historical,
                o.notes,
                o.created_at,
                STRING_AGG(COALESCE(oi.product_name_snapshot, 'Tanpa Nama Produk'), ', ') AS items_summary,
                COUNT(oi.id)::int AS item_count
             FROM orders o
             LEFT JOIN order_items oi ON oi.order_id = o.id
             ${whereClause}
             GROUP BY o.id
             ORDER BY o.order_date DESC NULLS LAST, o.created_at DESC`,
            params
        );

        return res.json({
            status: 'success',
            total: rows.length,
            data: rows
        });
    } catch (err) {
        console.error('getSalesReport error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat laporan penjualan.' });
    }
};

// POST /api/v1/dashboard/sales (Catat penjualan manual ke orders + order_items)
export const recordManualSale = async (req, res) => {
    const { error, value } = manualSaleSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { transaction_date, customer_name, whatsapp, order_type, amount, shipping_fee, notes } = value;
    const orderId = `ord-${nanoid(10)}`;
    const itemId = `itm-${nanoid(10)}`;
    const totalPrice = amount + shipping_fee;

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        await client.query(
            `INSERT INTO orders (
                id, admin_id, customer_name, whatsapp, order_date,
                date_quality, shipping_fee, total_price, status,
                notes, data_source, is_historical
             ) VALUES ($1, $2, $3, $4, $5, 'original', $6, $7, 'completed', $8, 'pos_manual', FALSE)`,
            [
                orderId,
                req.user.id,
                customer_name,
                whatsapp || null,
                transaction_date,
                shipping_fee,
                totalPrice,
                notes || null
            ]
        );

        await client.query(
            `INSERT INTO order_items (id, order_id, product_id, product_name_snapshot, quantity, price_at_purchase)
             VALUES ($1, $2, NULL, $3, 1, $4)`,
            [itemId, orderId, order_type, amount]
        );

        await client.query('COMMIT');

        return res.status(201).json({
            status: 'success',
            message: 'Penjualan manual berhasil dicatat.',
            data: { id: orderId, total_price: totalPrice }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('recordManualSale error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mencatat penjualan manual.' });
    } finally {
        client.release();
    }
};

// GET /api/v1/dashboard/ai-analytics
export const getAiAnalytics = async (req, res) => {
    try {
        const [summaryRes, intentsRes, dailyRes] = await Promise.all([
            db.query(`
                SELECT
                    COUNT(*)::int AS total_chats,
                    COUNT(DISTINCT session_id)::int AS unique_sessions,
                    COUNT(*) FILTER (WHERE is_out_of_context = TRUE)::int AS out_of_context_count,
                    COUNT(*) FILTER (WHERE needs_whatsapp_redirect = TRUE)::int AS whatsapp_redirect_count,
                    ROUND(COALESCE(AVG(intent_confidence), 0)::numeric, 4)::float AS avg_intent_confidence
                FROM ai_chat_histories
            `),
            db.query(`
                SELECT
                    COALESCE(intent, 'unknown') AS intent,
                    COUNT(*)::int AS total,
                    ROUND(COALESCE(AVG(intent_confidence), 0)::numeric, 4)::float AS avg_confidence
                FROM ai_chat_histories
                GROUP BY COALESCE(intent, 'unknown')
                ORDER BY total DESC
            `),
            db.query(`
                SELECT
                    TO_CHAR(created_at, 'YYYY-MM-DD') AS date,
                    COUNT(*)::int AS total_chats,
                    COUNT(DISTINCT session_id)::int AS unique_sessions
                FROM ai_chat_histories
                WHERE created_at >= CURRENT_DATE - INTERVAL '30 days'
                GROUP BY TO_CHAR(created_at, 'YYYY-MM-DD')
                ORDER BY date ASC
            `)
        ]);

        return res.json({
            status: 'success',
            data: {
                summary: summaryRes.rows[0],
                by_intent: intentsRes.rows,
                daily_activity: dailyRes.rows
            }
        });
    } catch (err) {
        console.error('getAiAnalytics error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat analitik AI Chatbot.' });
    }
};