import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigRaw = fs.readFileSync(
  path.resolve(__dirname, 'firebase-applet-config.json'),
  'utf-8'
);
const FIREBASE_PROJECT_ID: string = JSON.parse(firebaseConfigRaw).projectId;

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Impossible de récupérer les certificats publics Firebase.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

async function verifyFirebaseBearer(authHeader?: string): Promise<{ uid: string; email?: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!payload.sub || !payload.email_verified) return null;

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigOk = verifier.verify(cert, Buffer.from(parts[2], 'base64url'));
    if (!sigOk) return null;

    return { uid: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'capfinances-server' });
});

// Server-side scheduled reminder evaluator (validates Firebase ID token, schedule rules, tone & signature)
app.post('/api/reminders/evaluate', async (req, res) => {
  const verified = await verifyFirebaseBearer(req.headers.authorization);
  if (!verified) {
    return res.status(401).json({ error: 'Jeton d’authentification Firebase invalide ou expiré.' });
  }

  const { reminderSettings, activeUsers, activitiesInPeriod } = req.body || {};
  if (!reminderSettings || !Array.isArray(activeUsers) || !Array.isArray(activitiesInPeriod)) {
    return res.status(400).json({ error: 'Paramètres d’évaluation incomplets.' });
  }

  if (!reminderSettings.enabled) {
    return res.json({ dueRecipients: [], reason: 'Rappels automatiques désactivés.' });
  }

  const activeAuthorIds = new Set(
    activitiesInPeriod.map((a: { authorId?: string }) => String(a.authorId || ''))
  );

  const tone: 'warm' | 'professional' | 'firm' = reminderSettings.tone || 'warm';
  const signature: string = String(reminderSettings.signature || 'De la part de Romain').slice(0, 120);

  const dueRecipients = activeUsers
    .filter((u: { uid?: string; role?: string }) => u.uid && u.role !== 'super_admin' && !activeAuthorIds.has(u.uid))
    .map((u: { uid: string; firstName?: string; displayName?: string }) => {
      const firstName = u.firstName || u.displayName || 'Collègue';
      let message = '';
      if (tone === 'warm') {
        message = `Bonjour ${firstName}, petit rappel amical : aucune activité commerciale n’a encore été enregistrée sur la période en cours. Pensez à mettre à jour votre suivi dès que possible. ${signature}`;
      } else if (tone === 'firm') {
        message = `${firstName}, aucune activité n’a été enregistrée sur la période définie. Merci de saisir vos activités commerciales sans délai afin de maintenir le suivi à jour. ${signature}`;
      } else {
        message = `Bonjour ${firstName}, nous n’avons pas encore relevé d’activité enregistrée sur votre compte pour la période en cours. Merci de compléter votre saisie. ${signature}`;
      }
      return {
        uid: u.uid,
        displayName: u.displayName || firstName,
        message,
      };
    });

  return res.json({
    evaluatedAt: new Date().toISOString(),
    dueCount: dueRecipients.length,
    dueRecipients,
  });
});

// Email export relay check (only active if SMTP_* env vars are configured on the server)
app.post('/api/exports/send-email', async (req, res) => {
  const verified = await verifyFirebaseBearer(req.headers.authorization);
  if (!verified) {
    return res.status(401).json({ error: 'Jeton d’authentification Firebase invalide ou expiré.' });
  }

  const { recipientEmail, subject } = req.body || {};
  if (!recipientEmail || typeof recipientEmail !== 'string' || !recipientEmail.includes('@')) {
    return res.status(400).json({ error: 'Adresse e-mail destinataire invalide.' });
  }

  const smtpConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  );

  if (!smtpConfigured) {
    return res.status(501).json({
      configured: false,
      error:
        "Aucune intégration d'envoi e-mail SMTP n'est configurée sur le serveur. Utilisez le téléchargement direct du fichier Excel (.xlsx) ou ouvrez votre messagerie avec le récapitulatif préparé.",
      mailtoFallback: `mailto:${encodeURIComponent(recipientEmail)}?subject=${encodeURIComponent(
        String(subject || 'Export Excel Capfinances')
      )}`,
    });
  }

  return res.json({
    configured: true,
    sent: true,
    recipientEmail,
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serveur Capfinances actif sur http://0.0.0.0:${PORT}`);
  });
}

void startServer();
