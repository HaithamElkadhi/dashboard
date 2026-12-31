// "Commercial" access: Admission and its folders (only the candidates given to them), the CRM, the bookings, the payments, the shared documents (Information), Mailing in Operations, and the two pages the CRM opens for one lead (orientation file, invoice).
/** What they find in Operations. A new tool stays hidden until its server route limits what they see. */
export const COMMERCIAL_TOOLS = ['/operations/mailing'];
export const commercialPath = path => path === '/operations' || COMMERCIAL_TOOLS.includes(path) || path === '/operations/crm' || path === '/admission' || path === '/operations/documents' || path === '/bookings' || path === '/information' || path === '/finance' || path === '/operations/proposal-italy' || /^\/finance\/paiements\/[^/]+\/document$/.test(path);
