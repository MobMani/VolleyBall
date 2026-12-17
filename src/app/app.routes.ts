import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { filter, from, map, of, switchMap, take } from 'rxjs';
import { Cloud } from './services/cloud';
import { TournamentService } from './services/tournament.service';

/** Only the logged-in admin may open these pages. Others go to the login page. */
const organiserOnly: CanActivateFn = () => {
  const router = inject(Router);
  return toObservable(inject(Cloud).user).pipe(
    filter((u) => u !== undefined), // wait until it is known who is logged in
    take(1),
    map((u) => !!u?.organiser || router.parseUrl('/login')),
  );
};

/**
 * The player form: the admin registers anyone; a logged-in person who is not a player yet
 * registers themselves. Not logged in: login page. Already a player: home page.
 */
const canRegisterPlayer: CanActivateFn = () => {
  const service = inject(TournamentService);
  const router = inject(Router);
  return toObservable(inject(Cloud).user).pipe(
    filter((u) => u !== undefined), // wait until it is known who is logged in
    take(1),
    switchMap((u) => {
      if (!u) return of(router.parseUrl('/login'));
      if (u.organiser) return of(true);
      return from(service.myPlayerId()).pipe(map((id) => (id ? router.parseUrl('/') : true)));
    }),
  );
};

/** Every page needs a login. Not logged in: the login page, which comes back here after. */
const loggedIn: CanActivateFn = (_route, state) => {
  const router = inject(Router);
  return toObservable(inject(Cloud).user).pipe(
    filter((u) => u !== undefined), // wait until it is known who is logged in
    take(1),
    map((u) =>
      u
        ? true
        : router.createUrlTree(['/login'], {
            queryParams: state.url && state.url !== '/' ? { next: state.url } : {},
          }),
    ),
  );
};

/** Pages anyone may open without logging in. */
const OPEN_PATHS = new Set(['login', 'organiser', 'players/new', '**']);

const allRoutes: Routes = [
  { path: '', title: 'Home', loadComponent: () => import('./pages/home').then((m) => m.Home) },
  {
    path: 'matches',
    title: 'Matches',
    loadComponent: () => import('./pages/matches').then((m) => m.Matches),
  },
  {
    path: 'matches/new',
    title: 'Add match',
    canActivate: [organiserOnly],
    loadComponent: () => import('./pages/match-form').then((m) => m.MatchForm),
  },
  {
    path: 'matches/:id/edit',
    title: 'Edit match',
    canActivate: [organiserOnly],
    loadComponent: () => import('./pages/match-form').then((m) => m.MatchForm),
  },
  {
    path: 'matches/:id',
    title: 'Match details',
    loadComponent: () => import('./pages/match-detail').then((m) => m.MatchDetail),
  },
  {
    path: 'table',
    title: 'Points table',
    loadComponent: () => import('./pages/points-table').then((m) => m.PointsTable),
  },
  {
    path: 'teams',
    title: 'Teams',
    loadComponent: () => import('./pages/teams').then((m) => m.Teams),
  },
  {
    path: 'teams/new',
    title: 'Register team',
    canActivate: [organiserOnly],
    loadComponent: () => import('./pages/register-team').then((m) => m.RegisterTeam),
  },
  {
    path: 'teams/:id',
    title: 'Team details',
    loadComponent: () => import('./pages/team-detail').then((m) => m.TeamDetail),
  },
  {
    path: 'players',
    title: 'Players',
    loadComponent: () => import('./pages/players').then((m) => m.Players),
  },
  {
    path: 'players/new',
    title: 'Register player',
    canActivate: [canRegisterPlayer],
    loadComponent: () => import('./pages/register-player').then((m) => m.RegisterPlayer),
  },
  {
    path: 'auction',
    canActivate: [organiserOnly],
    title: 'Player auction',
    loadComponent: () => import('./pages/auction').then((m) => m.Auction),
  },
  {
    path: 'room',
    title: 'Auction room',
    loadComponent: () => import('./pages/room').then((m) => m.Room),
  },
  {
    path: 'login',
    title: 'Log in',
    loadComponent: () => import('./pages/login').then((m) => m.Login),
  },
  { path: 'organiser', redirectTo: 'login' },
  {
    path: 'tournaments/new',
    title: 'New tournament',
    canActivate: [organiserOnly],
    loadComponent: () => import('./pages/new-tournament').then((m) => m.NewTournament),
  },
  {
    path: 'rules',
    title: 'Rules',
    loadComponent: () => import('./pages/rules').then((m) => m.Rules),
  },
  { path: '**', redirectTo: '' },
];

export const routes: Routes = allRoutes.map((r) =>
  OPEN_PATHS.has(r.path ?? '') ? r : { ...r, canActivate: [loggedIn, ...(r.canActivate ?? [])] },
);
