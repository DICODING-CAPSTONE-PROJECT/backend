import Joi from 'joi';
import db from '../config/database.js';

const eventSchema = Joi.object({
    title: Joi.string().min(3).max(150).required(),
    event_type: Joi.string().valid('Bulanan', 'Harian').required(),
    event_date: Joi.date().required(),
    start_time: Joi.string().required(),
    end_time: Joi.string().required(),
    quota_max: Joi.number().integer().min(1).required(),
    price: Joi.number().min(0).required(),
    image_url: Joi.string().uri().allow('', null)
});

const participantSchema = Joi.object({
    event_id: Joi.number().integer().required(),
    participant_name: Joi.string().min(2).max(100).required(),
    email: Joi.string().email().required(),
    whatsapp: Joi.string().min(10).max(20).required(),
    ticket_qty: Joi.number().integer().min(1).default(1)
});

// --- EVENTS ---
export const getEvents = async (req, res) => {
    try {
        const [events] = await db.query('SELECT * FROM events ORDER BY event_date ASC');
        return res.json({ status: 'success', data: events });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar event.' });
    }
};

export const createEvent = async (req, res) => {
    const { error, value } = eventSchema.validate(req.body);
    if (error) return res.status(400).json({ status: 'error', message: error.details[0].message });

    const { title, event_type, event_date, start_time, end_time, quota_max, price, image_url } = value;
    try {
        await db.query(
            'INSERT INTO events (title, event_type, event_date, start_time, end_time, quota_max, price, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [title, event_type, event_date, start_time, end_time, quota_max, price, image_url || null]
        );
        return res.status(201).json({ status: 'success', message: 'Event berhasil ditambahkan.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal menambah event.' });
    }
};

export const updateEvent = async (req, res) => {
    const { error, value } = eventSchema.validate(req.body);
    if (error) return res.status(400).json({ status: 'error', message: error.details[0].message });

    const { id } = req.params;
    const { title, event_type, event_date, start_time, end_time, quota_max, price, image_url } = value;
    try {
        const [result] = await db.query(
            'UPDATE events SET title=?, event_type=?, event_date=?, start_time=?, end_time=?, quota_max=?, price=?, image_url=? WHERE id=?',
            [title, event_type, event_date, start_time, end_time, quota_max, price, image_url || null, id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Event tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Event berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memperbarui event.' });
    }
};

export const deleteEvent = async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM events WHERE id = ?', [req.params.id]);
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Event tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Event berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus event.' });
    }
};

// --- PARTICIPANTS ---
export const getParticipants = async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT p.*, e.title AS event_title
            FROM event_participants p
            JOIN events e ON p.event_id = e.id
            ORDER BY p.registration_date DESC
        `);
        return res.json({ status: 'success', data: rows });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar peserta.' });
    }
};

export const registerParticipant = async (req, res) => {
    const { error, value } = participantSchema.validate(req.body);
    if (error) return res.status(400).json({ status: 'error', message: error.details[0].message });

    const { event_id, participant_name, email, whatsapp, ticket_qty } = value;
    try {
        const [[event]] = await db.query('SELECT quota_max, quota_filled FROM events WHERE id = ?', [event_id]);
        if (!event) return res.status(404).json({ status: 'error', message: 'Event tidak ditemukan.' });
        if (event.quota_filled + ticket_qty > event.quota_max) {
            return res.status(400).json({ status: 'error', message: 'Kuota event tidak mencukupi.' });
        }

        await db.query(
            'INSERT INTO event_participants (event_id, participant_name, email, whatsapp, ticket_qty) VALUES (?, ?, ?, ?, ?)',
            [event_id, participant_name, email, whatsapp, ticket_qty]
        );
        await db.query('UPDATE events SET quota_filled = quota_filled + ? WHERE id = ?', [ticket_qty, event_id]);

        return res.status(201).json({ status: 'success', message: 'Pendaftaran event berhasil.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal mendaftar event.' });
    }
};

export const updatePaymentStatus = async (req, res) => {
    const { payment_status } = req.body;
    if (!['Paid', 'Pending', 'Failed'].includes(payment_status)) {
        return res.status(400).json({ status: 'error', message: 'Status pembayaran tidak valid.' });
    }

    try {
        const [result] = await db.query(
            'UPDATE event_participants SET payment_status = ? WHERE id = ?',
            [payment_status, req.params.id]
        );
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Peserta tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Status pembayaran berhasil diperbarui.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal mengubah status pembayaran.' });
    }
};

export const deleteParticipant = async (req, res) => {
    try {
        const [result] = await db.query('DELETE FROM event_participants WHERE id = ?', [req.params.id]);
        if (result.affectedRows === 0) return res.status(404).json({ status: 'error', message: 'Peserta tidak ditemukan.' });
        return res.json({ status: 'success', message: 'Peserta berhasil dihapus.' });
    } catch (err) {
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus peserta.' });
    }
};