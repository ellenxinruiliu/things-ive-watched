// Loads data/films.json. It has two lists:
// - "films": every film needs a title, year, genre and subgenre;
//   originalTitle, still and poster may be empty strings. rating is your
//   Letterboxd stars, 0.5 to 5 in half steps, or null if you haven't rated it.
// - "frames" (optional): pictures that aren't films, just a "still". They
//   appear on the film roll between the films and nowhere else.

export async function loadArchive(url = 'data/films.json') {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`could not load ${url} (${res.status})`);
  const json = await res.json();
  const list = Array.isArray(json) ? json : json.films;
  if (!Array.isArray(list)) throw new Error(`${url} should contain a "films" list`);
  const films = list
    .filter((f, i) => {
      const ok = f && f.title && f.genre && f.subgenre;
      if (!ok) console.warn(`films.json: film ${i + 1} is missing a title, genre or subgenre and was skipped`, f);
      return ok;
    })
    .map(f => ({
      title: String(f.title),
      originalTitle: f.originalTitle ? String(f.originalTitle) : '',
      year: f.year ?? '',
      genre: String(f.genre),
      subgenre: String(f.subgenre),
      rating: Number(f.rating) > 0 ? Math.round(Math.min(5, Number(f.rating)) * 2) / 2 : null,
      still: f.still || '',
      poster: f.poster || '',
    }));
  const frames = (Array.isArray(json.frames) ? json.frames : [])
    .filter(f => f && f.still)
    .map(f => ({ still: String(f.still) }));
  return { films, frames };
}

// films and frames in roll order: frames spread evenly between the films
export function rollOrder(films, frames) {
  if (!frames.length) return films.slice();
  const out = [], gap = Math.max(2, Math.floor(films.length / (frames.length + 1)));
  let fi = 0;
  films.forEach((f, i) => {
    out.push(f);
    if ((i + 1) % gap === 0 && fi < frames.length) out.push(frames[fi++]);
  });
  while (fi < frames.length) out.push(frames[fi++]);
  return out;
}

// 4.5 -> "★★★★½"
export function stars(rating) {
  if (!rating) return '';
  return '\u2605'.repeat(Math.floor(rating)) + (rating % 1 ? '\u00BD' : '');
}
