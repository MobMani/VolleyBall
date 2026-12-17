import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Match } from '../models/models';
import { TournamentService } from '../services/tournament.service';
import { ORGANISER, answer, answerState, logInAs } from '../testing';
import { ScoreEditor } from './score-editor';

const TEAMS = [
  { id: 'sma', name: 'Smashers', shortName: 'SMA', logo: '' },
  { id: 'spk', name: 'Spikers', shortName: 'SPK', logo: '' },
];
const fixture = (match: Partial<Match>): Match => ({
  id: '1',
  homeId: 'sma',
  awayId: 'spk',
  dateTime: '2026-12-20T16:00',
  venue: '',
  status: 'upcoming',
  sets: [],
  ...match,
});

describe('ScoreEditor', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    logInAs(ORGANISER);
  });
  afterEach(() => sessionStorage.clear());

  async function render(match: Match) {
    const service = TestBed.inject(TournamentService);
    service.load();
    await answerState({ teams: TEAMS, matches: [match] });
    const f = TestBed.createComponent(ScoreEditor);
    f.componentRef.setInput('match', service.match('1'));
    f.componentRef.setInput('tournament', service.tournament());
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
    return { f, el, button };
  }

  it('starts a match with a 0-0 first set', async () => {
    const { button } = await render(fixture({}));
    button('Start match')!.click();
    const req = await answer('PUT', 'matches/1/score');
    expect(req.request.body).toEqual({ status: 'live', sets: [{ home: 0, away: 0 }] });
  });

  it('saves each point of a live match at once', async () => {
    const { el } = await render(fixture({ status: 'live', sets: [{ home: 12, away: 10 }] }));
    el.querySelector<HTMLButtonElement>('[aria-label="Point to SMA"]')!.click();
    const req = await answer('PUT', 'matches/1/score');
    expect(req.request.body).toEqual({ status: 'live', sets: [{ home: 13, away: 10 }] });
  });

  it('offers the next set when a set is won, and Finish once the match is won', async () => {
    const won = { home: 25, away: 20 };
    const { el, button } = await render(fixture({ status: 'live', sets: [won] }));
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Point to SMA"]')!.disabled).toBe(true);
    expect(button('Finish match')).toBeUndefined();
    button('Start set 2')!.click();
    const req = await answer('PUT', 'matches/1/score');
    expect(req.request.body.sets).toEqual([won, { home: 0, away: 0 }]);
  });

  it('explains an impossible result and does not let it be saved', async () => {
    const { f, el, button } = await render(fixture({}));
    button('Enter the result')!.click();
    await f.whenStable();
    expect(el.textContent).toContain('Set 1 is not finished: a team needs 25 points');
    expect(button('Save score')!.disabled).toBe(true);
  });

  it("shows the API's message when the score is refused", async () => {
    const { f, el, button } = await render(fixture({}));
    button('Start match')!.click();
    await answer('PUT', 'matches/1/score', { title: 'Only the organiser can do that.' }, 403);
    await f.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Only the organiser');
  });
});
