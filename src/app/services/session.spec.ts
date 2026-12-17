import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORGANISER, answer, logInAs } from '../testing';
import { Cloud } from './cloud';
import { IDLE_LIMIT_MS, SessionTimeout } from './session';

const MINUTE = 60 * 1000;

describe('SessionTimeout', () => {
  let clock = 0;

  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const cloud = TestBed.inject(Cloud);
    const session = TestBed.inject(SessionTimeout);
    session.now = () => clock;
    return { cloud, session };
  }

  beforeEach(() => {
    clock = 1_000_000;
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => sessionStorage.clear());

  it('logs out after 30 minutes without activity', () => {
    const { cloud, session } = setup();
    logInAs(ORGANISER);
    TestBed.tick();

    clock += 29 * MINUTE;
    session.check();
    expect(cloud.user()).not.toBeNull();

    clock += 1 * MINUTE;
    session.check();
    expect(cloud.user()).toBeNull();
    expect(session.timedOut()).toBe(true);
  });

  it('starts the 30 minutes again on any activity', () => {
    const { cloud, session } = setup();
    logInAs(ORGANISER);
    TestBed.tick();

    clock += 20 * MINUTE;
    window.dispatchEvent(new Event('pointerdown'));
    clock += 20 * MINUTE; // 40 minutes since login, 20 since the tap
    session.check();
    expect(cloud.user()).not.toBeNull();
  });

  it('counts time that passed before a page refresh', async () => {
    setup();
    const user = logInAs(ORGANISER);
    TestBed.tick();

    // Reopen the app 31 minutes later in the same tab. It asks the API who is logged in first.
    clock += IDLE_LIMIT_MS + MINUTE;
    TestBed.resetTestingModule();
    const { cloud, session } = setup();
    cloud.start();
    await answer('GET', 'auth/me', user);
    TestBed.tick();
    expect(cloud.user()).toBeNull();
    expect(session.timedOut()).toBe(true);
  });
});
