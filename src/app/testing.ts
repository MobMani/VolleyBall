// Helpers for the tests (*.spec.ts). Not part of the app.
import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Tournament } from './models/models';
import { writeToken } from './services/api';
import { DEFAULT_SETTINGS } from './services/auction-rules';
import { Cloud, CloudUser } from './services/cloud';

export const TEST_TOURNAMENT: Tournament = {
  name: 'Test Cup',
  startDate: '2026-01-01',
  endDate: '2026-01-02',
  bestOf: 5,
  points: { win: 3, decidingSetWin: 2, decidingSetLoss: 1, loss: 0 },
};

/** What GET /api/state returns, with the given areas replaced. */
export function testState(areas: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    tournament: TEST_TOURNAMENT,
    rules: [],
    teams: [],
    players: [],
    matches: [],
    tournaments: [],
    entries: {},
    auction: { settings: DEFAULT_SETTINGS, unsold: [], joined: {} },
    ...areas,
  };
}

function http(): HttpTestingController {
  return TestBed.inject(HttpTestingController);
}

/** Lets pending promises (and the requests they start) run. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r));
}

/** Answers the request that is waiting for METHOD /api/path (query string ignored). */
export async function answer(
  method: string,
  path: string,
  body: object | string | null = null,
  status = 200,
): Promise<TestRequest> {
  await settle();
  const req = http().expectOne(
    (r) => r.method === method && r.url === `/api/${path}`,
    `${method} /api/${path}`,
  );
  if (status >= 400) req.flush(body, { status, statusText: 'Error' });
  else req.flush(body);
  await settle();
  return req;
}

/** Answers GET /api/state with the test state (or only the areas asked for). */
export async function answerState(areas: Record<string, unknown> = {}): Promise<void> {
  await settle();
  for (const req of http().match((r) => r.url === '/api/state')) {
    const wanted = req.request.params.get('areas')?.split(',');
    const all = testState(areas);
    req.flush(wanted ? Object.fromEntries(wanted.map((a) => [a, all[a]])) : all);
  }
  await settle();
}

/** Logs in as this user without going through the code, as if the token were already saved. */
export function logInAs(user: Partial<CloudUser>): CloudUser {
  const full: CloudUser = {
    phone: '+919876543210',
    organiser: false,
    playerId: null,
    bidderTeamId: null,
    ...user,
  };
  writeToken('test-token');
  TestBed.inject(Cloud).user.set(full);
  return full;
}

export const ORGANISER: Partial<CloudUser> = { phone: '+910000000000', organiser: true };
