import Joi from 'joi';
import { nanoid } from 'nanoid';
import db from '../config/database.js';

const manualSaleSchema = Joi.object({
    transaction_date: Joi.date().required(),
    customer_name: Joi.string().min(1).max(100).required(),
    whatsapp: Joi.string().max(40).allow('', null),
    is_consent_given: Joi.boolean().default(false),
    consent_timestamp: Joi.date().iso().allow('', null),
    order_type: Joi.string().valid('Bouquet', 'Event', 'Custom', 'Arrangement').required(),
    amount: Joi.number().integer().positive().required(),
    shipping_fee: Joi.number().integer().min(0).default(0),
    status: Joi.string().valid('pending', 'completed', 'cancelled').default('completed'),
    payment_method: Joi.string().max(30).allow('', null),
    payment_reference: Joi.string().max(120).allow('', null),
    notes: Joi.string().allow('', null),
    items: Joi.array().items(
        Joi.object({
            product_id: Joi.string().allow('', null),
            product_name: Joi.string().min(1).max(150).required(),
            quantity: Joi.number().integer().min(1).required(),
            unit_price: Joi.number().integer().min(0).required()
        })
    ).optional()
});

const orderStatusSchema = Joi.object({
    status: Joi.string().valid('completed', 'cancelled', 'pending').required(),
    cancel_reason: Joi.string().max(300).allow('', null),
    payment_method: Joi.string().max(30).allow('', null),
    payment_reference: Joi.string().max(120).allow('', null)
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
                o.is_consent_given,
                o.consent_timestamp,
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

// POST /api/v1/dashboard/sales (Catat penjualan manual ke orders + order_items + consent UU PDP)
export const recordManualSale = async (req, res) => {
    const { error, value } = manualSaleSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const {
        transaction_date,
        customer_name,
        whatsapp,
        is_consent_given,
        consent_timestamp,
        order_type,
        amount,
        shipping_fee,
        status,
        payment_method,
        payment_reference,
        notes,
        items
    } = value;

    const orderId = `ord-${nanoid(10)}`;
    const totalPrice = amount + shipping_fee;
    const resolvedConsentTimestamp = is_consent_given
        ? consent_timestamp || new Date().toISOString()
        : null;

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        await client.query(
            `INSERT INTO orders (
                id, admin_id, customer_name, whatsapp, is_consent_given, consent_timestamp,
                order_date, date_quality, shipping_fee, total_price, status,
                payment_method, payment_reference, notes, data_source, is_historical
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'original', $8, $9, $10, $11, $12, $13, 'pos_manual', FALSE)`,
            [
                orderId,
                req.user.id,
                customer_name,
                whatsapp || null,
                Boolean(is_consent_given),
                resolvedConsentTimestamp,
                transaction_date,
                shipping_fee,
                totalPrice,
                status || 'completed',
                payment_method || null,
                payment_reference || null,
                notes || null
            ]
        );

        if (Array.isArray(items) && items.length > 0) {
            for (const line of items) {
                const itemId = `itm-${nanoid(10)}`;
                await client.query(
                    `INSERT INTO order_items (id, order_id, product_id, product_name_snapshot, quantity, price_at_purchase)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [
                        itemId,
                        orderId,
                        line.product_id || null,
                        line.product_name,
                        line.quantity,
                        line.unit_price
                    ]
                );
            }
        } else {
            const itemId = `itm-${nanoid(10)}`;
            await client.query(
                `INSERT INTO order_items (id, order_id, product_id, product_name_snapshot, quantity, price_at_purchase)
                 VALUES ($1, $2, NULL, $3, 1, $4)`,
                [itemId, orderId, order_type, amount]
            );
        }

        await client.query('COMMIT');

        return res.status(201).json({
            status: 'success',
            message: 'Penjualan manual berhasil dicatat.',
            data: {
                id: orderId,
                total_price: totalPrice,
                status: status || 'completed',
                is_consent_given: Boolean(is_consent_given),
                consent_timestamp: resolvedConsentTimestamp
            }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('recordManualSale error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mencatat penjualan manual.' });
    } finally {
        client.release();
    }
};

// PUT /api/v1/dashboard/orders/:id/status (Konfirmasi pembayaran / Batalkan pesanan)
export const updateOrderStatus = async (req, res) => {
    const { error, value } = orderStatusSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { id } = req.params;
    const { status, cancel_reason, payment_method, payment_reference } = value;

    try {
        const { rows, rowCount } = await db.query(
            `UPDATE orders
             SET status = $1,
                 cancel_reason = COALESCE($2, cancel_reason),
                 payment_method = COALESCE($3, payment_method),
                 payment_reference = COALESCE($4, payment_reference),
                 notes = CASE
                     WHEN $1 = 'cancelled' AND $2 IS NOT NULL AND TRIM($2) != ''
                     THEN TRIM(CONCAT(COALESCE(notes, ''), CASE WHEN COALESCE(notes, '') = '' THEN '' ELSE ' | ' END, '[Dibatalkan: ', $2, ']'))
                     ELSE notes
                 END
             WHERE id = $5
             RETURNING id, status, cancel_reason, payment_method, payment_reference`,
            [
                status,
                cancel_reason || null,
                payment_method || null,
                payment_reference || null,
                id
            ]
        );

        if (rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Transaksi tidak ditemukan.' });
        }

        return res.json({
            status: 'success',
            message: status === 'cancelled'
                ? 'Pesanan berhasil dibatalkan.'
                : 'Status transaksi berhasil diperbarui.',
            data: rows[0]
        });
    } catch (err) {
        console.error('updateOrderStatus error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memperbarui status transaksi.' });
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

// GET /api/v1/dashboard/top-products?limit=10&start_date=&end_date=
export const getTopProducts = async (req, res) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 50);
    const conditions = ["o.status != 'cancelled'", "oi.product_name_snapshot IS NOT NULL", "TRIM(oi.product_name_snapshot) != ''"];
    const params = [];

    if (req.query.start_date) {
        params.push(req.query.start_date);
        conditions.push(`o.order_date >= $${params.length}`);
    }
    if (req.query.end_date) {
        params.push(req.query.end_date);
        conditions.push(`o.order_date <= $${params.length}`);
    }

    const limitIdx = params.length + 1;

    try {
        const { rows } = await db.query(
            `SELECT
                COALESCE(p.name, oi.product_name_snapshot) AS product_name,
                oi.product_id,
                COALESCE(SUM(COALESCE(oi.quantity, 1)), 0)::int AS total_sold,
                COUNT(DISTINCT o.id)::int AS order_count,
                COALESCE(SUM(COALESCE(oi.quantity, 1) * COALESCE(oi.price_at_purchase, 0)), 0)::bigint AS total_revenue
             FROM order_items oi
             JOIN orders o ON o.id = oi.order_id
             LEFT JOIN products p ON p.id = oi.product_id
             WHERE ${conditions.join(' AND ')}
             GROUP BY COALESCE(p.name, oi.product_name_snapshot), oi.product_id
             ORDER BY total_sold DESC, total_revenue DESC
             LIMIT $${limitIdx}`,
            [...params, limit]
        );

        const data = rows.map((row) => ({
            ...row,
            total_revenue: Number(row.total_revenue)
        }));

        return res.json({ status: 'success', data });
    } catch (err) {
        console.error('getTopProducts error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar produk terlaris.' });
    }
};

// GET /api/v1/dashboard/revenue/daily?days=30
export const getDailyRevenue = async (req, res) => {
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 1), 365);

    try {
        const { rows } = await db.query(
            `SELECT
                TO_CHAR(order_date, 'YYYY-MM-DD') AS date,
                COUNT(*)::int AS total_orders,
                COALESCE(SUM(total_price), 0)::bigint AS total_revenue,
                COALESCE(SUM(shipping_fee), 0)::bigint AS total_shipping_fee
             FROM orders
             WHERE status != 'cancelled'
               AND order_date IS NOT NULL
               AND order_date >= CURRENT_DATE - ($1 || ' days')::INTERVAL
             GROUP BY TO_CHAR(order_date, 'YYYY-MM-DD')
             ORDER BY date ASC`,
            [days]
        );

        const data = rows.map((row) => ({
            date: row.date,
            total_orders: row.total_orders,
            total_revenue: Number(row.total_revenue),
            total_shipping_fee: Number(row.total_shipping_fee)
        }));

        return res.json({ status: 'success', data });
    } catch (err) {
        console.error('getDailyRevenue error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat tren pendapatan harian.' });
    }
};