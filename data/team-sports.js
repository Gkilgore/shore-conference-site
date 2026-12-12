// Shared sport names for school teams and Schedule Builder; gender, level and season stay separate.
const teamSports = Object.freeze([
  'Baseball', 'Basketball', 'Bowling', 'Cheerleading', 'Cross Country', 'Fencing', 'Field Hockey',
  'Flag Football', 'Football', 'Golf', 'Gymnastics', 'Ice Hockey', 'Lacrosse', 'Soccer', 'Softball',
  'Swimming', 'Tennis', 'Track', 'Volleyball', 'Wrestling',
]);

function teamSportName(value, gender = '') {
  let name = String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const prefix = String(gender).toLowerCase() + ' ';
  if (gender && name.startsWith(prefix)) name = name.slice(prefix.length);
  if (['spring track', 'winter track', 'indoor track', 'outdoor track', 'track and field', 'track & field',
    'spring track and field', 'spring track & field', 'winter track and field', 'winter track & field',
    'indoor track and field', 'indoor track & field', 'outdoor track and field', 'outdoor track & field'].includes(name)) name = 'track';
  if (name === 'cheer') name = 'cheerleading';
  return teamSports.find(sport => sport.toLowerCase() === name) ?? '';
}

function fillTeamSports(select, prompt = 'Choose a sport') {
  const options = [prompt, ...teamSports].map((sport, index) => {
    const option = document.createElement('option');
    option.textContent = sport; option.value = index ? sport : '';
    return option;
  });
  select.replaceChildren(...options);
}
