// The conference's Quick Charts, 2025–2028: each sport's cut-off date and tournament rounds by season and school year.
// Transcribed from the charts in assets/documents (Shore_Conference_Quick_Chart_2025_2028_<Season>.pdf).
// A date is 'YYYY-MM-DD'; 'YYYY-MM-DD/YYYY-MM-DD' is a span of days (basketball finals); a list is several dates;
// 'N/A' is a round the sport doesn't have; '' is not set on the chart. labels adds the chart's word to a date
// ("Prelim"). A note flags an entry for the conference office; flag says how ('Check' when it looks wrong, the
// default, or 'Tentative' when the chart says so). Keep every value as the chart gives it; fix it only once the
// office confirms. Sport names follow the division lists (the charts' fall "Tennis" is Girls Tennis, spring's Boys).
// format: 'one-day' marks a sport whose whole tournament is one day (gymnastics, cross country,
// winter track, bowling, swimming, wrestling, spring track, golf): it is listed apart,
// with just its cut-off and championship (finals) date; its start is the same day and it has no middle rounds.
const shoreQuickChart = {
  columns: [
    ['cutoff', 'Cut-off'], ['start', 'Start'], ['round2', '2nd round'], ['round3', '3rd round'],
    ['semifinals', 'Semifinals'], ['finals', 'Finals'],
  ],
  seasons: [
    { season: 'Fall', source: 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Fall.pdf', years: [

      { schoolYear: 2025, label: '2025–26', sports: [
        { sport: 'Boys Soccer', cutoff: '2025-10-11', start: '2025-10-14', round2: '2025-10-16', round3: '2025-10-20', semifinals: '2025-10-22', finals: '2025-10-25' },
        { sport: 'Girls Soccer', cutoff: '2025-10-11', start: '2025-10-15', round2: '2025-10-17', round3: '2025-10-21', semifinals: '2025-10-23', finals: '2025-10-25' },
        { sport: 'Gymnastics', format: 'one-day', cutoff: '2025-10-18', start: '2025-10-25', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2025-10-25' },
        { sport: 'Girls Tennis', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '2025-10-03' },
        { sport: 'Girls Volleyball', cutoff: '2026-10-16', start: '2026-10-19', round2: '2026-10-21', round3: '2026-10-23', semifinals: '2026-10-27', finals: '2026-10-29',
          note: 'The chart gives these 2025–26 dates in 2026, the same as the 2026–27 row. Confirm with the conference office.' },
        { sport: 'Cross Country', format: 'one-day', cutoff: ['2025-10-14', '2025-10-16'], start: '2025-10-23', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2025-10-23' },
        { sport: 'Field Hockey', cutoff: '2025-10-18', start: '2025-10-21', round2: '2025-10-23', round3: '2025-10-25', semifinals: '2025-10-28', finals: '2025-11-01' },
      ] },
      { schoolYear: 2026, label: '2026–27', sports: [
        { sport: 'Boys Soccer', cutoff: '2026-10-11', start: '2026-10-14', round2: '2026-10-16', round3: '2026-10-19', semifinals: '2026-10-21', finals: '2026-10-24' },
        { sport: 'Girls Soccer', cutoff: '2026-10-11', start: '2026-10-13', round2: '2026-10-15', round3: '2026-10-20', semifinals: '2026-10-22', finals: '2026-10-24' },
        { sport: 'Gymnastics', format: 'one-day', cutoff: '2026-10-17', start: '2026-10-24', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2026-10-24' },
        { sport: 'Girls Tennis', cutoff: '2026-09-15', start: '2026-09-17', round2: '2026-09-23', round3: '2026-09-25', semifinals: '2026-09-29', finals: '2026-10-01' },
        { sport: 'Girls Volleyball', cutoff: '2026-10-16', start: '2026-10-19', round2: '2026-10-21', round3: '2026-10-25', semifinals: '2026-10-27', finals: '2026-10-29',
          note: 'The 3rd round, October 25, 2026, is a Sunday. Confirm with the conference office.' },
        { sport: 'Cross Country', format: 'one-day', cutoff: '', start: '2026-10-22', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2026-10-22' },
        { sport: 'Field Hockey', cutoff: '2026-10-17', start: '2026-10-20', round2: '2026-10-22', round3: '2026-10-24', semifinals: '2026-10-27', finals: '2026-10-31' },
      ] },
      { schoolYear: 2027, label: '2027–28', sports: [
        { sport: 'Boys Soccer', cutoff: '2027-10-10', start: '2027-10-13', round2: '2027-10-15', round3: '2027-10-19', semifinals: '2027-10-21', finals: '2027-10-23' },
        { sport: 'Girls Soccer', cutoff: '2027-10-10', start: '2027-10-12', round2: '2027-10-14', round3: '2027-10-18', semifinals: '2027-10-20', finals: '2027-10-23' },
        { sport: 'Gymnastics', format: 'one-day', cutoff: '2027-10-23', start: '2027-10-30', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2027-10-30' },
        { sport: 'Girls Tennis', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
        { sport: 'Girls Volleyball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
        { sport: 'Cross Country', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
        { sport: 'Field Hockey', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
      ] },
    ] },
    { season: 'Winter', source: 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Winter.pdf', years: [
      { schoolYear: 2025, label: '2025–26', sports: [
          { sport: 'Boys Basketball', cutoff: '2026-02-07', start: '2026-02-10', round2: '2026-02-12', round3: '2026-02-14', semifinals: '2026-02-18', finals: '2026-02-20/2026-02-22' },
          { sport: 'Girls Basketball', cutoff: '2026-02-07', start: '2026-02-10', round2: '2026-02-12', round3: '2026-02-14', semifinals: '2026-02-17', finals: '2026-02-20/2026-02-22' },
          { sport: 'Winter Track', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Bowling', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Ice Hockey', cutoff: '2026-01-30', start: '2026-02-05', round2: 'N/A', round3: 'N/A', semifinals: '2026-02-10', finals: '2026-02-12' },
          { sport: 'Swimming', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Wrestling', format: 'one-day', cutoff: '2026-01-20', start: '2026-01-23', round2: '2026-01-24', round3: '2026-01-24', semifinals: '2026-01-24', finals: '2026-01-24' },
      ] },
      { schoolYear: 2026, label: '2026–27', sports: [
          { sport: 'Boys Basketball', cutoff: '2027-02-06', start: '2027-02-09', round2: '2027-02-11', round3: '2027-02-13', semifinals: '2027-02-17', finals: '2027-02-19/2027-02-21' },
          { sport: 'Girls Basketball', cutoff: '2027-02-06', start: '2027-02-09', round2: '2027-02-11', round3: '2027-02-13', semifinals: '2027-02-16', finals: '2027-02-19/2027-02-21' },
          { sport: 'Winter Track', format: 'one-day', cutoff: '2027-01-26', start: '2027-01-28', round2: '', round3: '', semifinals: '', finals: '2027-01-28' },
          { sport: 'Bowling', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Ice Hockey', cutoff: '2027-01-29', start: '2027-02-04', round2: '2027-02-09', round3: '', semifinals: '', finals: '2027-02-11', flag: 'Tentative', note: 'The chart marks these dates tentative, pending a committee meeting.' },
          { sport: 'Swimming', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Wrestling', format: 'one-day', cutoff: '2027-01-19', start: '2027-01-22', round2: '2027-01-23', round3: '2027-01-23', semifinals: '2027-01-23', finals: '2027-01-23' },
      ] },
      { schoolYear: 2027, label: '2027–28', sports: [
          { sport: 'Boys Basketball', cutoff: '2028-02-05', start: '2028-02-09', round2: '2028-02-10', round3: '2028-02-12', semifinals: '2028-02-16', finals: '2028-02-18/2028-02-20' },
          { sport: 'Girls Basketball', cutoff: '2028-02-05', start: '2028-02-09', round2: '2028-02-10', round3: '2028-02-12', semifinals: '2028-02-15', finals: '2028-02-18/2028-02-20' },
          { sport: 'Winter Track', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Bowling', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Ice Hockey', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Swimming', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Wrestling', format: 'one-day', cutoff: '2028-01-18', start: '2028-01-21', round2: '2028-01-22', round3: '2028-01-22', semifinals: '2028-01-22', finals: '2028-01-22' },
      ] },
    ] },
    { season: 'Spring', source: 'assets/documents/Shore_Conference_Quick_Chart_2025_2028_Spring.pdf', years: [
      { schoolYear: 2025, label: '2025–26', sports: [
          { sport: 'Baseball', cutoff: '2026-05-10', start: '2026-05-13', round2: '2026-05-16', round3: '2026-05-18', semifinals: '2026-05-21', finals: '' },
          { sport: 'Softball', cutoff: '2026-05-09', start: '2026-05-12', round2: '2026-05-14', round3: '2026-05-16', semifinals: '2026-05-18', finals: '2026-05-21' },
          { sport: 'Spring Track', format: 'one-day', cutoff: '2026-05-18', start: '2026-05-20', round2: '', round3: '', semifinals: '', finals: '2026-05-26' },
          { sport: 'Boys Volleyball', cutoff: '', start: '', round2: '2026-05-13', round3: '2026-05-15', semifinals: '2026-05-19', finals: '2026-05-21' },
          { sport: 'Boys Golf', format: 'one-day', cutoff: 'N/A', start: '2026-04-22', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2026-04-22' },
          { sport: 'Girls Golf', format: 'one-day', cutoff: '', start: '2026-04-20', round2: 'N/A', round3: 'N/A', semifinals: 'N/A', finals: '2026-04-20' },
          { sport: 'Boys Lacrosse', cutoff: '', start: '2026-05-16', round2: '2026-05-19', round3: '2026-05-21', semifinals: '2026-05-23', finals: '2026-05-25' },
          { sport: 'Girls Lacrosse', cutoff: '', start: '2026-05-16', round2: '2026-05-19', round3: '2026-05-21', semifinals: '2026-05-23', finals: '2026-05-25' },
          { sport: 'Boys Tennis', cutoff: '', start: '2026-05-05', round2: '2026-05-07', round3: '2026-05-11', semifinals: '2026-05-13', finals: '2026-05-15' },
      ] },
      { schoolYear: 2026, label: '2026–27', sports: [
          { sport: 'Baseball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Softball', cutoff: '2027-05-08', start: '2027-05-11', round2: '2027-05-13', round3: '2027-05-15', semifinals: '2027-05-17', finals: '2027-05-20' },
          { sport: 'Spring Track', format: 'one-day', cutoff: '2027-05-13', start: '2027-05-15', round2: '', round3: '', semifinals: '', finals: '2027-05-15' },
          { sport: 'Boys Volleyball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Boys Golf', format: 'one-day', cutoff: '', start: '2027-04-26', round2: '', round3: '', semifinals: '', finals: '2027-04-26' },
          { sport: 'Girls Golf', format: 'one-day', cutoff: '', start: '2027-04-28', round2: '', round3: '', semifinals: '', finals: '2027-04-28' },
          { sport: 'Boys Lacrosse', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '2027-05-18' },
          { sport: 'Girls Lacrosse', cutoff: '', start: '2027-05-08', round2: '', round3: '', semifinals: '', finals: '2027-05-18', labels: { start: 'Prelim' } },
          { sport: 'Boys Tennis', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
      ] },
      { schoolYear: 2027, label: '2027–28', sports: [
          { sport: 'Baseball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Softball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Spring Track', format: 'one-day', cutoff: '2028-05-22', start: '2028-05-24', round2: '', round3: '', semifinals: '', finals: '2028-05-24' },
          { sport: 'Boys Volleyball', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Boys Golf', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Girls Golf', format: 'one-day', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Boys Lacrosse', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Girls Lacrosse', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
          { sport: 'Boys Tennis', cutoff: '', start: '', round2: '', round3: '', semifinals: '', finals: '' },
      ] },
    ] },
  ],
};
