import jwt from 'jsonwebtoken';

export const verifyAdmin = (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        const token = authHeader && authHeader.split(' ')[1];

        if (!token) {
            return res.status(401).json({ status: 'error', message: 'Akses ditolak. Token tidak ditemukan.' });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(401).json({ status: 'error', message: 'Token tidak valid atau kedaluwarsa.' });
    }
};

export const verifySuperAdmin = (req, res, next) => {
    verifyAdmin(req, res, () => {
        // Nilai role harus sama dengan CHECK di tabel users: 'superadmin'
        if (req.user.role !== 'superadmin') {
            return res.status(403).json({ status: 'error', message: 'Akses ditolak. Khusus Super Admin.' });
        }
        next();
    });
};