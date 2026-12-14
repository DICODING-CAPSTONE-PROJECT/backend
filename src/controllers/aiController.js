import axios from 'axios';
import Joi from 'joi';
import { nanoid } from 'nanoid';
import db from '../config/database.js';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';

const chatSchema = Joi.object({
    session_id: Joi.string().max(100).optional(),
    message: Joi.string().trim().min(1).max(1000).required(),
    top_k: Joi.number().integer().min(1).max(10).default(5)
});


export const sendChat = async (req, res) => {
    const { error, value } = chatSchema.validate(req.body);
    if (error) {
        return res.status(400).json({
            status: 'error',
            message: 'Pesan tidak valid atau terlalu panjang (maksimal 1000 karakter).'
        });
    }

    const { message, top_k } = value;
    const sessionId = value.session_id || `sesi-${nanoid(10)}`;

    try {
        const { data: aiData } = await axios.post(
            `${AI_SERVICE_URL}/api/v1/chat`,
            { session_id: sessionId, message, top_k },
            { timeout: 20000 }
        );

        const chatId = `chat-${nanoid(10)}`;

        // Pisahkan try/catch DB agar balasan AI tetap terkirim meski log DB bermasalah
        try {
            await db.query(
                `INSERT INTO ai_chat_histories (
                    id, session_id, user_prompt, ai_response, recommended_product_id,
                    intent, intent_confidence, is_out_of_context, slots,
                    missing_slots, needs_whatsapp_redirect, turn_count
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
                [
                    chatId,
                    aiData.session_id || sessionId,
                    message,
                    aiData.reply,
                    null,
                    aiData.intent ?? null,
                    aiData.intent_confidence ?? null,
                    Boolean(aiData.is_out_of_context),
                    aiData.slots ? JSON.stringify(aiData.slots) : null,
                    aiData.missing_slots ? JSON.stringify(aiData.missing_slots) : null,
                    Boolean(aiData.needs_whatsapp_redirect),
                    aiData.turn_count ?? 1
                ]
            );
        } catch (dbErr) {
            console.error('Gagal menyimpan riwayat chat ke DB:', dbErr.message);
        }

        return res.json({
            status: 'success',
            data: {
                chat_id: chatId,
                session_id: aiData.session_id,
                reply: aiData.reply,
                intent: aiData.intent,
                intent_confidence: aiData.intent_confidence,
                is_out_of_context: aiData.is_out_of_context,
                slots: aiData.slots,
                missing_slots: aiData.missing_slots,
                sources: aiData.sources,
                needs_whatsapp_redirect: aiData.needs_whatsapp_redirect,
                whatsapp_url: aiData.whatsapp_url,
                turn_count: aiData.turn_count
            }
        });
    } catch (err) {
        console.error('AI Service Error:', err.message);

        if (err.response?.status === 422) {
            return res.status(422).json({
                status: 'error',
                message: 'Format pesan tidak dapat diproses oleh layanan AI.'
            });
        }

        if (err.code === 'ECONNABORTED') {
            return res.status(504).json({
                status: 'error',
                message: 'Layanan Floral Assistant sedang sibuk dan membutuhkan waktu terlalu lama. Silakan coba lagi.'
            });
        }

        if (err.code === 'ECONNREFUSED' || !err.response) {
            return res.status(503).json({
                status: 'error',
                message: 'Layanan AI Chatbot sedang tidak tersedia sementara waktu. Silakan hubungi admin via WhatsApp.'
            });
        }

        return res.status(502).json({
            status: 'error',
            message: 'Terjadi kendala pada layanan AI Chatbot. Silakan coba beberapa saat lagi.'
        });
    }
};

export const getChatSession = async (req, res) => {
    const { sessionId } = req.params;
    try {
        const { rows } = await db.query(
            `SELECT id, session_id, user_prompt, ai_response, intent, intent_confidence, needs_whatsapp_redirect, created_at
             FROM ai_chat_histories
             WHERE session_id = $1
             ORDER BY created_at ASC`,
            [sessionId]
        );
        return res.json({ status: 'success', data: rows });
    } catch (err) {
        console.error('getChatSession error:', err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat riwayat percakapan.' });
    }
};

// 3. DELETE /api/v1/ai/sessions/:sessionId
export const resetChatSession = async (req, res) => {
    const { sessionId } = req.params;
    try {
        await axios.delete(`${AI_SERVICE_URL}/api/v1/sessions/${sessionId}`, { timeout: 10000 });
        return res.json({ status: 'success', message: 'Sesi percakapan berhasil direset.' });
    } catch (err) {
        console.error('AI Reset Session Error:', err.message);
        return res.status(502).json({ status: 'error', message: 'Gagal mereset sesi di layanan AI.' });
    }
};

export const checkAiHealth = async (req, res) => {
    try {
        const { data } = await axios.get(`${AI_SERVICE_URL}/api/v1/health`, { timeout: 5000 });
        return res.json({ status: 'success', data });
    } catch (err) {
        return res.status(503).json({ status: 'error', message: 'Layanan AI offline.' });
    }
};