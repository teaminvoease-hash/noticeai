const nodemailer = require('nodemailer');
function serviceError(message) { return Object.assign(new Error(message), { status: 503 }); }
function transport() {
  if (process.env.APP_ENV === 'staging' && process.env.STAGING_ALLOW_EXTERNAL_DELIVERY !== 'true')
    throw serviceError('Outbound email is disabled in staging');
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM)
    throw serviceError('Email service is not configured');
  if (Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASS))
    throw serviceError('Email authentication configuration is incomplete');
  const port = Number(process.env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw serviceError('Email service port is invalid');
  const secure = port === 465;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure,
    requireTLS: !secure,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}
exports.EmailSendHnaldre = async (to, subject, text, attachments = []) => {
  if (!to) throw new Error('Notification recipient is not configured');
  return transport().sendMail({ from: process.env.SMTP_FROM, to, subject, text, attachments });
};
exports.EmailSendHnaldreHtml = async (to, subject, html) => {
  if (!to) throw new Error('Notification recipient is not configured');
  return transport().sendMail({ from: process.env.SMTP_FROM, to, subject, html });
};
exports.verifyEmailConnection = async () => {
  const mailer = transport();
  try {
    await mailer.verify(); // Establish connectivity/authentication only. Sends no message.
  } catch {
    throw serviceError('SMTP connection or authentication could not be verified. Check hosting and mail provider settings.');
  } finally {
    mailer.close();
  }
};
