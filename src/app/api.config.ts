/**
 * Where the ASP.NET Core API (the api folder) is.
 *
 * "/api" works when the API and this app are on the same site, and with "npm start", which
 * forwards /api to the API on http://localhost:5080 (see proxy.conf.json). If the API is on
 * another address, put it here in full, e.g. "https://volley-api.example.com/api", and add this
 * app's address to "Cors:Origins" in the API's appsettings.json.
 */
export const API_URL = '/api';
