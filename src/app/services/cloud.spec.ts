import { ADMIN_PHONES } from '../admins';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Cloud } from './cloud';
import { normalisePhone } from './phone';
import { TournamentService } from './tournament.service';

describe('Admin login (offline)', () => {
  beforeEach(() => {
    (localStorage.clear(), sessionStorage.clear());
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });
  afterEach(() => (localStorage.clear(), sessionStorage.clear()));

  it('lets only the admin number make changes', async () => {
    const cloud = TestBed.inject(Cloud);
    const service = TestBed.inject(TournamentService);
    expect(service.canEdit()).toBe(false); // nobody logged in

    cloud.loginOffline('+919999999999');
    expect(service.canEdit()).toBe(false);

    cloud.loginOffline(ADMIN_PHONES[0]);
    expect(service.canEdit()).toBe(true);

    await cloud.signOut();
    expect(service.canEdit()).toBe(false);
  });

  it('remembers the login in this browser tab', () => {
    TestBed.inject(Cloud).loginOffline(ADMIN_PHONES[0]);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    expect(TestBed.inject(Cloud).organiser()).toBe(true);
  });

  it('treats 0000000000 typed on the login form as the admin number', () => {
    const cloud = TestBed.inject(Cloud);
    cloud.loginOffline(normalisePhone('0000000000')!);
    expect(cloud.organiser()).toBe(true);
  });
});
