import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import nodemailer from 'nodemailer';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const SUBSCRIPTIONS_FILE = path.resolve(DATA_DIR, 'category-subscriptions.json');

const OTP_SECRET = process.env.OTP_SECRET || crypto.randomBytes(32).toString('hex');
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const ALLOWED_CATEGORIES = new Set([
  'Graphic Design',
  'Video Editing',
  'Social Media',
  'Tutoring',
  'Writing',
  'Web Basics',
  'Audio & Music',
]);

const CATEGORY_LABELS_RU: Record<string, string> = {
  'Graphic Design': 'Графический дизайн',
  'Video Editing': 'Видеомонтаж',
  'Social Media': 'Соцсети и контент',
  Tutoring: 'Помощь в учёбе',
  Writing: 'Тексты и редактура',
  'Web Basics': 'Веб-разработка',
  'Audio & Music': 'Аудио и музыка',
};

interface OtpRecord {
  hash: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

interface VerifiedEmailGrant {
  tokenHash: string;
  expiresAt: number;
}

interface StoredSubscription {
  uid: string;
  email: string;
  displayName: string;
  categories: string[];
  emailEnabled: boolean;
  updatedAt: string;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

const otpStore = new Map<string, OtpRecord>();
const verifiedEmailGrants = new Map<string, VerifiedEmailGrant>();
const notifyCooldowns = new Map<string, number>();

function loadFirebaseApiKey(): string {
  try {
    const configPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return parsed.apiKey || '';
  } catch {
    return '';
  }
}

const FIREBASE_API_KEY = loadFirebaseApiKey();

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 200;
}

function hashValue(email: string, value: string): string {
  return crypto.createHmac('sha256', OTP_SECRET).update(`${email}:${value}`).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function cleanEnv(name: string): string {
  const raw = process.env[name];
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function parseSender(rawFrom: string, fallbackEmail: string): { name: string; email: string } {
  const defaultName = 'VibeWorking';
  const match = rawFrom.match(/^\s*(.+?)\s*<([^>]+)>\s*$/);
  if (match) {
    const cleanName = match[1].replace(/^["']|["']$/g, '').trim() || defaultName;
    const cleanEmail = match[2].trim();
    if (isValidEmail(cleanEmail)) {
      return { name: cleanName, email: cleanEmail };
    }
  }
  if (isValidEmail(rawFrom)) {
    return { name: defaultName, email: rawFrom };
  }
  return { name: defaultName, email: fallbackEmail };
}

class SafeEmailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SafeEmailError';
  }
}

function getEmailProvider(): 'brevo' | 'smtp' | 'resend' | 'none' {
  if (cleanEnv('BREVO_API_KEY')) {
    return 'brevo';
  }
  if (cleanEnv('SMTP_HOST') && cleanEnv('SMTP_USER') && cleanEnv('SMTP_PASS')) {
    return 'smtp';
  }
  if (cleanEnv('RESEND_API_KEY')) {
    return 'resend';
  }
  return 'none';
}

async function sendRealEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const provider = getEmailProvider();
  const smtpFrom = cleanEnv('SMTP_FROM');
  const smtpUser = cleanEnv('SMTP_USER');
  const fromAddress =
    smtpFrom ||
    (provider === 'resend'
      ? 'VibeWorking <onboarding@resend.dev>'
      : smtpUser || 'VibeWorking <no-reply@vibeworking.ru>');

  if (provider === 'brevo') {
    const apiKey = cleanEnv('BREVO_API_KEY');
    const sender = parseSender(fromAddress, smtpUser || 'lugovskoi.danechka@yandex.ru');
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender,
        to: [{ email: params.to }],
        subject: params.subject,
        textContent: params.text,
        htmlContent: params.html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 401 || /key not found|unauthorized|invalid api key/i.test(errText)) {
        throw new SafeEmailError(
          'Неверный или недействительный ключ BREVO_API_KEY на сервере.'
        );
      }
      if (res.status === 400 && /sender|valid email|not validated/i.test(errText)) {
        throw new SafeEmailError(
          `Адрес отправителя (${sender.email}) не подтверждён в Brevo. Добавьте и подтвердите его в Settings -> Senders.`
        );
      }
      if (res.status === 429) {
        throw new SafeEmailError('Превышен лимит запросов к Brevo. Попробуйте позже.');
      }
      throw new SafeEmailError(`Почтовый сервис Brevo вернул ошибку (код ${res.status}).`);
    }
    return;
  }

