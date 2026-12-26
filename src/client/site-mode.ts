// The one production signal in the browser (make-it-real, 18 Dec 2026): every page of a production build carries
// data-site="production" on <html> (shop pages, the back office, the workshop TV and the staff app). Nothing simulated
// runs there: no in-browser server, no sample fabric, no test order, no demonstration screen.
export const isProd = () => typeof document !== 'undefined' && document.documentElement.dataset.site === 'production';
