import { JEEXPERT_OFFICE } from './config.js';

const address = `${JEEXPERT_OFFICE.address}, ${JEEXPERT_OFFICE.city}`;

/** Ready-made text for everybody, adaptable before each send. `builtin`: it lives here, so the page cannot overwrite it. */
export const CONTACT_TEMPLATE = Object.freeze({
  id: 'builtin-contact', builtin: true, name: 'Nos coordonnées', subject: 'Nos coordonnées JEEXPERT', cc: '', fromKey: 'contact', attachments: [],
  body: `Bonjour {{firstName}},

Voici toutes nos coordonnées pour nous rendre visite ou nous contacter.

Notre bureau à Tunis
${address}
Itinéraire : https://maps.google.com/?q=11+Avenue+Habib+Thameur+Tunis

Nos horaires
De 9h à 17h

Nos numéros
Tunisie (téléphone et WhatsApp) : ${JEEXPERT_OFFICE.phone}
Italie (WhatsApp) : +39 352 088 0880

En ligne
Email : contact@jeexpert-study.com
Site web : https://www.jeexpert-study.com
Facebook : https://facebook.com/jeexpertstd

À très bientôt,

L’équipe JEEXPERT`,
});
