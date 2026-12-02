import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { authError, checkOrigin, requireUser, sendAuthError } from './auth.js';

let running = false;

function checkVisa(username, password, env) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(env.UNIVERSITALY_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [
      '-X', 'utf8', resolve('scripts/check_universitaly.py'), '--dashboard',
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], timeout: 125000 });

    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => { output += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', reject);
    child.on('close', code => {
      try {
        if (code !== 0) throw new Error();
        const { status } = JSON.parse(output);
        if (typeof status !== 'string' || !status || status.length > 12000) throw new Error();
        resolveResult(status);
      } catch {
        reject(authError(502, 'Le navigateur de vérification Universitaly n’a pas pu terminer.'));
      }
    });
    child.stdin.end(JSON.stringify({ username, password }), 'utf8');
  });
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await requireUser(req, env);
    if (req.method !== 'POST') throw authError(405, 'Méthode non autorisée.');
    checkOrigin(req, env);
    if (env.VERCEL) throw authError(503, 'La vérification Universitaly est disponible sur le dashboard local.');
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || !username.trim() || username.length > 320 ||
        typeof password !== 'string' || !password || password.length > 1024) {
      throw authError(400, 'Identifiants Universitaly manquants ou invalides.');
    }
    if (running) throw authError(429, 'Une vérification est déjà en cours.');
    running = true;
    try {
      const status = await checkVisa(username.trim(), password, env);
      return res.json({ status });
    } finally {
      running = false;
    }
  } catch (error) {
    return sendAuthError(res, error);
  }
}
