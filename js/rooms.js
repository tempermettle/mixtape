// One room, and the light in it. The wall and the shelf never change colour.
// Each side is a day: Side A runs from a spring morning to a summer night, Side B from autumn into winter.
//
//   light  what falls on the wall, its colour and its strength. See PATTERNS for the choices.
//   sun    where it falls: across, up, and how far it leans. It drifts over the day.
//   sky    the tint of the daylight on everything. Keep it close to white.
//   lamp   the light on the machine: colour and strength
//
// A song without a light of its own gets PLAIN.
export const PATTERNS = ['window', 'blinds', 'leaves', 'palm', 'water', 'rain', 'lampshade', 'candle'];
export const WALL = ['#98a48e', '#b4b89e'];
export const SHELF = '#8a6248';

const PLAIN = { light: ['window', '#ffe2b4', 0.6], sun: [0, 0, 0.3], sky: '#fffaf0', lamp: ['#fff0dc', 4.6] };

const ROOMS = {
  // Side A: spring morning to summer night
  'mess-u-made': { light: ['window', '#ffe3b0', 0.55], sun: [0.14, 0.06, 0.42], sky: '#fbf8ee', lamp: ['#fff2e0', 4.3] },
  'urs': { light: ['blinds', '#ffdcc0', 0.55], sun: [0.11, 0.05, 0.38], sky: '#fdf6ee', lamp: ['#fff0e2', 4.4] },
  'sweet-insomnia': { light: ['blinds', '#ffe0b8', 0.65], sun: [0.08, 0.04, 0.34], sky: '#fef8ec', lamp: ['#fff1de', 4.5] },
  'close-to-you-moonlighting': { light: ['window', '#fff2dc', 0.6], sun: [0.05, 0.03, 0.28], sky: '#fbfaf4', lamp: ['#fff6ea', 4.6] },
  'yellow': { light: ['window', '#ffeeb8', 0.75], sun: [0.02, 0.02, 0.2], sky: '#fffbea', lamp: ['#fff5de', 4.9] },
  'take-me-where-your-heart-is': { light: ['leaves', '#ffebbc', 0.55], sun: [0, 0, 0.16], sky: '#fff9e8', lamp: ['#fff3da', 4.8] },
  'mind-loaded': { light: ['leaves', '#ffe6b6', 0.6], sun: [-0.02, 0, 0.1], sky: '#fef6e6', lamp: ['#fff1d8', 4.7] },
  'blind': { light: ['blinds', '#fff0cc', 0.6], sun: [-0.025, 0, 0.07], sky: '#f9f6ec', lamp: ['#fef4e2', 4.6] },
  'bound': { light: ['water', '#f6f4e6', 0.5], sun: [-0.03, 0, 0.05], sky: '#f3f6f4', lamp: ['#fbf6ec', 4.5] },
  'believe': { light: ['blinds', '#ffd6a2', 0.65], sun: [-0.05, -0.02, -0.1], sky: '#fdf0dc', lamp: ['#ffeed4', 4.5] },
  'lovers-rock': { light: ['palm', '#ffc987', 0.6], sun: [-0.07, -0.04, -0.2], sky: '#fbe7cc', lamp: ['#ffe8c8', 4.3] },
  'call-it-down': { light: ['window', '#ffb585', 0.5], sun: [-0.09, -0.08, -0.34], sky: '#e9d6cc', lamp: ['#ffe2c6', 3.7] },
  'elvis': { light: ['lampshade', '#ffc582', 0.7], sun: [0, 0, 0], sky: '#cfc6c2', lamp: ['#ffdfbc', 3.2] },
  // Side B: autumn morning to winter night
  'its-never-enough': { light: ['window', '#ffc98c', 0.6], sun: [0.13, 0, 0.46], sky: '#f6eadc', lamp: ['#ffecd6', 4.1] },
  'demolition-lovers': { light: ['leaves', '#ffbe7c', 0.6], sun: [0.1, 0, 0.4], sky: '#f8e6d0', lamp: ['#ffe8cc', 4.2] },
  'heaven-knows-im-miserable-now': { light: ['rain', '#e9eeee', 0.45], sun: [0.05, 0.02, 0.1], sky: '#e2e7e6', lamp: ['#f8f1e6', 4.1] },
  'want-want-want': { light: ['leaves', '#ffe0a8', 0.6], sun: [0.02, 0, 0.2], sky: '#f8f0de', lamp: ['#fff0d8', 4.5] },
  'so-hot-youre-hurting-my-feelings': { light: ['window', '#ffbf86', 0.7], sun: [-0.03, -0.03, -0.2], sky: '#fae6d2', lamp: ['#ffe9d0', 4.3] },
  'losing-you': { light: ['blinds', '#ffdca6', 0.6], sun: [-0.07, -0.06, -0.36], sky: '#f2e9da', lamp: ['#ffebd2', 4] },
  'live-forever': { light: ['window', '#d9dcdc', 0.4], sun: [-0.08, -0.04, -0.3], sky: '#cdd3d6', lamp: ['#ffeeda', 3.5] },
  'closer': { light: ['lampshade', '#ffbe7a', 0.75], sun: [0, 0, 0], sky: '#c4bfbf', lamp: ['#ffdfbe', 3.1] },
  'love-you-anyway': { light: ['water', '#c9d8e8', 0.55], sun: [0, 0, 0], sky: '#aab4c2', lamp: ['#fae8d8', 2.9] },
  'total-eclipse-of-the-heart': { light: ['window', '#cbd8ea', 0.5], sun: [0.06, 0.06, 0.4], sky: '#98a1b2', lamp: ['#ffe2c6', 2.6] },
};

export const roomFor = (track) => ROOMS[track.slug] ?? PLAIN;
