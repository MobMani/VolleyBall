import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { nextPage } from './next-page';

const route = (next?: string) =>
  ({ snapshot: { queryParamMap: convertToParamMap(next ? { next } : {}) } }) as ActivatedRoute;

describe('nextPage', () => {
  it('returns a page inside the app', () => {
    expect(nextPage(route('/matches'))).toBe('/matches');
  });

  it('ignores anything that could lead to another website', () => {
    expect(nextPage(route('https://evil.example'))).toBe('/');
    expect(nextPage(route('//evil.example'))).toBe('/');
    expect(nextPage(route('/\\evil.example'))).toBe('/');
    expect(nextPage(route())).toBe('/');
  });
});
