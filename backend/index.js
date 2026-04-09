require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const configuredGeminiModel = process.env.GEMINI_MODEL || '(not set)';

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Global Rate Limiter
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200, // Limit each IP to 200 requests per `window`
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', globalLimiter);

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Optional: quick health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'TradeConnect API' });
});

// Routes
app.use('/api/users', require('./routes/users'));
app.use('/api/jobs', require('./routes/jobs'));
app.use('/api/tools', require('./routes/tools'));
app.use('/api/taskers', require('./routes/taskers'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/customers', require('./routes/customers'));
  // Deleted auth.js import to deduplicate register/login — use /api/users instead
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/payments', require('./routes/payments'));
app.use('/api/upload', require('./routes/upload'));
app.use('/api/reports', require('./routes/reports'));

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[GlobalErrorHandler]', err.stack);
  res.status(500).json({ error: 'Internal Server Error', details: process.env.NODE_ENV === 'development' ? err.message : undefined });
});

app.listen(PORT, () => {
  console.log(`TradeConnect API running on http://localhost:${PORT}`);
  console.log('GEMINI_API_KEY present:', !!process.env.GEMINI_API_KEY);
  console.log('GEMINI_MODEL configured:', configuredGeminiModel);
});
