// "Commercial" access: the CRM, the bookings, the payments, and the two pages the CRM opens for one lead (orientation file, invoice).
export const commercialPath = path => path === '/operations/crm' || path === '/bookings' || path === '/finance' || path === '/operations/proposal-italy' || /^\/finance\/paiements\/[^/]+\/document$/.test(path);