  if (provider === 'smtp') {
    const port = Number(cleanEnv('SMTP_PORT') || 465);
    const secureEnv = cleanEnv('SMTP_SECURE');
    const secure = secureEnv !== '' ? secureEnv === 'true' : port === 465;
    const transporter = nodemailer.createTransport({
      host: cleanEnv('SMTP_HOST'),
      port,
      secure,
      auth: {
        user: smtpUser,
        pass: cleanEnv('SMTP_PASS'),
      },
    });
    try {
      await transporter.sendMail({
        from: fromAddress,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return;
    } catch (err) {
      const smtpErr = err as Error & { code?: string; responseCode?: number };
      if (smtpErr.code === 'EAUTH' || smtpErr.responseCode === 535) {
        throw new SafeEmailError(
          'Ошибка авторизации SMTP: проверьте логин (SMTP_USER) и пароль приложения (SMTP_PASS).'
        );
      }
      if (
        smtpErr.code === 'ECONNECTION' ||
        smtpErr.code === 'ECONNREFUSED' ||
        smtpErr.code === 'ETIMEDOUT' ||
        smtpErr.code === 'ENOTFOUND'
      ) {
        throw new SafeEmailError(
          'Не удалось подключиться к SMTP-серверу: проверьте SMTP_HOST и SMTP_PORT.'
        );
      }
      throw err;
    }
  }

  if (provider === 'resend') {
    const apiKey = cleanEnv('RESEND_API_KEY');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      if (res.status === 401 || /api key is invalid|missing api key|restricted/i.test(errText)) {
        throw new SafeEmailError(
          'Неверный или недействительный ключ RESEND_API_KEY на сервере (проверьте, что ключ скопирован полностью без кавычек и пробелов).'
        );
      }
      if (res.status === 403 && /testing emails|own email|verify a domain/i.test(errText)) {
        throw new SafeEmailError(
          'Resend с адресом onboarding@resend.dev отправляет письма только на вашу собственную почту (от аккаунта Resend). Для отправки другим людям подтвердите свой домен в Resend и задайте SMTP_FROM, либо используйте SMTP (Яндекс / Mail.ru / Gmail).'
        );
      }
      if ((res.status === 403 || res.status === 422) && /domain is not verified|invalid.*from/i.test(errText)) {
        throw new SafeEmailError(
          'Домен в SMTP_FROM не подтверждён в Resend. Подтвердите домен в Resend или удалите переменную SMTP_FROM для тестов на свою почту.'
        );
      }
      if (res.status === 429) {
        throw new SafeEmailError('Слишком много запросов к Resend. Попробуйте ещё раз через минуту.');
      }
      throw new SafeEmailError(`Почтовый сервис Resend вернул ошибку (код ${res.status}).`);
    }
    return;
  }

  throw new Error('EMAIL_NOT_CONFIGURED');
}

function readSubscriptions(): Record<string, StoredSubscription> {
  try {
    if (!fs.existsSync(SUBSCRIPTIONS_FILE)) return {};
    const raw = fs.readFileSync(SUBSCRIPTIONS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, StoredSubscription>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSubscriptions(data: Record<string, StoredSubscription>): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const resolved = path.resolve(SUBSCRIPTIONS_FILE);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  fs.writeFileSync(resolved, JSON.stringify(data, null, 2), 'utf8');
}

async function verifyFirebaseIdToken(req: Request): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || !FIREBASE_API_KEY) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email) return null;
    return {
      uid: user.localId,
      email: user.email.toLowerCase(),
      displayName: user.displayName || user.email.split('@')[0],
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

function getSafeBaseUrl(req: Request): string {
  const configured = cleanEnv('APP_URL');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`.replace(/\/$/, '');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  const allowedOrigins = cleanEnv('CORS_ORIGIN')
    .split(',')
    .map((s) => s.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);

  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && (allowedOrigins.includes(origin) || allowedOrigins.includes('*'))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/email/status', (_req: Request, res: Response) => {
    const provider = getEmailProvider();
    res.json({
      configured: provider !== 'none',
      provider,
    });
  });

  app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!isValidEmail(rawEmail)) {
      res.status(400).json({ ok: false, error: 'Укажите корректный адрес электронной почты.' });
      return;
    }

    if (getEmailProvider() === 'none') {
      res.status(503).json({
        ok: false,
        code: 'EMAIL_NOT_CONFIGURED',
        error:
          'На сервере ещё не заданы параметры почты (BREVO_API_KEY, SMTP_HOST/SMTP_USER/SMTP_PASS или RESEND_API_KEY).',
      });
      return;
    }

    const now = Date.now();
    const existing = otpStore.get(rawEmail);
    if (existing && now - existing.lastSentAt < OTP_COOLDOWN_MS) {
      const waitSec = Math.ceil((OTP_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({
        ok: false,
        error: `Код уже отправлен. Повторная отправка доступна через ${waitSec} сек.`,
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const hash = hashValue(rawEmail, code);

    try {
      await sendRealEmail({
        to: rawEmail,
        subject: `Код подтверждения VibeWorking: ${code}`,
        text: `Ваш 6-значный код для регистрации и входа в VibeWorking: ${code}\n\nКод действует 10 минут. Если вы не запрашивали код, просто проигнорируйте это письмо.`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;background:#ffffff;color:#111827">
            <div style="font-size:18px;font-weight:700;margin-bottom:8px">VibeWorking</div>
            <p style="margin:0 0 16px;font-size:14px;color:#4b5563">Ваш одноразовый код подтверждения электронной почты:</p>
            <div style="font-family:monospace;font-size:32px;font-weight:700;letter-spacing:6px;padding:16px;text-align:center;background:#eefbf5;border:1px solid #a8e8cd;border-radius:10px;color:#0c1f17">${code}</div>
            <p style="margin:16px 0 0;font-size:12px;color:#6b7280">Код действителен в течение 10 минут. Никому не передавайте этот код.</p>
          </div>
        `,
      });

