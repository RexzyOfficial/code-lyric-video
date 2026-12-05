import {STYLE as S} from './style.js';

/** Lama adegan terminal di awal video (detik). Matikan dengan "intro": false di lyrics.json. */
export function introSeconds(lyrics) {
  return lyrics.intro === false ? 0 : S.intro;
}
