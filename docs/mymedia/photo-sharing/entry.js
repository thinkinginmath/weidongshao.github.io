// Only pass a broad source and the fixed recipient flag to the creator.
const query = new URLSearchParams(location.search);
const creator = new URL('https://home.uubright.com/share');
if (query.get('utm_source') === 'google' && query.get('utm_medium') === 'cpc') {
  creator.searchParams.set('utm_source', 'google');
  creator.searchParams.set('utm_medium', 'cpc');
}
if (query.get('ref') === 'share_recipient') creator.searchParams.set('ref', 'share_recipient');

for (const link of document.querySelectorAll('[data-share-entry]')) {
  link.href = creator.href;
}

// Independent of optional Google Ads measurement. The shared module sends
// only allowlisted campaign fields, never the raw query or ad click IDs.
if (location.origin === creator.origin) {
  void import('/frame/guest-attribution.js')
    .then(({ trackVisit }) => trackVisit('guest_landing_visit'))
    .catch(() => {});
}

const measurement = document.querySelector('[data-ad-measurement]');
if (measurement && ['gclid', 'gbraid', 'wbraid'].some(field => query.has(field))) {
  void import('/frame/guest-ads.js').then(({ offerAdMeasurement }) =>
    offerAdMeasurement(measurement)).catch(() => {});
}
