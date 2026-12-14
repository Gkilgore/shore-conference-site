// The conference's fall Quick Chart, 2025–2028: each sport's cut-off date and tournament rounds, by school year.
// Transcribed from assets/documents/Shore_Conference_Quick_Chart_2025_2028_Fall.pdf. A date is 'YYYY-MM-DD';
// 'N/A' is a round the sport doesn't have; '' is not set on the chart yet. A list means several dates.
// A note flags an entry that looks wrong on the chart, for the conference office to confirm. Keep every value as the
// chart gives it; fix it here only once the office confirms.
const shoreQuickChart = {
  season: 'Fall',
  source: 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Fall.pdf',
  columns: [
    ['cutoff', 'Cut-off date'], ['start', 'Tournament start'], ['round2', '2nd round'], ['round3', '3rd round'],
    ['semifinals', 'Semifinals'], ['finals', 'Finals'],
  ],
  years: [
    { schoolYear: 2025, label: '2025–26', sports: [
      { sport: 'Boys Soccer', cutoff: '2025-10-11', start: '2025-10-14', round2: '2025-10-16', round3: '2025-10-20', semifinals: '2025-10-22', finals: '2025-10-25' },
      { sport: 'Girls Soccer', cutoff: '2025-10-11', start: '2025-10-15', round2: '2025-10-17', round3: '2025-10-21', semifinals: '2025-10-23', finals: '2025-10-25' },
      { sport: 'Gymnastics', cutoff: '2025-10-18', start: '2025-10-25', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2025-10-25' },
      { sport: 'Tennis', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '2025-10-03' },
      { sport: 'Volleyball', cutoff: '2026-10-16', start: '2026-10-19', round2: '2026-10-21', round3: '2026-10-23', semifinals: '2026-10-27', finals: '2026-10-29',
        note: 'The chart gives these 2025–26 dates in 2026, the same as the 2026–27 row. Confirm with the conference office.' },
      { sport: 'Cross Country', cutoff: ['2025-10-14', '2025-10-16'], start: '2025-10-23', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2025-10-23' },
      { sport: 'Field Hockey', cutoff: '2025-10-18', start: '2025-10-21', round2: '2025-10-23', round3: '2025-10-25', semifinals: '2025-10-28', finals: '2025-11-01' },
    ] },
    { schoolYear: 2026, label: '2026–27', sports: [
      { sport: 'Boys Soccer', cutoff: '2026-10-11', start: '2026-10-14', round2: '2026-10-16', round3: '2026-10-19', semifinals: '2026-10-21', finals: '2026-10-24' },
      { sport: 'Girls Soccer', cutoff: '2026-10-11', start: '2026-10-13', round2: '2026-10-15', round3: '2026-10-20', semifinals: '2026-10-22', finals: '2026-10-24' },
      { sport: 'Gymnastics', cutoff: '2026-10-17', start: '2026-10-24', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2026-10-24' },
      { sport: 'Tennis', cutoff: '2026-09-15', start: '2026-09-17', round2: '2026-09-23', round3: '2026-09-25', semifinals: '2026-09-29', finals: '2026-10-01' },
      { sport: 'Volleyball', cutoff: '2026-10-16', start: '2026-10-19', round2: '2026-10-21', round3: '2026-10-25', semifinals: '2026-10-27', finals: '2026-10-29',
        note: 'The 3rd round, October 25, 2026, is a Sunday. Confirm with the conference office.' },
      { sport: 'Cross Country', cutoff: '', start: '2026-10-22', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2026-10-22' },
      { sport: 'Field Hockey', cutoff: '2026-10-17', start: '2026-10-20', round2: '2026-10-22', round3: '2026-10-24', semifinals: '2026-10-27', finals: '2026-10-31' },
    ] },
    { schoolYear: 2027, label: '2027–28', sports: [
      { sport: 'Boys Soccer', cutoff: '2027-10-10', start: '2027-10-13', round2: '2027-10-15', round3: '2027-10-19', semifinals: '2027-10-21', finals: '2027-10-23' },
      { sport: 'Girls Soccer', cutoff: '2027-10-10', start: '2027-10-12', round2: '2027-10-14', round3: '2027-10-18', semifinals: '2027-10-20', finals: '2027-10-23' },
      { sport: 'Gymnastics', cutoff: '2027-10-23', start: '2027-10-30', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2027-10-30' },
      { sport: 'Tennis', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
      { sport: 'Volleyball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
      { sport: 'Cross Country', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
      { sport: 'Field Hockey', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
    ] },
  ],
};
