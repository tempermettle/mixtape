// Loads a tape file and works out everything that depends on its songs.
// Nothing here knows how many songs there are or how long a side is.
export async function loadTape(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  const data = await res.json();

  const sides = {};
  for (const track of data.tracks) (sides[track.side] ??= { name: track.side, tracks: [], seconds: 0 }).tracks.push(track);
  for (const side of Object.values(sides)) {
    side.tracks.sort((a, b) => a.number - b.number);
    for (const track of side.tracks) {
      track.startsAt = side.seconds; // seconds of tape before this song
      side.seconds += track.seconds;
    }
  }

  const order = Object.values(sides).flatMap((s) => s.tracks);
  return {
    title: data.title,
    format: data.format,
    playlistUrl: data.playlistUrl,
    sides,
    order,
    bySlug: (slug) => order.find((t) => t.slug === slug),
  };
}

export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const artistNames = (track) => track.artists.map((a) => a.name).join(', ');

// The one place that decides where lyrics come from. A licensed provider goes here.
export function lyricsFor(track) {
  const url = track.lyricsUrl ||
    `https://genius.com/search?q=${encodeURIComponent(`${track.title} ${track.artists[0].name}`)}`;
  return { type: 'link', url };
}
