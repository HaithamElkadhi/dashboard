import todo from './_lib/todo.js';
import preparationList from './_lib/preparation-list.js';
import shifts from './_lib/shifts.js';
import recruitment from './_lib/recruitment.js';
import documentsWorkspace from './_lib/documents-workspace.js';
import education from './_lib/education.js';
import applications from './_lib/applications.js';
import admissionDocuments from './_lib/admission-documents.js';
import integration from './_lib/integration.js';
import notes from './_lib/notes.js';
import prospection from './_lib/prospection.js';
import mailing from './_lib/mailing.js';
import universities from './_lib/universities.js';
import courses from './_lib/courses.js';
import desktopNotifications from './_lib/desktop-notifications.js';
import preCandidatures from './_lib/pre-candidatures.js';
import universitalyVisa from './_lib/universitaly-visa.js';
import jeexpertAccess from './_lib/jeexpert-access.js';
import standup from './_lib/standup.js';
import facebookAds from './_lib/facebook-ads.js';
import smartProspection from './_lib/smart-prospection.js';
import information from './_lib/information.js';

export const operationHandlers = Object.freeze({ todo, 'preparation-list': preparationList, shifts, recruitment, 'documents-workspace': documentsWorkspace, education, applications, 'admission-documents': admissionDocuments, integration, notes, prospection, mailing, universities, courses, 'desktop-notifications': desktopNotifications, 'pre-candidatures': preCandidatures, 'universitaly-visa': universitalyVisa, 'jeexpert-access': jeexpertAccess, standup, 'facebook-ads': facebookAds, 'smart-prospection': smartProspection, information });
export default async function handler(req, res, env = process.env) {
  const url = new URL(req.url, 'http://internal');
  const route = url.searchParams.get('__route');
  if (!Object.hasOwn(operationHandlers, route)) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(404).json({ error: 'Unknown API route.' });
  }
  url.searchParams.delete('__route');
  req.url = `/api/${route}${url.search}`;
  return operationHandlers[route](req, res, env);
}
