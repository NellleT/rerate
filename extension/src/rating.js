// Letterboxd: 0.5–5 stars in half-star steps. IMDb: integers 1–10.
// The two scales map one-to-one: IMDb = stars × 2, stars = IMDb ÷ 2.

/** "3.5" → 7. Returns null for anything that is not a valid star rating. */
export function starsToTen(stars) {
  const value = Number(stars) * 2;
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value : null;
}

/** 7 → 3.5. Returns null for anything that is not a valid IMDb rating. */
export function tenToStars(ten) {
  const value = Number(ten);
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value / 2 : null;
}

/** 3.5 → "★★★½" */
export function formatStars(stars) {
  return '★'.repeat(Math.floor(stars)) + (stars % 1 ? '½' : '');
}
