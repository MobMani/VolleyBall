import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { ADMIN_PHONES } from '../admins';
import { Cloud } from '../services/cloud';
import { TournamentService } from '../services/tournament.service';
import { TournamentCard } from './tournament-card';

@Component({ template: '' })
class Stub {}

describe('TournamentCard', () => {
  beforeEach(() => {
    localStorage.clear();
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

  async function render() {
    const service = TestBed.inject(TournamentService);
    // Load the (empty) data files, as the app does on start.
    service.load();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('data/tournament.json').flush({
      name: 'T',
      startDate: '2026-01-01',
      endDate: '2026-01-02',
      bestOf: 5,
      points: { win: 3, decidingSetWin: 2, decidingSetLoss: 1, loss: 0 },
    });
    for (const f of ['teams', 'players', 'matches', 'rules'])
      http.expectOne(`data/${f}.json`).flush([]);
    const id = service.addTournament({
      name: 'Summer Cup',
      startDate: '2999-05-01',
      endDate: '',
      format: 'knockout',
    });
    service.addPlayer({ name: 'Arjun', position: 'Setter', photo: '' }, '+919876543210');
    const fixture = TestBed.createComponent(TournamentCard);
    fixture.componentRef.setInput(
      'tournament',
      service.tournaments().find((t) => t.id === id),
    );
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text));
    return { fixture, el, button };
  }

  it('shows the type and a JOIN button, but no player list for players', async () => {
    TestBed.inject(Cloud).loginOffline('+919876543210');
    const { fixture, el, button } = await render();
    expect(el.textContent).toContain('Knockout: Lose once and the team is out.');
    expect(button('View players')).toBeUndefined();

    button('JOIN')!.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Joined ✓');
    expect(el.textContent).toContain('1 player');
  });

  it('lets the admin view who joined', async () => {
    const { fixture, el, button } = await render();
    const cloud = TestBed.inject(Cloud);
    cloud.loginOffline('+919876543210');
    await fixture.whenStable();
    button('JOIN')!.click();
    await fixture.whenStable();

    cloud.loginOffline(ADMIN_PHONES[0]);
    await fixture.whenStable();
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
    TestBed.inject(Cloud).loginOffline('+919123456789');
    const { fixture, button } = await render();
    button('JOIN')!.click();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    expect(TestBed.inject(Router).url).toBe('/players/new?next=%2Fmatches');
  });
});
