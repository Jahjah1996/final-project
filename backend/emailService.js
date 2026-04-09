const nodemailer = require('nodemailer');

let transporter = null;

async function initTransporter() {
  if (transporter) return transporter;

  try {
    // Check if real SMTP credentials exist in env (e.g. SMTP_HOST, SMTP_USER, SMTP_PASS)
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 587,
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      });
      console.log('[EmailService] Using Production SMTP server');
    } else {
      // Fallback: Generate Ethereal test account dynamically for local dev testing
      const testAccount = await nodemailer.createTestAccount();
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass
        }
      });
      console.log('[EmailService] Using Ethereal Test SMTP server');
    }
  } catch (err) {
    console.error('[EmailService] Failed to initialize transporter:', err);
  }
  return transporter;
}

/**
 * Sends a functional email. Logs a preview URL in the console if using Ethereal.
 * 
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} text - Plain text body
 * @param {string} html - HTML body
 */
async function sendEmail(to, subject, text, html) {
  try {
    const tp = await initTransporter();
    if (!tp) return;

    const info = await tp.sendMail({
      from: '"TradeConnect Platform" <noreply@tradeconnect.localhost>',
      to,
      subject,
      text,
      html: html || `<p>${text}</p>`
    });

    console.log(`[EmailService] Email sent to %s: %s`, to, info.messageId);

    // If using ethereal, log the preview URL specifically so devs can see the message content
    if (info.messageId && nodemailer.getTestMessageUrl(info)) {
      console.log(`[EmailService] 📧 Preview URL: %s`, nodemailer.getTestMessageUrl(info));
    }
  } catch (err) {
    console.error(`[EmailService] Failed to send email to ${to}:`, err.message);
  }
}

module.exports = {
  sendEmail
};
