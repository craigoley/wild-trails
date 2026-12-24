import { READING } from './constants';

/** PURE. The seconds a text needs on the screen to be noticed and read. */
export function readingSec(text: string): number {
  return READING.noticeSec + READING.wordSec * text.split(/\s+/).filter(Boolean).length;
}
