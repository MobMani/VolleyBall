import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Player, Team } from '../models/models';
import { Cloud } from './cloud';
import { TournamentService } from './tournament.service';

const TOURNAMENT = {
  name: 'Test',
  startDate: '2026-01-01',
  endDate: '2026-01-02',
  bestOf: 5,
  points: { win: 3, decidingSetWin: 2, decidingSetLoss: 1, loss: 0 },
};

/** A service loaded with the given JSON files. Browser storage is cleared after each test. */
function setup(files: { teams?: Team[]; players?: Player[] } = {}): TournamentService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const service = TestBed.inject(TournamentService);
  service.load();
  const http = TestBed.inject(HttpTestingController);
  http.expectOne('data/tournament.json').flush(TOURNAMENT);
  http.expectOne('data/teams.json').flush(files.teams ?? []);
  http.expectOne('data/players.json').flush(files.players ?? []);
  http.expectOne('data/matches.json').flush([]);
  http.expectOne('data/rules.json').flush([]);
  return service;
}

describe('TournamentService registration and auction', () => {
  beforeEach(() => (localStorage.clear(), sessionStorage.clear()));
  afterEach(() => (localStorage.clear(), sessionStorage.clear()));

  /** Two teams and three players, with a small purse so limits are easy to reach. */
  function auctionSetup() {
    const service = setup();
    const a = service.addTeam({ name: 'Smashers', shortName: 'Smashers', logo: '' });
    const b = service.addTeam({ name: 'Spikers', shortName: 'Spikers', logo: '' });
    const p1 = service.addPlayer(
      { name: 'Arjun', position: 'Setter', photo: '', jerseyNo: 9 },
      '+919876543210',
    );
    const p2 = service.addPlayer({ name: 'Dev', position: 'Libero', photo: '' }, '+919876543211');
    service.setAuctionSettings({ purse: 100, basePrice: 20, increment: 10, maxSquad: 1 });
    return { service, a, b, p1, p2 };
  }

  it('registers players with no team', () => {
    const { service, a } = auctionSetup();
    expect(a).toBe('smashers');
    expect(service.players().every((p) => p.teamId === '')).toBe(true);
  });

  it('opens at the base price, raises by the step and sells to the highest bidder', () => {
    const { service, a, b, p1 } = auctionSetup();
    service.startLot(p1);
    service.placeBid(a);
    service.placeBid(a); // ignored: already the highest bid
    service.placeBid(b);
    service.placeBid(a);
    expect(service.auction().lot?.bids.map((x) => x.amount)).toEqual([20, 30, 40]);

    service.undoBid();
    service.sellLot();
    expect(service.auction().lot).toBeNull();
    expect(service.squad(b)).toEqual([
      expect.objectContaining({ id: p1, soldPrice: 30, jerseyNo: 9 }),
    ]);
  });

  it('stops teams that are full or cannot afford the next bid', () => {
    const { service, a, b, p1, p2 } = auctionSetup();
    service.startLot(p1);
    service.placeBid(a);
    service.sellLot();

    service.startLot(p2);
    service.placeBid(a); // ignored: squad full (max 1)
    expect(service.auction().lot?.bids).toEqual([]);
    for (let i = 0; i < 20; i++) service.placeBid(b); // ignored after the first: already highest
    expect(service.auction().lot?.bids).toEqual([{ teamId: b, amount: 20 }]);

    service.setAuctionSettings({ purse: 100, basePrice: 200, increment: 10, maxSquad: 5 });
    service.undoBid();
    service.placeBid(b); // ignored: 200 is more than the purse of 100
    expect(service.auction().lot?.bids).toEqual([]);
  });

  it('unsold players can be brought back; release refunds the purse', () => {
    const { service, a, p1 } = auctionSetup();
    service.startLot(p1);
    service.unsoldLot();
    expect(service.auction().unsold).toEqual([p1]);

    service.startLot(p1);
    expect(service.auction().unsold).toEqual([]);
    service.placeBid(a);
    service.sellLot();
    service.setCaptain(a, p1);
    expect(service.team(a)?.captainId).toBe(p1);

    service.release(p1);
    const player = service.players().find((p) => p.id === p1)!;
    expect(player.teamId).toBe('');
    expect(player.soldPrice).toBeUndefined();
    expect(service.team(a)?.captainId).toBeUndefined();
  });

  it('keeps the auction in progress after a reload', () => {
    const { service: first, a, p1 } = auctionSetup();
    first.startLot(p1);
    first.placeBid(a);

    const service = setup(); // like refreshing the page
    expect(service.auction().lot).toEqual({ playerId: p1, bids: [{ teamId: a, amount: 20 }] });
    expect(service.auction().settings.purse).toBe(100);
  });

  it('keeps registrations after a reload', () => {
    const first = setup();
    const teamId = first.addTeam({ name: 'Smashers', shortName: 'Smashers', logo: '' });
    const id = first.addPlayer({ name: 'Arjun', position: 'Setter', photo: '' }, '+919876543210');
    first.sell(id, { teamId });

    // A new service reads what the first one saved, like reopening the app.
    const service = setup();
    expect(service.squad(teamId).map((p) => p.name)).toEqual(['Arjun']);
  });

  it('can sell and release a player from players.json', () => {
    const team: Team = { id: 'a', name: 'A', shortName: 'A', logo: '', captainId: 'p1' };
    const filePlayer: Player = {
      id: 'p1',
      teamId: 'a',
      name: 'Dev',
      position: 'Libero',
      photo: '',
    };
    const service = setup({ teams: [team], players: [filePlayer] });

    service.release('p1');
    expect(service.players()[0].teamId).toBe('');
    expect(service.team('a')?.captainId).toBeUndefined();

    service.sell('p1', { teamId: 'a' });
    expect(service.squad('a').map((p) => p.id)).toEqual(['p1']);
  });

  it('deleting a team sends its players back to the pool', () => {
    const { service, a, p1 } = auctionSetup();
    service.startLot(p1);
    service.placeBid(a);
    expect(service.cannotDeleteTeam(a)).toContain('Finish that player first');
    service.sellLot();

    service.deleteTeam(a);
    expect(service.team(a)).toBeUndefined();
    expect(service.players().find((p) => p.id === p1)?.teamId).toBe('');
  });

  it('deleting a player refunds the team and clears them from the auction', () => {
    const { service, a, p1, p2 } = auctionSetup();
    service.startLot(p1);
    service.placeBid(a);
    service.sellLot();
    service.setCaptain(a, p1);
    service.startLot(p2);
    service.unsoldLot();

    service.deletePlayer(p1);
    service.deletePlayer(p2);
    expect(service.players()).toEqual([]);
    expect(service.team(a)?.captainId).toBeUndefined();
    expect(service.auction().unsold).toEqual([]);
  });

  it('will not delete teams or players from the JSON files', () => {
    const team: Team = { id: 'a', name: 'A', shortName: 'A', logo: '' };
    const player: Player = { id: 'p1', teamId: 'a', name: 'Dev', position: 'Libero', photo: '' };
    const service = setup({ teams: [team], players: [player] });
    expect(() => service.deleteTeam('a')).toThrow('teams.json');
    expect(() => service.deletePlayer('p1')).toThrow('players.json');
  });

  it('keeps mobile numbers apart from the public player data', () => {
    const { service, p1 } = auctionSetup();
    expect(service.mobileOf(p1)).toBe('+919876543210');
    expect(service.playerWithMobile('+919876543210')?.id).toBe(p1);
    expect(JSON.stringify(service.players())).not.toContain('9876543210');

    service.deletePlayer(p1);
    expect(service.mobileOf(p1)).toBeUndefined();
  });

  it('gives each team one bidder number, and a number bids for one team only', () => {
    const { service, a, b } = auctionSetup();
    service.setBidder(a, '+919000000001');
    service.setBidder(b, '+919000000001'); // moves to b
    expect(service.bidders()).toEqual({ [b]: '+919000000001' });

    service.deleteTeam(b);
    expect(service.bidders()).toEqual({});
  });

  it('lists tournaments starting today or later as upcoming', () => {
    const service = setup();
    service.addTournament({
      name: 'Old Cup',
      startDate: '2000-01-01',
      endDate: '',
      format: 'league',
    });
    const id = service.addTournament({
      name: 'Summer Cup',
      startDate: '2999-05-01',
      endDate: '2999-05-03',
      format: 'knockout',
    });
    expect(service.upcomingTournaments().map((t) => t.name)).toEqual(['Summer Cup']);

    service.deleteTournament(id);
    expect(service.upcomingTournaments()).toEqual([]);
  });

  it('lets a logged-in registered player join and leave a tournament', async () => {
    const { service, p1 } = auctionSetup();
    const cup = service.addTournament({
      name: 'Cup',
      startDate: '2999-01-01',
      endDate: '',
      format: 'league',
    });

    // Not logged in, or logged in with a number that is not a player: cannot join.
    await expect(service.joinTournament(cup)).rejects.toThrow('registered player');
    TestBed.inject(Cloud).loginOffline('+919000000000');
    expect(service.me()).toBeUndefined();

    TestBed.inject(Cloud).loginOffline('+919876543210'); // Arjun's number
    expect(service.me()?.id).toBe(p1);
    await service.joinTournament(cup);
    await service.joinTournament(cup); // twice is still once
    expect(service.hasJoined(cup)).toBe(true);
    expect(service.entrants(cup).map((p) => p.name)).toEqual(['Arjun']);

    await service.leaveTournament(cup);
    expect(service.entrants(cup)).toEqual([]);
  });

  it('removes joins when the player or the tournament is deleted', async () => {
    const { service, p1, p2 } = auctionSetup();
    const cup = service.addTournament({
      name: 'Cup',
      startDate: '2999-01-01',
      endDate: '',
      format: 'knockout',
    });
    const cloud = TestBed.inject(Cloud);
    cloud.loginOffline('+919876543210');
    await service.joinTournament(cup);
    cloud.loginOffline('+919876543211');
    await service.joinTournament(cup);
    expect(service.entrants(cup).map((p) => p.id)).toEqual([p1, p2]);

    service.deletePlayer(p1);
    expect(service.entrants(cup).map((p) => p.id)).toEqual([p2]);

    service.deleteTournament(cup);
    expect(service.entrants(cup)).toEqual([]);
  });

  it('lets a logged-in person who is not a player register themselves, once', async () => {
    const service = setup();
    const cloud = TestBed.inject(Cloud);
    await expect(
      service.registerMe({ name: 'X', position: 'Setter', photo: '' }),
    ).rejects.toThrow();

    cloud.loginOffline('+919123456789');
    expect(await service.myPlayerId()).toBeNull();

    const id = await service.registerMe({ name: 'Kiran', position: 'Libero', photo: '' });
    expect(await service.myPlayerId()).toBe(id);
    expect(service.me()?.name).toBe('Kiran');
    expect(service.mobileOf(id)).toBe('+919123456789');
    expect(service.players().find((p) => p.id === id)?.teamId).toBe('');

    await expect(
      service.registerMe({ name: 'Again', position: 'Setter', photo: '' }),
    ).rejects.toThrow('already registered');
  });
});
