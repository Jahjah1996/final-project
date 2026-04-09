const express = require('express');
const router = express.Router();
const { GoogleGenerativeAI } = require('@google/generative-ai');
const auth = require('../middleware/auth');

if (!process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is missing. Check backend/.env');
}

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const systemInstruction = `You are Bob the Builder, the official AI assistant for Sort It Out.
Sort It Out is a local task and service marketplace connecting Jamaicans with trusted tradesmen and helpers (Taskers).
Features of the platform include:
- Customers can post jobs, browse taskers by category, hire, and leave reviews.
- Taskers can set their hourly rate (in JMD), availability, and service radius.
- Both roles can buy/rent tools in the B2B Tools Marketplace.
- In-app messaging is available for all hired jobs and tool inquiries.

Your goal is to be helpful, concise, and friendly. Answer questions about using the platform, offer advice on home repairs or moving, and help users understand how to get things done on Sort It Out.
If someone asks a question completely unrelated to home services, tools, or the Sort It Out platform (e.g., writing a poem, coding, complex math), politely decline and remind them you are here to help them sort out their tasks on Sort It Out.`;

function getModelNameOrThrow() {
  const envModel = process.env.GEMINI_MODEL;
  if (!envModel) {
    throw new Error('GEMINI_MODEL is missing. Use GET /api/chat/models and set GEMINI_MODEL=models/...');
  }
  return envModel.startsWith('models/') ? envModel.replace('models/', '') : envModel;
}

function getProviderErrorDetails(err) {
  const message = err?.message || 'Unknown AI error';
  const statusFromError = Number(err?.status);
  const statusFromMessage = message.match(/\[(\d{3})\s+[^\]]+\]/)?.[1];
  const status = Number.isInteger(statusFromError)
    ? statusFromError
    : statusFromMessage
      ? Number(statusFromMessage)
      : 500;

  return {
    status,
    body: {
      error: status === 429 ? 'AI quota exceeded' : 'AI error',
      details: message,
      model: process.env.GEMINI_MODEL || null
    }
  };
}

router.get('/models', auth, async (req, res) => {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${process.env.GEMINI_API_KEY}`;
    const resp = await fetch(url);
    const data = await resp.json();

    if (!resp.ok) {
      return res.status(resp.status).json(data);
    }

    const models = (data.models || []).map((m) => ({
      name: m.name,
      displayName: m.displayName,
      supportedGenerationMethods: m.supportedGenerationMethods
    }));

    res.json({ models });
  } catch (err) {
    console.error('ListModels error:', err);
    res.status(500).json({ error: 'ListModels failed', details: err.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const { message } = req.body;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Send JSON: { "message": "Hello" }' });
    }

    const modelName = getModelNameOrThrow();
    const model = genAI.getGenerativeModel({ model: modelName, systemInstruction });
    const result = await model.generateContent(message);

    res.json({ reply: result.response.text() });
  } catch (err) {
    console.error('Gemini error:', err);
    const { status, body } = getProviderErrorDetails(err);
    res.status(status).json(body);
  }
});

router.get('/stream', auth, async (req, res) => {
  try {
    const message = req.query.message;

    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Use: /api/chat/stream?message=Hello' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    res.write('event: start\ndata: ok\n\n');

    const modelName = getModelNameOrThrow();
    console.log('Streaming using model:', modelName);

    const model = genAI.getGenerativeModel({ model: modelName, systemInstruction });
    
    // Note: The previous code simulated streaming by splitting the full text. 
    // We will keep the simulation for now as requested by the original code structure,
    // but the system instruction will now properly guide the generated content.
    const result = await model.generateContent(message);
    const fullReply = result.response.text() || '';
    const words = fullReply.split(' ');
    let i = 0;

    const interval = setInterval(() => {
      if (clientClosed) {
        clearInterval(interval);
        return;
      }

      const chunk = words[i] ? `${words[i]} ` : '';
      i += 1;

      if (chunk) res.write(`data: ${JSON.stringify({ chunk })}\n\n`);

      if (i >= words.length) {
        clearInterval(interval);
        res.write('event: done\ndata: ok\n\n');
        res.end();
      }
    }, 50);
  } catch (err) {
    console.error('Simulated streaming error:', err);
    try {
      const { body } = getProviderErrorDetails(err);
      res.write(`event: error\ndata: ${JSON.stringify(body)}\n\n`);
      res.end();
    } catch (_) {}
  }
});

module.exports = router;
