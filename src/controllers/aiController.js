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

// 1. POST /api/v1/ai/chat
export const sendChat = async (req, res) => {
    const { error, value } = chatSchema.validate(req.body);
    if (error) {
        return res.status(400).json({ status: 'error', message: error.details[0].message });
    }

    const { message, top_k } = value;
    const sessionId = value.session_id || `sesi-${nanoid(10)}`;

    try {
        // Panggil FastAPI RAG Chatbot
        const { data: aiData } = await axios.post(
            `${AI_SERVICE_URL}/api/v1/chat`,
            { session_id: sessionId, message, top_k },
            { timeout: 20000 }
        );

        // Simpan riwayat chat ke PostgreSQL (ai_chat_histories)
        const chatId = `chat-${nanoid(10)}`;
        await db.query(
            `INSERT INTO ai_chat_histories (id, session_id, user_prompt, ai_response, recommended_product_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [chatId, sessionId, message, aiData.reply, null]
        );

        // Kembalikan respons lengkap dari AI + chat_id database ke frontend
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
        // Teruskan error validasi 422 dari FastAPI jika ada
        if (err.response?.status === 422) {
            return res.status(422).json(err.response.data);
        }
        console.error('AI Service Error:', err.message);
        return res.status(502).json({
            status: 'error',
            message: 'Layanan AI Chatbot sedang tidak dapat dihubungi.'
        });
    }
};

// 2. GET /api/v1/ai/sessions/:sessionId (Ambil riwayat sesi dari DB atau FastAPI)
export const getChatSession = async (req, res) => {
    const { sessionId } = req.params;
    try {
        const { rows } = await db.query(
            `SELECT id, session_id, user_prompt, ai_response, created_at
             FROM ai_chat_histories
             WHERE session_id = $1
             ORDER BY created_at ASC`,
            [sessionId]
        );
        return res.json({ status: 'success', data: rows });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ status: 'error', message: 'Gagal memuat riwayat percakapan.' });
    }
};

// 3. DELETE /api/v1/ai/sessions/:sessionId (Reset state percakapan di FastAPI)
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