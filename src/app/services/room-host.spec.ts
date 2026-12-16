import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BidRequest, Cloud, Member } from './cloud';
import { EMPTY_REGISTRATIONS, Registrations } from './registrations';
import { RoomHost } from './room-host';
import { TournamentService } from './tournament.service';

/**
 * Stand-in for Firebase: the tests push room members and bids in, as Firestore would,
 * and check what the organiser's screen does with them.
 */
function fakeCloud() {
  const feeds: { members?: (m: Member[]) => void; bids?: (b: BidRequest[]) => void } = {};
  const stop = Promise.resolve(() => undefined);
  return {
    feeds,
    cloud: {
      enabled: true,
      organiser: signal(true),
      user: signal(null),
      start: () => undefined,
      // Firebase with empty data; saving succeeds (the service shows changes at once).
      watchRegistrations: (cb: (r: Registrations) => void) => (cb(EMPTY_REGISTRATIONS), stop),
      watchPrivate: (cb: (p: object) => void) => (cb({ contacts: {}, bidders: {} }), stop),
      save: () => Promise.resolve(),
      watchMembers: (cb: (m: Member[]) => void) => ((feeds.members = cb), stop),
      watchBids: (cb: (b: BidRequest[]) => void) => ((feeds.bids = cb), stop),
      removeMember: vi.fn(() => Promise.resolve()),
      deleteBid: vi.fn(() => Promise.resolve()),
    },
  };
}

function setup() {
  localStorage.clear();
  const { cloud, feeds } = fakeCloud();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Cloud, useValue: cloud },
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

  TestBed.tick(); // loads the organiser's private data
  const a = service.addTeam({ name: 'Smashers', shortName: 'Smashers', logo: '' });
  const b = service.addTeam({ name: 'Spikers', shortName: 'Spikers', logo: '' });
  const p1 = service.addPlayer({ name: 'Arjun', position: 'Setter', photo: '' }, '+919000000009');
  service.setBidder(a, '+919000000001');
  service.setBidder(b, '+919000000002');
  TestBed.inject(RoomHost);
  TestBed.tick(); // runs the effect that starts the host
  return { service, cloud, feeds, a, b, p1 };
}

const member = (uid: string, teamId: string, phone: string): Member => ({
  uid,
  teamId,
  name: uid,
  phone,
});

describe('RoomHost', () => {
  afterEach(() => localStorage.clear());

  it("lists captains whose number is their team's bidder number", () => {
    const { service, feeds, a, b } = setup();
    feeds.members!([member('u1', a, '+919000000001'), member('u2', b, '+919000000002')]);
    TestBed.tick();
    expect(service.joined()).toEqual({
      u1: { teamId: a, name: 'u1' },
      u2: { teamId: b, name: 'u2' },
    });
  });

  it('takes a captain out when their team gets a different number', () => {
    const { service, cloud, feeds, a } = setup();
    feeds.members!([member('u1', a, '+919000000001')]);
    TestBed.tick();

    service.setBidder(a, '+919000000099');
    TestBed.tick();
    expect(cloud.removeMember).toHaveBeenCalledWith('u1');
    expect(service.joined()).toEqual({});
  });

  it('takes valid bids in order and drops late, wrong or outside ones', () => {
    const { service, cloud, feeds, a, b, p1 } = setup();
    feeds.members!([member('u1', a, '+919000000001'), member('u2', b, '+919000000002')]);
    TestBed.tick();
    service.startLot(p1);

    const bid = (id: string, uid: string, teamId: string, amount: number) => ({
      id,
      uid,
      teamId,
      playerId: p1,
      amount,
    });
    feeds.bids!([
      bid('1', 'u1', a, 20), // opening bid: taken
      bid('2', 'u2', b, 20), // same amount, too late: dropped
      bid('3', 'u2', b, 30), // taken
      bid('4', 'u2', a, 40), // u2 does not bid for Smashers: dropped
      bid('5', 'stranger', a, 40), // not in the room: dropped
    ]);

    expect(service.auction().lot?.bids).toEqual([
      { teamId: a, amount: 20 },
      { teamId: b, amount: 30 },
    ]);
    expect(cloud.deleteBid).toHaveBeenCalledTimes(5);
  });

  it('removes a captain who left from the room list', () => {
    const { service, feeds, a } = setup();
    feeds.members!([member('u1', a, '+919000000001')]);
    TestBed.tick();
    expect(Object.keys(service.joined())).toEqual(['u1']);

    feeds.members!([]);
    TestBed.tick();
    expect(service.joined()).toEqual({});
  });
});
