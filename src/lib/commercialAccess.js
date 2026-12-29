// "Commercial" access: the CRM, and the two pages it opens for one lead (orientation file, invoice).
export const commercialPath = path => path === '/operations/crm' || path === '/operations/proposal-italy' || /^\/finance\/paiements\/[^/]+\/document$/.test(path);
