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
