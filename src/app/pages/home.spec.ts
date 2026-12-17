import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Cloud } from '../services/cloud';
import { TournamentService } from '../services/tournament.service';
import { ORGANISER, answerState, logInAs } from '../testing';
import { Home } from './home';

@Component({ template: 'login page' })
class LoginStub {}

describe('Home Log out button', () => {
  beforeEach(() => sessionStorage.clear());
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
    await answerState();

    logInAs(ORGANISER);
    expect(service.canEdit()).toBe(true);

    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const buttons = [...fixture.nativeElement.querySelectorAll('button')] as HTMLButtonElement[];
    const logOut = buttons.find((b) => b.textContent?.trim() === 'Log out');
    expect(logOut).toBeTruthy();

    logOut!.click();
    await fixture.whenStable();

    expect(TestBed.inject(Cloud).user()).toBeNull();
    expect(service.canEdit()).toBe(false);
    expect(sessionStorage.getItem('volley-token')).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
