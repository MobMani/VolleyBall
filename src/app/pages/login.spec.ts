import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TournamentService } from '../services/tournament.service';
import { Login } from './login';

@Component({ template: '' })
class Stub {}

describe('Login: where it goes next', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Stub },
          { path: 'login', component: Login },
          { path: 'players/new', component: Stub },
        ]),
      ],
    });
    const service = TestBed.inject(TournamentService);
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
    service.addPlayer({ name: 'Arjun', position: 'Setter', photo: '' }, '+919876543210');
  });
  afterEach(() => sessionStorage.clear());

  /** Types the number and the 4 digits shown, then presses Login. */
  async function logIn(number: string): Promise<string> {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/login');
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const inputs = el.querySelectorAll('input');
    const type = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    type(inputs[0], number);
    type(inputs[1], el.querySelector('.check-code')!.textContent!.trim());
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r));
    return router.url;
  }

  it('sends an unregistered number to the player form', async () => {
    expect(await logIn('9123456789')).toBe('/players/new');
  });

  it('sends a registered player home', async () => {
    expect(await logIn('9876543210')).toBe('/');
  });

  it('sends the admin home', async () => {
    expect(await logIn('0000000000')).toBe('/');
  });
});
