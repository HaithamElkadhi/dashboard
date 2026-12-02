import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { airtable, authError, checkOrigin, publicUser, requireUser, sendAuthError, USERS_TABLE } from './auth.js';

const table = 'JEEXPERT Access';
const passwordRole = 'Mot de passe';
const roles = ['Délégation', 'Administrateur', 'Éditeur', 'Consultation', passwordRole];
const fields = ['platform', 'login', 'owner', 'backup', 'grants', 'archived'];
const recordId = value => typeof value === 'string' && /^rec[A-Za-z0-9]{14}$/.test(value);
const pending = new Map();

async function list(path, env) {
  const records = [];
  let offset;
  do {
    const params = new URLSearchParams({ pageSize: '100' });
    if (offset) params.set('offset', offset);
    const page = await airtable(`${path}?${params}`, { env });
    records.push(...page.records);
    offset = page.offset;
  } while (offset);
  return records;
}

function read(record) {
  const data = JSON.parse(record.fields.Registry);
  return { ...data, grants: data.grants.map(grant => grant.role === 'Coffre-fort'
    ? { ...grant, role: 'Consultation' } : grant), id: record.id };
}

function canSee(account, user) {
  return user.isAdmin || (!account.archived &&
    (account.grants.some(grant => grant.userId === user.id) || [account.owner, account.backup].includes(user.id)));
}

function view(account, user) {
  const { history, passwordCipher, vault, ...metadata } = account;
  metadata.hasPassword = Boolean(passwordCipher);
  metadata.canReveal = metadata.hasPassword && canReveal(account, user);
  return user.isAdmin ? { ...metadata, history } : metadata;
}

function canReveal(account, user) {
  return user.canWrite && !account.archived && (user.isAdmin || [account.owner, account.backup].includes(user.id) ||
    account.grants.some(grant => grant.userId === user.id && grant.role === passwordRole));
}

function encryptionKey(env) {
  const key = env.JEEXPERT_ACCESS_KEY;
  if (!/^[a-f0-9]{64}$/i.test(key || '')) throw authError(503, 'La clé de chiffrement JEEXPERT Access est absente ou invalide.');
  return Buffer.from(key, 'hex');
}

function encryptPassword(password, env) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(env), nonce);
  const ciphertext = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return ['v1', nonce.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
}

function decryptPassword(value, env) {
  const key = encryptionKey(env);
  try {
    const [version, nonce, tag, ciphertext] = value.split('.');
    if (version !== 'v1') throw new Error();
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(nonce, 'base64url'), { authTagLength: 16 });
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    throw authError(503, 'Impossible de déchiffrer ce mot de passe.');
  }
}

async function members(env) {
  return (await list(USERS_TABLE, env)).map(publicUser)
    .map(({ id, displayName, isActive }) => ({ id, displayName, isActive }));
}

