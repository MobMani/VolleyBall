# Volleyball tournament app

Angular app with an ASP.NET Core Web API and no database. The API (in `api/`) keeps the content in
JSON files in `api/VolleyBall.Api/App_Data` and serves it to the app over HTTP. See
[api/README.md](api/README.md) for how the API works.

## Run it

Needs Node.js 22.22.3+, 24.15+ or 26+, and the .NET 10 SDK for the API.

Start the API and the app in two terminals:

```
npm run api      # the API on http://localhost:5080
```

```
npm install
npm start        # the app on http://localhost:4200; /api calls go to the API
```

```
npm test                 # checks the points logic and your JSON files
dotnet test api          # the API's tests, including the same checks
npm run build            # output: dist/volley-app/browser
```

## Register teams and players, then hold the auction

The app starts with no teams, players or matches.

1. **Teams > Register team** for each team.
2. **Players > Register** for each player, with their mobile number. Players have no team yet.
3. **Auction**: set the purse, base price, bid step and squad size, then call players up one at
   a time. Teams raise the bid by the step; **Sold** gives the player to the highest bidder,
   **Unsold** keeps them for later. **Delete** buttons on the Players and team pages remove
   players and teams.

## Tournaments

**Matches > New tournament**: name, start date, optional end date, and **League** or
**Knockout**. Tournaments starting today or later are listed in the **Upcoming** tab of the
Matches page. Fixtures are not created from them yet; matches still come from `matches.json`.

## Offline or online

- **Offline** (`firebaseConfig` is `null` in `src/app/firebase.config.ts`): everything is saved in
  the one browser and the auction runs on one screen. Only the admin number can make changes
  after logging in at `#/login`, but no SMS code is sent, so anyone who types the admin number on
  that device gets in.
- **Online**: data is shared through Firebase and everyone logs in with their mobile number and
  an SMS code.
  - The **organiser** registers, deletes, creates tournaments and runs the auction.
  - Each team's **bidder** (the number the organiser sets for the team) enters the
    **auction room** on their phone and bids for that team.
  - **Players** log in with the number they registered with.
  - Everyone else can only look. Mobile numbers are only visible to the organiser.

## Set up online (Firebase)

1. In [console.firebase.google.com](https://console.firebase.google.com), **Add project**.
2. **Upgrade to the Blaze (pay-as-you-go) plan.** Firebase charges for each SMS code it sends,
   and SMS login is not available on the free plan. Set a budget alert in Google Cloud billing.
3. **Build > Firestore Database > Create database**, production mode, a nearby region
   (e.g. `asia-south1`).
4. **Build > Authentication > Get started > Sign-in method**: enable **Phone**. While testing,
   add **Phone numbers for testing** there (a number and a fixed code); they log in without
   sending an SMS or costing anything.
5. **Authentication > Settings > Authorized domains**: `localhost` is there already; the
   `.web.app` address is added when you deploy. Add your own domain if you use one.
6. The admin number is set in two places that must match: `src/app/admins.ts` and the
   `organiser()` line in `firestore.rules`. It is `+910000000000` (typed as 0000000000) now.
7. **Project settings > Your apps > Web (`</>`)**: register the app and paste its
   `firebaseConfig` into `src/app/firebase.config.ts`.
8. Publish the security rules and the app:

   ```
   npx firebase-tools login
   npx firebase-tools use --add          # choose your project
   npm run build
   npx firebase-tools deploy             # uploads firestore.rules and the app
   ```

   The app is then at `https://<project-id>.web.app`. The auction room is
   `https://<project-id>.web.app/#/room`.

Mobile numbers typed without a country code are taken as +91. Change `DEFAULT_COUNTRY_CODE` in
`src/app/services/phone.ts` if most players are elsewhere.

### On auction day

1. The organiser logs in, opens **Auction**, and if this browser has teams and players from
   before, taps **Copy them online**.
2. In **Auction room**, add each team's **bidder number**.
3. Each bidder logs in on their phone and opens the room link, then **Enter the room**.
4. Keep the organiser's auction screen open the whole time: it accepts the bids, one at a time,
   in the order they reach Firebase. Bids for the wrong amount (someone bid first) are dropped,
   and the bidder sees "Your bid was not taken".
5. The organiser can still tap bids on the auction screen for a team whose bidder is not online.
6. Changing or removing a team's number takes that person out of the room.

## Change the content

| File in `api/VolleyBall.Api/App_Data` | What it holds                                            |
| ------------------------------------- | -------------------------------------------------------- |
| `tournament.json`                     | Name, dates, `bestOf` (1, 3 or 5) and points per result  |
| `teams.json`                          | Teams, logo path, captain's player id                    |
| `players.json`                        | Players, team id ("" until sold), jersey no., photo path |
| `matches.json`                        | Fixtures and set scores                                  |
| `rules.json`                          | Text on the Rules page                                   |

### Enter a result

In `matches.json`, change `status` and add the sets. The winner and points table update by themselves.

```json
{
  "id": "5",
  "homeId": "smashers",
  "awayId": "spikers",
  "dateTime": "2026-12-20T16:00",
  "venue": "Main Court",
  "status": "completed",
  "sets": [
    { "home": 25, "away": 20 },
    { "home": 25, "away": 18 },
    { "home": 25, "away": 22 }
  ]
}
```

`status` is `upcoming`, `live` or `completed`. Run `npm test` or `dotnet test api` after editing: they
report unknown teams, duplicate ids and completed matches without a winner. The API also lists these
as warnings when it starts.

The API reads the files when it starts, so **restart the API after editing a file by hand**.

### Add photos and logos

Put player photos in `public/images/players` (about 300x300, WebP or JPG) and set
`"photo": "images/players/arjun-nair.webp"`. Logos go in `public/images/teams`.
A missing file shows a default picture.

### Best of 3

Set `"bestOf": 3` in `tournament.json`, adjust `points` if needed, and update the text in `rules.json`.
Also change the existing results in `matches.json`, because they are best of 5.

### Rename the app

The name also appears in `src/index.html` and `public/manifest.webmanifest`.

## Put it online

The app needs the API running somewhere, with its `App_Data` folder. See
[api/README.md](api/README.md#deploy) for publishing the API.

Upload the contents of `dist/volley-app/browser` to any static host over HTTPS. If the API is not on
the same site under `/api`, set its full address in `src/app/api.config.ts` and add the app's address
to `Cors:Origins` in `api/VolleyBall.Api/appsettings.json`. For a subfolder such as GitHub Pages,
build with the folder name:

```
npx ng build --base-href /your-repo-name/
```

After a result changes, update `matches.json` on the server and restart the API. No new build is
needed.

## Code map

- `api/`: the ASP.NET Core Web API and its JSON files (see `api/README.md`)
- `src/app/api.config.ts`: the API's address
- `src/app/services/tournament.service.ts`: loads the data from the API and every change to it
- `src/app/services/cloud.ts`: everything that talks to Firebase
- `src/app/services/room-host.ts`: the organiser's referee for the online room
- `src/app/services/phone.ts`: mobile number format and default country code
- `src/app/services/auction-rules.ts`: purse, next bid, who may bid
- `firestore.rules`: who may read and write what online
- `src/app/services/standings.ts`: points table and data checks
- `src/app/pages`: one file per screen
- `src/app/shared`: reusable cards, header and picture
