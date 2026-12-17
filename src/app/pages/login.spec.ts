import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { CloudUser } from '../services/cloud';
import { TournamentService } from '../services/tournament.service';
import { answer, answerState, settle } from '../testing';
import { Login } from './login';

@Component({ template: '' })
class Stub {}

describe('Login: where it goes next', () => {
  beforeEach(async () => {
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
    TestBed.inject(TournamentService).load();
    await answerState();
  });
  afterEach(() => sessionStorage.clear());

  /** Types the number and the 4 digits shown, sends the code, then types the SMS code. */
  async function logIn(number: string, me: Partial<CloudUser>): Promise<string> {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/login');
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const type = (input: HTMLInputElement, value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const inputs = el.querySelectorAll('input');
    type(inputs[0], number);
    type(inputs[1], el.querySelector('.check-code')!.textContent!.trim());
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await answer('POST', 'auth/code');
    await fixture.whenStable();

    type(el.querySelector('input')!, '123456');
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    const user = {
      phone: '+91' + number,
      organiser: false,
      playerId: null,
      bidderTeamId: null,
      ...me,
    };
    await answer('POST', 'auth/login', { token: 't', user });
    // Before sending someone to register, the page asks the API again who they are.
    if (!user.organiser) await answer('GET', 'auth/me', user);
    await settle();
    return router.url;
  }

  it('sends an unregistered number to the player form', async () => {
    expect(await logIn('9123456789', {})).toBe('/players/new');
  });

  it('sends a registered player home', async () => {
    expect(await logIn('9876543210', { playerId: 'p1' })).toBe('/');
  });

  it('sends the admin home', async () => {
    expect(await logIn('0000000000', { organiser: true })).toBe('/');
  });
});
