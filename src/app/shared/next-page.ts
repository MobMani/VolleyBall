import { ActivatedRoute } from '@angular/router';

/**
 * The page to go back to, from "?next=/matches". Only paths inside this app are accepted, so a
 * link cannot send people to another website.
 */
export function nextPage(route: ActivatedRoute, fallback = '/'): string {
  const next = route.snapshot.queryParamMap.get('next') ?? '';
  return next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : fallback;
}
