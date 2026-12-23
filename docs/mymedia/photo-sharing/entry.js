// Match the creator's campaign token format and keep the target fixed.
const campaignFields = {
  utm_source: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
  utm_medium: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
  utm_campaign: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
  utm_content: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,
  ref: /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/,
};
const query = new URLSearchParams(location.search);
const creator = new URL('https://home.uubright.com/share');

for (const [field, pattern] of Object.entries(campaignFields)) {
  const values = query.getAll(field);
  if (values.length === 1 && pattern.test(values[0])) {
    creator.searchParams.set(field, values[0]);
  }
}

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
