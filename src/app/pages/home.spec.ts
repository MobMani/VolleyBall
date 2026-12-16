import { ADMIN_PHONES } from '../admins';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Cloud } from '../services/cloud';
import { TournamentService } from '../services/tournament.service';
import { Home } from './home';

@Component({ template: 'login page' })
class LoginStub {}

describe('Home Log out button', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => sessionStorage.clear());

  it('logs the admin out and opens the login page', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Home },
          { path: 'login', component: LoginStub },
        ]),
      ],
    });
    // Load the tournament so the header (and its buttons) is shown.
    const service = TestBed.inject(TournamentService);
    service.load();
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('data/tournament.json').flush({
      name: 'Cup',
      startDate: '2026-12-12',
      endDate: '2026-12-20',
      bestOf: 5,
      points: { win: 3, decidingSetWin: 2, decidingSetLoss: 1, loss: 0 },
    });
    for (const f of ['teams', 'players', 'matches', 'rules'])
      http.expectOne(`data/${f}.json`).flush([]);

    const cloud = TestBed.inject(Cloud);
    cloud.loginOffline(ADMIN_PHONES[0]);
    expect(service.canEdit()).toBe(true);

    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    const logOut = buttons.find((b) => b.textContent?.trim() === 'Log out');
    expect(logOut).toBeTruthy();

    logOut!.click();
    await fixture.whenStable();

    expect(cloud.user()).toBeNull();
    expect(service.canEdit()).toBe(false);
    expect(sessionStorage.getItem('volley-login')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
