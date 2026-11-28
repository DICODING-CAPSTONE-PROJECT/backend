import Joi from 'joi';
import { nanoid } from 'nanoid';
import db from '../config/database.js';

const eventSchema = Joi.object({
    title: Joi.string().min(3).max(150).required(),
    event_type: Joi.string().valid('Bulanan', 'Harian').required(),
    event_date: Joi.date().required(),
    start_time: Joi.string().required(),
    end_time: Joi.string().required(),
    quota_max: Joi.number().integer().min(1).required(),
    price: Joi.number().integer().min(0).required(),
    image_url: Joi.string().uri().allow('', null)
});

const participantSchema = Joi.object({
    event_id: Joi.string().max(50).required(),
    participant_name: Joi.string().min(2).max(100).required(),
    email: Joi.string().email().required(),
    whatsapp: Joi.string().min(10).max(20).required(),
    ticket_qty: Joi.number().integer().min(1).default(1)
});

// --- EVENTS ---
export const getEvents = async (req, res) => {
    try {
        const { rows } = await db.query('SELECT * FROM events ORDER BY event_date ASC');
        return res.json({ status: 'success', data: rows });
    } catch (err) {
        console.error('getEvents error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar event.' });
    }
};

export const createEvent = async (req, res) => {
    const { error, value } = eventSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { title, event_type, event_date, start_time, end_time, quota_max, price, image_url } = value;
    const id = `evt-${nanoid(10)}`;

    try {
        const { rows } = await db.query(
            `INSERT INTO events (
                id, title, event_type, event_date, start_time, end_time, quota_max, price, image_url
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             RETURNING *`,
            [id, title, event_type, event_date, start_time, end_time, quota_max, price, image_url || null]
        );
        return res.status(201).json({
            status: 'success',
            message: 'Event berhasil ditambahkan.',
            data: rows[0]
        });
    } catch (err) {
        console.error('createEvent error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menambah event.' });
    }
};

export const updateEvent = async (req, res) => {
    const { error, value } = eventSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { id } = req.params;
    const { title, event_type, event_date, start_time, end_time, quota_max, price, image_url } = value;

    try {
        const { rows, rowCount } = await db.query(
            `UPDATE events
             SET title = $1,
                 event_type = $2,
                 event_date = $3,
                 start_time = $4,
                 end_time = $5,
                 quota_max = $6,
                 price = $7,
                 image_url = $8,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $9
             RETURNING *`,
            [title, event_type, event_date, start_time, end_time, quota_max, price, image_url || null, id]
        );

        if (rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Event tidak ditemukan.' });
        }

        return res.json({
            status: 'success',
            message: 'Event berhasil diperbarui.',
            data: rows[0]
        });
    } catch (err) {
        console.error('updateEvent error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memperbarui event.' });
    }
};

export const deleteEvent = async (req, res) => {
    try {
        const result = await db.query('DELETE FROM events WHERE id = $1', [req.params.id]);
        if (result.rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Event tidak ditemukan.' });
        }
        return res.json({ status: 'success', message: 'Event berhasil dihapus.' });
    } catch (err) {
        console.error('deleteEvent error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus event.' });
    }
};

// --- PARTICIPANTS ---
export const getParticipants = async (req, res) => {
    try {
        const { rows } = await db.query(`
            SELECT p.*, e.title AS event_title
            FROM event_participants p
            JOIN events e ON p.event_id = e.id
            ORDER BY p.registration_date DESC
        `);
        return res.json({ status: 'success', data: rows });
    } catch (err) {
        console.error('getParticipants error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar peserta.' });
    }
};

export const registerParticipant = async (req, res) => {
    const { error, value } = participantSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { event_id, participant_name, email, whatsapp, ticket_qty } = value;
    const participantId = `prt-${nanoid(10)}`;

    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const { rows: events } = await client.query(
            'SELECT quota_max, quota_filled FROM events WHERE id = $1 FOR UPDATE',
            [event_id]
        );

        if (events.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ status: 'error', message: 'Event tidak ditemukan.' });
        }

        const event = events[0];
        if (event.quota_filled + ticket_qty > event.quota_max) {
            await client.query('ROLLBACK');
            return res.status(400).json({ status: 'error', message: 'Kuota event tidak mencukupi.' });
        }

        const { rows } = await client.query(
            `INSERT INTO event_participants (id, event_id, participant_name, email, whatsapp, ticket_qty)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [participantId, event_id, participant_name, email, whatsapp, ticket_qty]
        );

        await client.query(
            'UPDATE events SET quota_filled = quota_filled + $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
            [ticket_qty, event_id]
        );

        await client.query('COMMIT');

        return res.status(201).json({
            status: 'success',
            message: 'Pendaftaran event berhasil.',
            data: rows[0]
        });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('registerParticipant error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mendaftar event.' });
    } finally {
        client.release();
    }
};

export const updatePaymentStatus = async (req, res) => {
    const { payment_status } = req.body;
    if (!['Paid', 'Pending', 'Failed'].includes(payment_status)) {
        return res.status(400).json({ status: 'error', message: 'Status pembayaran tidak valid.' });
    }

    try {
        const result = await db.query(
            'UPDATE event_participants SET payment_status = $1 WHERE id = $2',
            [payment_status, req.params.id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Peserta tidak ditemukan.' });
        }

        return res.json({ status: 'success', message: 'Status pembayaran berhasil diperbarui.' });
    } catch (err) {
        console.error('updatePaymentStatus error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengubah status pembayaran.' });
    }
};

export const deleteParticipant = async (req, res) => {
    const client = await db.connect();
    try {
        await client.query('BEGIN');

        const { rows } = await client.query(
            'DELETE FROM event_participants WHERE id = $1 RETURNING event_id, ticket_qty',
            [req.params.id]
        );

        if (rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ status: 'error', message: 'Peserta tidak ditemukan.' });
        }

        const { event_id, ticket_qty } = rows[0];
        await client.query(
            `UPDATE events
             SET quota_filled = GREATEST(quota_filled - $1, 0), updated_at = CURRENT_TIMESTAMP
             WHERE id = $2`,
            [ticket_qty, event_id]
        );

        await client.query('COMMIT');
        return res.json({ status: 'success', message: 'Peserta berhasil dihapus.' });
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('deleteParticipant error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus peserta.' });
    } finally {
        client.release();
    }
};