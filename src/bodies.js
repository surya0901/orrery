/**
 * What each body looks like and a few true things about it.
 *
 * radius is in Earth radii. day is one turn in hours, negative when the planet
 * turns backwards.
 */
export const BODIES = {
  Mercury: { radius: 0.383, day: 1407.6, colour: '#b8ada0', note: 'One sunrise to the next takes 176 Earth days, two of its own years.' },
  Venus: { radius: 0.949, day: -5832.5, colour: '#ecd6a2', note: 'It turns backwards, and slower than it goes round the Sun.' },
  Earth: { radius: 1, day: 23.93, colour: '#7fb2e5', note: 'You are here.' },
  Mars: { radius: 0.532, day: 24.62, colour: '#e08a58', note: 'Its distance from us swings from 0.37 to 2.7 AU, so missions wait for the short crossing.' },
  Jupiter: { radius: 11.21, day: 9.93, colour: '#e6c79c', note: 'Heavier than all the other planets put together, twice over.' },
  Saturn: { radius: 9.45, day: 10.66, colour: '#ead9a8', note: 'The rings turn edge on to us about every 15 years and all but vanish. It last happened in March 2025.' },
  Uranus: { radius: 4.01, day: -17.24, colour: '#b3e3e6', note: 'It rolls around the Sun on its side, so each pole gets 42 years of light.' },
  Neptune: { radius: 3.88, day: 16.11, colour: '#8db9e8', note: 'Found on paper first, from the way it tugged on Uranus.' },
};

/** The planets really did this. Each one is checked in the tests. */
export const EVENTS = [
  { at: '1977-08-20T14:29Z', title: 'Voyager 2 leaves', text: 'Jupiter, Saturn, Uranus and Neptune are strung out along one long curve. A single probe can swing past all four, a chance that comes about every 175 years.', sight: [] },
  { at: '2003-08-27T09:51Z', title: 'Mars at its closest', text: 'Earth overtakes Mars just as Mars reaches the near end of its orbit. The gap is 0.373 AU, the smallest in almost 60,000 years.', sight: ['Mars'] },
  { at: '2012-06-06T01:30Z', title: 'Venus crosses the Sun', text: 'Sun, Venus and Earth fall on one line, and Venus shows up as a black dot on the Sun. It will not happen again until 2117.', sight: ['Venus', 'Sun'] },
  { at: '2020-12-21T18:20Z', title: 'Jupiter meets Saturn', text: 'From Earth they sit a tenth of a degree apart and look like one bright star. Follow the line: they are 4.9 AU from each other.', sight: ['Jupiter', 'Saturn'] },
  { at: '2040-09-08T00:00Z', title: 'Five planets gather', text: 'Mercury, Venus, Mars, Jupiter and Saturn squeeze into 10 degrees of evening sky. You could cover them with your fist.', sight: ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] },
];