function validate(input, users, previous) {
  if (!input || Object.keys(input).some(key => !fields.includes(key) && key !== 'password') ||
      typeof input.password !== 'string' || input.password.length > 1024) throw authError(400, 'Champs invalides.');
  for (const key of ['platform', 'login', 'owner', 'backup']) {
    if (typeof input[key] !== 'string' || input[key].length > 160) {
      throw authError(400, 'Vérifiez les champs du compte.');
    }
  }
  const active = id => users.some(user => user.id === id && user.isActive);
  if (!input.platform.trim() || !input.login.trim() || !(active(input.owner) || previous?.owner === input.owner) ||
      (input.backup && (!(active(input.backup) || previous?.backup === input.backup) || input.owner === input.backup)) ||
      typeof input.archived !== 'boolean' || !Array.isArray(input.grants) || input.grants.length > 100) {
    throw authError(400, 'Indiquez le service, le compte et un responsable actif.');
  }
  const seen = new Set();
  const grants = input.grants.map(grant => {
    if (!grant || !recordId(grant.userId) || seen.has(grant.userId) || !roles.includes(grant.role) ||
        (!active(grant.userId) && !previous?.grants.some(item => item.userId === grant.userId && item.role === grant.role))) {
      throw authError(400, 'Vérifiez les personnes et rôles attribués.');
    }
    seen.add(grant.userId);
    return { userId: grant.userId, role: grant.role };
  });
  return { platform: input.platform.trim(), login: input.login.trim(), owner: input.owner, backup: input.backup,
    archived: input.archived, grants };
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { user } = await requireUser(req, env);
    const path = encodeURIComponent(table);
    if (req.method === 'GET') {
      const accounts = (await list(path, env)).map(read).filter(account => canSee(account, user));
      const visibleUsers = new Set(accounts.flatMap(account => [account.owner, account.backup,
        ...account.grants.map(grant => grant.userId)]));
      const users = (user.isAdmin || accounts.length ? await members(env) : [])
        .filter(member => user.isAdmin || visibleUsers.has(member.id));
      return res.json({ accounts: accounts.map(account => view(account, user)), users, roles });
    }
    if (req.method !== 'POST') throw authError(405, 'Méthode non autorisée.');
    checkOrigin(req, env);
    const { id, revision, action, input } = req.body || {};
    if (!['save', 'request', 'confirm', 'reveal', 'copy'].includes(action) || (id && !recordId(id)) || (!id && action !== 'save')) {
      throw authError(400, 'Action invalide.');
    }
    if (action === 'save' && !user.isAdmin) throw authError(403, 'Modification réservée aux administrateurs.');
    const key = id || user.id;
    if (pending.has(key)) throw authError(409, 'Une modification est déjà en cours.');
    pending.set(key, true);
    try {
      const address = id ? `${path}/${id}` : path;
      const original = id ? read(await airtable(address, { env })) : null;
      if (original && !canSee(original, user)) throw authError(404, 'Compte introuvable.');
      if (original && original.revision !== revision) throw authError(409, 'Ce compte a changé. Rechargez la page.');
      let updated = original;
      let event;
      let password;
      if (action === 'save') {
        const data = validate(input, await members(env), original);
        updated = { ...original, ...data, request: original?.request || null };
        delete updated.vault;
        if (input.password) updated.passwordCipher = encryptPassword(input.password, env);
        event = original ? 'Fiche et attributions modifiées' : 'Compte créé';
        if (input.password) event += ' · Mot de passe enregistré';
      } else if (action === 'reveal' || action === 'copy') {
        if (!canReveal(original, user)) throw authError(403, 'Accès au mot de passe non autorisé.');
        if (!original.passwordCipher) throw authError(404, 'Aucun mot de passe enregistré.');
        password = decryptPassword(original.passwordCipher, env);
        event = action === 'copy' ? 'Copie du mot de passe demandée' : 'Mot de passe consulté';
      } else {
        if (original.archived || (action === 'request' && original.request?.status === 'pending') ||
            (action === 'confirm' && original.request?.status !== 'pending')) {
          throw authError(409, 'La demande a changé. Rechargez la page.');
        }
        if (action === 'confirm' && ![original.owner, original.backup].includes(user.id)) {
          throw authError(403, 'Confirmation réservée au responsable et à son remplaçant.');
        }
        updated = { ...original, request: action === 'request'
          ? { status: 'pending', requestedBy: user.id }
          : { ...original.request, status: 'confirmed', confirmedBy: user.id } };
        event = action === 'request' ? 'Confirmation de connexion demandée' : 'Confirmation enregistrée';
      }
      const { id: ignored, ...data } = updated;
      data.revision = (original?.revision || 0) + 1;
      data.history = [...(original?.history || []), { event, actor: user.displayName, actorId: user.id, at: new Date().toISOString(),
        ...(action === 'save' ? { owner: data.owner, backup: data.backup, grants: data.grants, archived: data.archived } : {}) }];
      const registry = JSON.stringify(data);
      if (registry.length > 95000) throw authError(409, 'Historique plein. Contactez un administrateur.');
      const saved = await airtable(address, { env, method: id ? 'PATCH' : 'POST',
        body: { fields: { Name: `${data.platform} · ${data.login}`, Registry: registry } } });
      return res.json({ account: view(read(saved), user), ...(password === undefined ? {} : { password }) });
    } finally { pending.delete(key); }
  } catch (error) { return sendAuthError(res, error); }
}
