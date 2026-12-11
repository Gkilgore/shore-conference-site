// Marlboro pilot links checked on NJ.com. Each team entry applies only to the season reviewed.
const njcomPilotMappings = {
  schools: [{
    school_id: 'marlboro', njcom_slug: 'marlboro-marlboro', homepage_override: null,
    enabled: true, verification_status: 'verified', checked_on: '2026-12-10',
  }],
  sports: [
    { sport_key: 'boys-baseball', sport: 'Baseball', gender: 'Boys', season: 'Spring', njcom_slug: 'baseball',
      enabled: true, verification_status: 'verified' },
    { sport_key: 'boys-wrestling', sport: 'Wrestling', gender: 'Boys', season: 'Winter', njcom_slug: 'wrestling',
      enabled: true, verification_status: 'verified' },
  ],
  offerings: [
    { school_id: 'marlboro', sport_key: 'boys-baseball', academic_year_start: 2025, offered: true,
      url_override: null, enabled: true, verification_status: 'verified', checked_on: '2026-12-10' },
    { school_id: 'marlboro', sport_key: 'boys-wrestling', academic_year_start: 2026, offered: true,
      url_override: null, enabled: true, verification_status: 'verified', checked_on: '2026-12-10' },
  ],
};
