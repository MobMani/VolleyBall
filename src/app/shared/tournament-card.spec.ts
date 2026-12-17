import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { ORGANISER, answer, answerState, logInAs } from '../testing';
import { TournamentCard } from './tournament-card';

@Component({ template: '' })
class Stub {}

const CUP = {
  id: 'summer-cup',
  name: 'Summer Cup',
  startDate: '2999-05-01',
  endDate: '',
  format: 'knockout',
};
const ARJUN = { id: 'p1', teamId: '', name: 'Arjun', position: 'Setter', photo: '' };

describe('TournamentCard', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: Stub },
          { path: 'players/new', component: Stub },
        ]),
      ],
    });
  });
  afterEach(() => sessionStorage.clear());

  async function render(entries: Record<string, string[]> = {}) {
    const service = TestBed.inject(TournamentService);
    service.load();
    await answerState({ tournaments: [CUP], players: [ARJUN], entries });
    const fixture = TestBed.createComponent(TournamentCard);
    fixture.componentRef.setInput('tournament', service.tournaments()[0]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text));
    return { fixture, el, button };
  }

  it('shows the type and a JOIN button, but no player list for players', async () => {
    logInAs({ playerId: 'p1' });
    const { fixture, el, button } = await render();
    expect(el.textContent).toContain('Knockout: Lose once and the team is out.');
    expect(button('View players')).toBeUndefined();

    button('JOIN')!.click();
    await answer('POST', 'tournaments/summer-cup/entries/me');
    await answerState({ entries: { 'summer-cup': ['p1'] } });
    await fixture.whenStable();
    expect(el.textContent).toContain('Joined ✓');
    expect(el.textContent).toContain('1 player');
  });

  it('lets the admin view who joined', async () => {
    logInAs(ORGANISER);
    const { fixture, el, button } = await render({ 'summer-cup': ['p1'] });
    button('View players (1)')!.click();
    await fixture.whenStable();
    expect(el.querySelector('ol')?.textContent).toContain('Arjun');
  });

  it('JOIN sends someone not logged in to the login page, then back to Matches', async () => {
    const { fixture, button } = await render();
    button('JOIN')!.click();
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/login?next=%2Fmatches');
  });

  it('JOIN sends an unregistered number to the player form, then back to Matches', async () => {
    const user = logInAs({ phone: '+919123456789' });
    const { fixture, button } = await render();
    button('JOIN')!.click();
    await answer('GET', 'auth/me', user);
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/players/new?next=%2Fmatches');
  });
});
