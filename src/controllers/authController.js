import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import Joi from 'joi';
import db from '../config/database.js';

const registerSchema = Joi.object({
    name: Joi.string().min(3).max(100),
    fullName: Joi.string().min(3).max(100),
    division: Joi.string().max(50).default('Florist'),
    email: Joi.string().email().required(),
    password: Joi.string().min(8).required(),
    confirmPassword: Joi.any().valid(Joi.ref('password')).optional().messages({
        'any.only': 'Password dan Confirm Password tidak cocok.'
    })
}).or('name', 'fullName');

const loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
});

export const registerAdmin = async (req, res) => {
    const { error, value } = registerSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const adminName = value.name || value.fullName;
    const { email, password, division } = value;

    try {
        const { rows: existing } = await db.query(
            'SELECT id FROM users WHERE email = $1',
            [email]
        );

        if (existing.length > 0) {
            return res.status(409).json({ status: 'error', message: 'Email sudah terdaftar.' });
        }

        const id = `usr-${crypto.randomUUID()}`;
        const hashedPassword = await bcrypt.hash(password, 10);

        const { rows } = await db.query(
            `INSERT INTO users (id, name, email, password, role, division)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, name, email, role, division, created_at`,
            [id, adminName, email, hashedPassword, 'admin', division]
        );

        return res.status(201).json({
            status: 'success',
            message: 'Akun Admin berhasil dibuat.',
            data: rows[0]
        });
    } catch (err) {
        console.error('registerAdmin error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mendaftarkan admin.' });
    }
};

export const loginAdmin = async (req, res) => {
    const { error, value } = loginSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { email, password } = value;

    try {
        const { rows: users } = await db.query(
            'SELECT id, name, email, password, role, division FROM users WHERE email = $1',
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({ status: 'error', message: 'Email atau password salah.' });
        }

        const user = users[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ status: 'error', message: 'Email atau password salah.' });
        }

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        return res.json({
            status: 'success',
            message: 'Login berhasil.',
            data: {
                token,
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    division: user.division
                }
            }
        });
    } catch (err) {
        console.error('loginAdmin error:', err);
        return res.status(500).json({ status: 'error', message: 'Terjadi kesalahan pada server.' });
    }
};

export const getCurrentAdmin = async (req, res) => {
    try {
        const { rows } = await db.query(
            'SELECT id, name, email, role, division, created_at FROM users WHERE id = $1',
            [req.user.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ status: 'error', message: 'Admin tidak ditemukan.' });
        }

        return res.json({ status: 'success', data: rows[0] });
    } catch (err) {
        console.error('getCurrentAdmin error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mengambil profil admin.' });
    }
};

export const getAllAdmins = async (req, res) => {
    try {
        const { rows } = await db.query(
            `SELECT id, name, email, role, division, created_at
             FROM users
             ORDER BY created_at DESC`
        );

        return res.json({ status: 'success', data: rows });
    } catch (err) {
        console.error('getAllAdmins error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat daftar akun admin.' });
    }
};

export const resetAdminPassword = async (req, res) => {
    const { id } = req.params;
    const tempPassword =
        req.body?.password && String(req.body.password).length >= 8
            ? String(req.body.password)
            : `Kale!${crypto.randomBytes(4).toString('hex')}`;

    try {
        const hashedPassword = await bcrypt.hash(tempPassword, 10);
        const { rows, rowCount } = await db.query(
            `UPDATE users
             SET password = $1
             WHERE id = $2
             RETURNING id, name, email`,
            [hashedPassword, id]
        );

        if (rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Akun admin tidak ditemukan.' });
        }

        return res.json({
            status: 'success',
            message: 'Password berhasil direset.',
            data: {
                ...rows[0],
                temporaryPassword: tempPassword
            }
        });
    } catch (err) {
        console.error('resetAdminPassword error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal mereset password.' });
    }
};

export const deleteAdmin = async (req, res) => {
    const { id } = req.params;

    if (id === req.user.id) {
        return res.status(400).json({ status: 'error', message: 'Tidak dapat menghapus akun sendiri.' });
    }

    try {
        const result = await db.query('DELETE FROM users WHERE id = $1', [id]);
        if (result.rowCount === 0) {
            return res.status(404).json({ status: 'error', message: 'Akun admin tidak ditemukan.' });
        }

        return res.json({ status: 'success', message: 'Akun admin berhasil dihapus.' });
    } catch (err) {
        console.error('deleteAdmin error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal menghapus akun admin.' });
    }
};