      otpStore.set(rawEmail, {
        hash,
        expiresAt: now + OTP_TTL_MS,
        lastSentAt: now,
        attempts: 0,
      });

      res.json({ ok: true, cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000) });
    } catch (err) {
      const msg = err instanceof SafeEmailError ? err.message : undefined;
      console.error('Failed to send OTP email:', err instanceof Error ? err.message : err);
      res.status(502).json({
        ok: false,
        code: 'EMAIL_SEND_FAILED',
        error:
          msg ||
          'Не удалось отправить письмо с кодом. Проверьте настройки Brevo / SMTP / Resend на сервере.',
      });
    }
  });

  app.post('/api/auth/verify-otp', (req: Request, res: Response) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

    if (!isValidEmail(rawEmail) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ ok: false, error: 'Введите корректный 6-значный код из письма.' });
      return;
    }

    const record = otpStore.get(rawEmail);
    if (!record) {
      res.status(400).json({ ok: false, error: 'Код не найден. Запросите отправку нового кода.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(rawEmail);
      res.status(400).json({ ok: false, error: 'Срок действия кода истёк. Запросите новый код.' });
      return;
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(rawEmail);
      res.status(429).json({ ok: false, error: 'Превышено число попыток. Запросите новый код.' });
      return;
    }

    const candidateHash = hashValue(rawEmail, code);
    if (!safeEqualHex(candidateHash, record.hash)) {
      record.attempts += 1;
      otpStore.set(rawEmail, record);
      res.status(400).json({ ok: false, error: 'Неверный код подтверждения.' });
      return;
    }

    otpStore.delete(rawEmail);
    const verificationToken = crypto.randomBytes(24).toString('hex');
    verifiedEmailGrants.set(rawEmail, {
      tokenHash: hashValue(rawEmail, verificationToken),
      expiresAt: Date.now() + 15 * 60 * 1000,
    });

    res.json({ ok: true, verificationToken });
  });

  app.post('/api/subscriptions/sync', async (req: Request, res: Response) => {
    const user = await verifyFirebaseIdToken(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Требуется авторизация.' });
      return;
    }

    const rawCategories: unknown[] = Array.isArray(req.body?.categories) ? req.body.categories : [];
    const categories: string[] = Array.from(
      new Set<string>(
        rawCategories.filter(
          (item): item is string => typeof item === 'string' && ALLOWED_CATEGORIES.has(item)
        )
      )
    );
    const emailEnabled = req.body?.emailEnabled !== false;

    const all = readSubscriptions();
    if (categories.length === 0) {
      delete all[user.uid];
    } else {
      all[user.uid] = {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        categories,
        emailEnabled,
        updatedAt: new Date().toISOString(),
      };
    }
    writeSubscriptions(all);

    res.json({
      ok: true,
      categories,
      emailEnabled,
      emailDeliveryConfigured: getEmailProvider() !== 'none',
    });
  });

  app.post('/api/notifications/new-job', async (req: Request, res: Response) => {
    const user = await verifyFirebaseIdToken(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Требуется авторизация.' });
      return;
    }

    const lastNotify = notifyCooldowns.get(user.uid) || 0;
    if (Date.now() - lastNotify < 15_000) {
      res.json({ ok: true, sentCount: 0, skipped: true });
      return;
    }
    notifyCooldowns.set(user.uid, Date.now());

    const jobId = typeof req.body?.jobId === 'string' ? req.body.jobId.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const budgetMin = Number(req.body?.budgetMin || 0);
    const budgetMax = Number(req.body?.budgetMax || 0);
    const budgetType = req.body?.budgetType === 'hourly' ? 'в час' : 'за проект';
    const clientName =
      typeof req.body?.clientName === 'string' ? req.body.clientName.trim().slice(0, 80) : 'Заказчик';

    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(jobId) || !title || !ALLOWED_CATEGORIES.has(category)) {
      res.status(400).json({ ok: false, error: 'Некорректные данные заказа.' });
      return;
    }

    if (getEmailProvider() === 'none') {
      res.json({ ok: true, sentCount: 0, emailDeliveryConfigured: false });
      return;
    }

    const all = readSubscriptions();
    const recipients = Object.values(all).filter(
      (sub) =>
        sub.uid !== user.uid &&
        sub.emailEnabled &&
        isValidEmail(sub.email) &&
        sub.categories.includes(category)
    );

    if (recipients.length === 0) {
      res.json({ ok: true, sentCount: 0, emailDeliveryConfigured: true });
      return;
    }

    const categoryRu = CATEGORY_LABELS_RU[category] || category;
    const baseUrl = getSafeBaseUrl(req);
    const jobLink = `${baseUrl}/#/jobs/${encodeURIComponent(jobId)}`;
    const budgetText = `${budgetMin.toLocaleString('ru-RU')}–${budgetMax.toLocaleString('ru-RU')} ₽ (${budgetType})`;

    let sentCount = 0;
    await Promise.allSettled(
      recipients.map(async (recipient) => {
        await sendRealEmail({
          to: recipient.email,
          subject: `Новый заказ в категории «${categoryRu}»: ${title}`,
          text: `На VibeWorking появился новый заказ в категории «${categoryRu}».\n\nНазвание: ${title}\nБюджет: ${budgetText}\nЗаказчик: ${clientName}\n\nОткрыть заказ: ${jobLink}`,
          html: `
            <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;background:#ffffff;color:#111827">
              <div style="font-size:12px;font-weight:600;color:#16845a;margin-bottom:6px">Подписка на категорию · ${escapeHtml(categoryRu)}</div>
              <h2 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(title)}</h2>
              <p style="margin:0 0 8px;font-size:14px;color:#374151"><strong>Бюджет:</strong> ${escapeHtml(budgetText)}</p>
              <p style="margin:0 0 20px;font-size:14px;color:#374151"><strong>Заказчик:</strong> ${escapeHtml(clientName)}</p>
              <a href="${escapeHtml(jobLink)}" style="display:inline-block;padding:12px 20px;background:#2ecc8f;color:#0c1f17;text-decoration:none;font-weight:600;font-size:14px;border-radius:8px">Посмотреть заказ и откликнуться</a>
              <p style="margin:20px 0 0;font-size:12px;color:#6b7280">Вы получили это письмо, потому что подписаны на категорию «${escapeHtml(categoryRu)}» на VibeWorking.</p>
            </div>
          `,
        });
        sentCount += 1;
      })
    );

    res.json({ ok: true, sentCount, emailDeliveryConfigured: true });
  });

  app.post('/api/notifications/parent-consent', async (req: Request, res: Response) => {
    const user = await verifyFirebaseIdToken(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Требуется авторизация.' });
      return;
    }

    const parentEmail =
      typeof req.body?.parentEmail === 'string' ? req.body.parentEmail.trim().toLowerCase() : '';
    const teenName =
      typeof req.body?.teenName === 'string' ? req.body.teenName.trim().slice(0, 80) : user.displayName;
    const consentId = typeof req.body?.consentId === 'string' ? req.body.consentId.trim() : '';

    if (!isValidEmail(parentEmail) || !/^[a-zA-Z0-9_-]{1,128}$/.test(consentId)) {
      res.status(400).json({ ok: false, error: 'Некорректные данные запроса.' });
      return;
    }

    if (getEmailProvider() === 'none') {
      res.json({ ok: true, sent: false, emailDeliveryConfigured: false });
      return;
    }

    const baseUrl = getSafeBaseUrl(req);
    const consentLink = `${baseUrl}/#/parent-consent?id=${encodeURIComponent(consentId)}`;

    try {
      await sendRealEmail({
        to: parentEmail,
        subject: `Запрос согласия родителя на VibeWorking — ${teenName}`,
        text: `${teenName} указал(а) ваш адрес как почту родителя или законного представителя на российской платформе для молодых специалистов VibeWorking (14–18 лет).\n\nПодтвердить или отклонить согласие можно по ссылке: ${consentLink}`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;background:#ffffff;color:#111827">
            <div style="font-size:12px;font-weight:600;color:#16845a;margin-bottom:6px">VibeWorking · Согласие родителя (ст. 26 ГК РФ)</div>
            <h2 style="margin:0 0 12px;font-size:20px">Подтверждение аккаунта для ${escapeHtml(teenName)}</h2>
            <p style="margin:0 0 16px;font-size:14px;color:#374151;line-height:1.5">
              Для участников от 14 до 17 лет требуется согласие родителя или законного представителя. Вы сможете отозвать доступ в любой момент.
            </p>
            <a href="${escapeHtml(consentLink)}" style="display:inline-block;padding:12px 20px;background:#2ecc8f;color:#0c1f17;text-decoration:none;font-weight:600;font-size:14px;border-radius:8px">Открыть страницу подтверждения</a>
          </div>
        `,
      });
      res.json({ ok: true, sent: true, emailDeliveryConfigured: true });
    } catch (err) {
      const msg = err instanceof SafeEmailError ? err.message : undefined;
      console.error('Failed to send parent consent email:', err instanceof Error ? err.message : err);
      res.status(502).json({
        ok: false,
        code: 'EMAIL_SEND_FAILED',
        error: msg || 'Не удалось отправить письмо родителю.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VibeWorking server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
