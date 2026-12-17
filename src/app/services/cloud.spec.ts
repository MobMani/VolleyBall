import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { answer, logInAs } from '../testing';
import { authInterceptor, readToken } from './api';
import { Cloud } from './cloud';

describe('Log in through the API', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });
  afterEach(() => sessionStorage.clear());

  it('logs in with the number alone and keeps the token in this tab', async () => {
    const cloud = TestBed.inject(Cloud);
    expect(cloud.user()).toBeNull();

    const done = cloud.login('+910000000000');
    const user = { phone: '+910000000000', organiser: true, playerId: null, bidderTeamId: null };
    const login = await answer('POST', 'auth/login', { token: 'abc', user });
    expect(login.request.body).toEqual({ phone: '+910000000000' });
    await done;
    expect(readToken()).toBe('abc');
    expect(cloud.organiser()).toBe(true);

    await cloud.signOut();
    expect(readToken()).toBeNull();
    expect(cloud.user()).toBeNull();
  });

  it("shows the API's message when it refuses the login", async () => {
    const cloud = TestBed.inject(Cloud);
    const done = cloud.login('+919876543210');
    const failed = expect(done).rejects.toThrow('Enter a 10-digit mobile number.');
    await answer('POST', 'auth/login', { title: 'Enter a 10-digit mobile number.' }, 400);
    await failed;
    expect(readToken()).toBeNull();
  });

  it('logs out when the saved token is no longer accepted', async () => {
    logInAs({});
    const cloud = TestBed.inject(Cloud);
    const me = cloud.refreshMe();
    const req = await answer('GET', 'auth/me', { title: 'Unauthorized' }, 401);
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    expect(await me).toBeNull();
    expect(cloud.user()).toBeNull();
    expect(readToken()).toBeNull();
  });
});
