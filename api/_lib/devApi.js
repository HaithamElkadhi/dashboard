import preparationList from './preparation-list.js';
import shifts from './shifts.js';
import recruitment from './recruitment.js';
import documentsWorkspace from './documents-workspace.js';
import education from './education.js';
import ticketing from '../ticketing.js';
import studentDocuments from '../student-documents.js';
import studentContact from '../student-contact.js';
import applications from './applications.js';
import admissionDocuments from './admission-documents.js';
import integration from './integration.js';
import contactActivity from '../contact-activity.js';
import todo from './todo.js';
import notes from './notes.js';
import prospection from './prospection.js';
import mailing from './mailing.js';
import universities from './universities.js';
import courses from './courses.js';
import desktopNotifications from './desktop-notifications.js';
import preCandidatures from './pre-candidatures.js';
import universitalyVisa from './universitaly-visa.js';
import jeexpertAccess from './jeexpert-access.js';
import standup from './standup.js';
import facebookAds from './facebook-ads.js';
import smartProspection from './smart-prospection.js';
import information from './information.js';
import login from '../auth/login.js';
import me from '../auth/me.js';
import logout from '../auth/logout.js';
import proxy from '../proxy.js';
import sendEmail from '../send-email.js';
import adminUsers from '../admin/users.js';

export function devApi(env) {
  return {
    name: 'local-authenticated-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        let handler = { '/api/preparation-list': preparationList, '/api/documents-workspace': documentsWorkspace, '/api/education': education, '/api/todo': todo, '/api/notes': notes, '/api/contact-activity': contactActivity, '/api/integration': integration, '/api/admission-documents': admissionDocuments, '/api/applications': applications, '/api/student-contact': studentContact, '/api/student-documents': studentDocuments, '/api/ticketing': ticketing, '/api/auth/login': login, '/api/auth/me': me, '/api/auth/logout': logout, '/api/admin/users': adminUsers, '/api/send-email': sendEmail, '/api/proxy': proxy }[url.pathname];
        for (const [prefix, host] of [['/api/airtable/', null], ['/api/at-content/', 'content']]) {
          if (url.pathname.startsWith(prefix)) {
            const path = url.pathname.slice(prefix.length);
            url.pathname = '/api/proxy';
            url.searchParams.set('__p', path);
            if (host) url.searchParams.set('__host', host);
            req.url = url.pathname + url.search;
            handler = proxy;
          }
        }
        if (url.pathname === '/api/prospection') handler = prospection;
        if (url.pathname === '/api/shifts') handler = shifts;
        if (url.pathname === '/api/recruitment') handler = recruitment;
        if (url.pathname === '/api/mailing') handler = mailing;
        if (url.pathname === '/api/universities') handler = universities;
        if (url.pathname === '/api/courses') handler = courses;
        if (url.pathname === '/api/desktop-notifications') handler = desktopNotifications;
        if (url.pathname === '/api/pre-candidatures') handler = preCandidatures;
        if (url.pathname === '/api/universitaly-visa') handler = universitalyVisa;
        if (url.pathname === '/api/jeexpert-access') handler = jeexpertAccess;
        if (url.pathname === '/api/standup') handler = standup;
        if (url.pathname === '/api/facebook-ads') handler = facebookAds;
        if (url.pathname === '/api/smart-prospection') handler = smartProspection;
        if (url.pathname === '/api/information') handler = information;
        if (!handler) return next();
        res.status = (status) => { res.statusCode = status; return res; };
        res.json = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
        res.send = (body) => res.end(body);
        try {
          let raw = '';
          for await (const chunk of req) {
            raw += chunk;
            if (Buffer.byteLength(raw) > 5 * 1024 * 1024) return res.status(413).json({ error: 'Requête trop volumineuse.' });
          }
          if (raw) { try { req.body = JSON.parse(raw); } catch { return res.status(400).json({ error: 'JSON invalide.' }); } }
          await handler(req, res, env);
        } catch { res.status(503).json({ error: 'Service indisponible.' }); }
      });
    },
  };
}
