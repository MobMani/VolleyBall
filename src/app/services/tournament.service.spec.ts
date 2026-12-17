import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ORGANISER, answer, answerState, logInAs, settle } from '../testing';
import { authInterceptor } from './api';
import { TournamentService } from './tournament.service';

const TEAM = { id: 'smashers', name: 'Smashers', shortName: 'SMA', logo: '' };
const PLAYER = { id: 'p1', teamId: '', name: 'Arjun', position: 'Setter', photo: '' };

describe('TournamentService with the API', () => {
  let service: TournamentService;
  let http: HttpTestingController;

  beforeEach(async () => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(TournamentService);
    http = TestBed.inject(HttpTestingController);
    service.load();
    await answerState({ teams: [TEAM], players: [PLAYER] });
  });
  afterEach(() => sessionStorage.clear());

  it('loads everything in one request', () => {
    expect(service.status()).toBe('ready');
    expect(service.tournament()?.name).toBe('Test Cup');
    expect(service.team('smashers')?.name).toBe('Smashers');
    expect(service.auction().lot).toBeNull(); // the API leaves out an empty lot
  });

  it('sends a new team with the log-in token and returns its id once it is shown', async () => {
    logInAs(ORGANISER);
    const added = service.addTeam({ name: 'Spikers', shortName: 'SPK', logo: '' });
    const req = await answer('POST', 'teams', { ...TEAM, id: 'spk', name: 'Spikers' });
    expect(req.request.headers.get('Authorization')).toBe('Bearer test-token');
    await answerState({ teams: [TEAM, { ...TEAM, id: 'spk', name: 'Spikers' }] });
    expect(await added).toBe('spk');
    expect(service.team('spk')?.name).toBe('Spikers');
  });

  it("shows the API's message when a form change is refused", async () => {
    logInAs(ORGANISER);
    const added = service.addTeam({ name: 'Smashers', shortName: 'SMA', logo: '' });
    const failed = expect(added).rejects.toThrow('A team with this name is already registered.');
    await answer('POST', 'teams', { title: 'A team with this name is already registered.' }, 400);
    await failed;
  });

  it('puts a refused auction button press in syncError instead of throwing', async () => {
    logInAs(ORGANISER);
    const done = service.placeBid('smashers');
    await answer('POST', 'auction/bids', { title: 'Squad full' }, 409);
    await done;
    expect(service.syncError()).toBe('Squad full');
  });

  it('gets the phone numbers only for the organiser', async () => {
    expect(http.match('/api/private')).toHaveLength(0);
    logInAs(ORGANISER);
    await answer('GET', 'private', { contacts: { p1: '+919876543210' }, bidders: {} });
    expect(service.mobileOf('p1')).toBe('+919876543210');
    expect(service.playerWithMobile('+919876543210')?.name).toBe('Arjun');
    expect(service.canEdit()).toBe(true);
  });

  it('knows the logged-in player and whether they joined', async () => {
    logInAs({ playerId: 'p1' });
    expect(service.me()?.name).toBe('Arjun');
    service.load();
    await answerState({
      teams: [TEAM],
      players: [PLAYER],
      tournaments: [
        { id: 'cup', name: 'Cup', startDate: '2999-01-01', endDate: '', format: 'league' },
      ],
      entries: { cup: ['p1'] },
    });
    expect(service.hasJoined('cup')).toBe(true);
    expect(service.entrants('cup').map((p) => p.name)).toEqual(['Arjun']);
    expect(service.upcomingTournaments().map((t) => t.id)).toEqual(['cup']);
  });

  it('keeps the newest answer when an older one arrives late', async () => {
    service.load();
    service.load();
    await settle();
    const [older, newer] = http.match('/api/state');
    newer.flush({ teams: [TEAM, { ...TEAM, id: 'new' }] });
    older.flush({ teams: [] });
    await settle();
    expect(service.teams().map((t) => t.id)).toEqual(['smashers', 'new']);
  });
});
