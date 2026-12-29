// The five exam areas. `count` is how many questions each one gets in the 100-question test.
export const AREAS = [
  { id: 'constitution', name: 'Constitutional Underpinnings', short: 'Constitution', count: 18, weight: '15 to 20%' },
  { id: 'institutions', name: 'Institutions and Policy', short: 'Institutions', count: 33, weight: '30 to 35%' },
  { id: 'liberties', name: 'Civil Liberties and Civil Rights', short: 'Civil Liberties', count: 12, weight: '10 to 15%' },
  { id: 'parties', name: 'Parties and Interest Groups', short: 'Parties and Groups', count: 18, weight: '15 to 20%' },
  { id: 'beliefs', name: 'Political Beliefs and Behavior', short: 'Beliefs and Behavior', count: 19, weight: '15 to 20%' }
];
export const areaById = Object.fromEntries(AREAS.map((a) => [a.id, a]));
