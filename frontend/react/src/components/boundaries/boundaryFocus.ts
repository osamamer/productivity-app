/**
 * A request from the Today list to show one boundary's settings: `key` is a status row key
 * (`app:<id>` or `site:<url>`), `seq` changes on every click so the same row can be asked twice.
 */
export type BoundaryFocus = { key: string; seq: number };

export const APP_PAUSES_SECTION_ID = 'boundaries-app-pauses';
export const SITE_TIMERS_SECTION_ID = 'boundaries-site-timers';

export function sectionIdFor(key: string): string {
    return key.startsWith('site:') ? SITE_TIMERS_SECTION_ID : APP_PAUSES_SECTION_ID;
}
