# Volleyball tournament app

Angular app with an ASP.NET Core Web API and no database. The API is in its own repository,
[MobMani/Volleyballbackend](https://github.com/MobMani/Volleyballbackend): it keeps the content in JSON files in
`VolleyBall.Api/App_Data` and serves it to the app over HTTP. Its README explains how it works.

## Run it

Needs Node.js 22.22.3+, 24.15+ or 26+, and the .NET 10 SDK for the API.

Clone the two repositories side by side:

```
volleyball-app/
  VolleyBall/            this app
  Volleyballbackend/     the API (https://github.com/MobMani/Volleyballbackend)
```

Start the API and the app in two terminals, both from this folder:

```
npm run api      # the API on http://localhost:5080
```

```
npm install
npm start        # the app on http://localhost:4200; /api calls go to the API
```

```
npm test                 # the app's tests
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
Matches page.

## Matches and results

The organiser adds fixtures with **Matches > Add match** (teams, date and time, venue) and changes
them with **Edit** on the match page. Everyone else can only look.

On the match page, the organiser keeps the score:

- **Start match**, then tap **+1** for the team that won each rally. Every tap is saved at once,
  so everyone following the match sees the score change. **−1** takes back a mistake.
- When a set is won (25 points, 15 in the deciding set, with a 2-point lead), tap
  **Start set 2** and so on. Once a team has won the match, tap **Finish match**.
- **Enter the result** (or **Correct scores**) types in all the set scores at once, e.g. after the
  match, and changes the status.

The points table follows the finished matches by itself. The API refuses scores that cannot
happen, such as 30-20, a set after the match was won, or a finished match without a winner, and the
app explains why before saving. A team with matches cannot be deleted until its matches are.

## Who can do what

Everyone logs in with their mobile number and a 6-digit code sent by SMS. The API decides who may
do what, so nobody can get round it from their own phone.

- The **organiser** (a number in `Auth:Admins` in the API's `VolleyBall.Api/appsettings.json`)
  registers, deletes, creates tournaments, adds matches, keeps the scores and runs the auction.
- Each team's **bidder** (the number the organiser sets for the team) enters the
  **auction room** on their phone and bids for that team.
- **Players** log in with the number they registered with and join tournaments. Someone who is
  not registered yet can register themselves after logging in.
- Everyone else can only look. Mobile numbers are only sent to the organiser.

Every open app is updated as soon as anything changes: a bid, a sale, a new player.

While developing, no SMS is sent: the organiser number `0000000000` logs in with the code
`123456`, and the code for any other number is written in the API's console window. Sending real
SMS needs an SMS provider; see the [API's README](https://github.com/MobMani/Volleyballbackend#log-in-and-sms).

Mobile numbers typed without a country code are taken as +91. Change `DEFAULT_COUNTRY_CODE` in
`src/app/services/phone.ts` and `DefaultCountryCode` in the API's `VolleyBall.Api/Services/Phone.cs` if
most players are elsewhere.

### On auction day

1. The organiser logs in and opens **Auction**.
2. In **Auction room**, add each team's **bidder number**.
3. Each bidder logs in on their phone, opens the room link (`/#/room`), then **Enter the room**.
4. Each bid goes to the API, which takes them one at a time. A bid for the wrong amount (someone
   bid first) is refused, and the bidder sees "Your bid was not taken".
5. The organiser can still tap bids on the auction screen for a team whose bidder is not online.
6. Changing or removing a team's number takes that person out of the room.

## Change the content

| File in the API's `App_Data`       | What it holds                                            |
| ---------------------------------- | -------------------------------------------------------- |
| `tournament.json`                  | Name, dates, `bestOf` (1, 3 or 5), points, set points    |
| `teams.json`                       | Teams, logo path, captain's player id                    |
| `players.json`                     | Players, team id ("" until sold), jersey no., photo path |
| `matches.json`                     | Fixtures and set scores (entered in the app)             |
| `rules.json`                       | Text on the Rules page                                   |
| `tournaments.json`, `entries.json` | Tournaments created in the app, and who joined each one  |
| `auction.json`                     | Auction rules, the player up now, bids, who is in room   |
| `private.json`                     | Mobile numbers of players and team bidders. Keep private |
| `uploads/`                         | Photos and logos picked in the app                       |

Teams, players, tournaments, matches, results and the auction are entered in the app; the API
writes these files.

### Edit a result by hand

Results are normally entered in the app (see [Matches and results](#matches-and-results)). To
change `matches.json` by hand, set `status` and the sets:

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

`status` is `upcoming`, `live` or `completed`. Run `dotnet test` in the API after editing: it
report unknown teams, duplicate ids and completed matches without a winner. The API also lists these
as warnings when it starts.

The API reads the files when it starts, so after editing a file by hand **restart the API**
(or, logged in as the organiser, send `POST /api/admin/reload`).

### Add photos and logos

Pick them in the app when registering a team or player: the API saves them in
`App_Data/uploads`. You can also put files in `public/images/players` or `public/images/teams`
(about 300x300, WebP or JPG) and set e.g. `"photo": "images/players/arjun-nair.webp"`.
A missing file shows a default picture.

### Best of 3

Set `"bestOf": 3` in `tournament.json`, adjust `points` if needed, and update the text in `rules.json`.
Also change the existing results in `matches.json`, because they are best of 5.

Sets go to 25 points, and the deciding set (the 3rd of 3 or the 5th of 5) to 15. For other
numbers, e.g. 21 and 11, add `"setPoints": 21, "decidingSetPoints": 11` to `tournament.json` and
restart the API.

### Rename the app

The name also appears in `src/index.html` and `public/manifest.webmanifest`.

## Put it online

The app needs the API running somewhere, with its `App_Data` folder. See the
[API's README](https://github.com/MobMani/Volleyballbackend#deploy) for publishing it.

Upload the contents of `dist/volley-app/browser` to any static host over HTTPS. If the API is not on
the same site under `/api`, set its full address in `src/app/api.config.ts` and add the app's address
to `Cors:Origins` in the API's `appsettings.json`. For a subfolder such as GitHub Pages,
build with the folder name:

```
npx ng build --base-href /your-repo-name/
```

Results are entered in the app, so no new build or restart is needed when a match is played.

## Code map

- `src/app/api.config.ts`: the API's address
- `src/app/services/tournament.service.ts`: loads the data from the API, follows its live
  updates, and sends every change to it
- `src/app/services/cloud.ts`: logging in through the API
- `src/app/services/api.ts`: sends the log-in token, turns API errors into messages
- `src/app/services/phone.ts`: mobile number format and default country code
- `src/app/services/auction-rules.ts`: purse, next bid, who may bid (for the buttons; the API
  checks the same rules)
- `src/app/services/standings.ts`: points table and data checks
- `src/app/services/set-rules.ts`: when a set and a match are over (the API checks the same rules)
- `src/app/pages`: one file per screen
- `src/app/shared`: reusable cards, header, picture and the score editor
