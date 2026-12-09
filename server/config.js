// Reads settings from the environment. Secrets come from the pod's Secrets panel
// (docs/deployment-podway.md) and are never written to the repository.
import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;

function list(v) {
  return (v || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
}

export const config = {
  port: Number(env.PORT || 8080),
  host: env.HOST || '0.0.0.0',
  baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 8080}`).replace(/\/$/, ''),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  // Without a configured secret the server makes one per start. Sessions then end
  // on every restart, which is safe but inconvenient, so the pod must set it.
  sessionSecret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  sessionSecretIsSet: Boolean(env.SESSION_SECRET),
  google: {
    clientId: env.GOOGLE_CLIENT_ID || '',
    clientSecret: env.GOOGLE_CLIENT_SECRET || '',
  },
  teacherEmails: list(env.TEACHER_EMAILS),
  demoPassword: env.DEMO_PASSWORD || '',
  anthropicKey: env.ANTHROPIC_API_KEY || '',
  tutorModel: env.TUTOR_MODEL || 'claude-sonnet-5-5',
  // The helper runs on Claude Sonnet (decision of 31 October 2026).
  helperModel: env.HELPER_MODEL || 'claude-sonnet-5-5',
  // A small model turns a question in another language into English search
  // words for the textbook (decision of 2 December 2026).
  searchModel: env.SEARCH_MODEL || 'claude-haiku-5-5',
  // The first spending limit on the Claude API, in dollars. Once reached, the
  // helper and @tutor stop until the teacher allows more.
  aiSpendLimit: Number(env.AI_SPEND_LIMIT_USD || 20),
  githubToken: env.GITHUB_TOKEN || '',
  // The site's email goes out through this Gmail account (decision of 9 December 2026).
  gmail: { user: env.GMAIL_USER || '', password: (env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '') },
  devLogin: env.DEV_LOGIN === '1',
};

export const googleConfigured = () => Boolean(config.google.clientId && config.google.clientSecret);
export const secureCookies = () => config.baseUrl.startsWith('https://');
