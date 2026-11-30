# Weather Clock

A clock face for the BUSY Bar's 72×16 LED front display. The time and the date rotate with the local weather
(the current conditions, feels like, humidity, wind, today's high and low, the chance of precipitation, sunrise and
sunset, the UV index and a 5-day forecast), beside or behind an animated scene of the weather outside. Around each
sunrise and sunset, the scene follows the sun through golden hour, the sun on the horizon and the afterglow, in a
version that matches the weather.

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).

## What it shows

### Layouts

| Layout | Scene | Text |
|---|---|---|
| **Weather window** (default) | a 26×16 animated window at the left | centered in the 46 px to its right |
| **Full screen** | the whole 72×16, dimmed so the text reads on top | centered on the screen |

START switches between them until the app restarts, so you can compare them; the **Layout** setting picks the
one it starts with.

### Pages

Most pages are a small label over a big value. Temperatures are tinted by how warm they are (blue, green, amber,
red).

| Page | Label | Value | Setting |
|---|---|---|---|
| Time | | `4:05` `PM` (or `16:05`) | always |
| Date | `MONDAY` | `30 NOV` (full screen: `MON 30 NOV`) | always |
| Now | `RAIN`, `PT CLOUDY`, … | `41°F` | always |
| Sunrise/sunset, as it happens | `SUNSET IN` / `SUNSET` | `12 MIN` / `NOW` / `18M AGO` | Sunrise/sunset |
| Feels like | `FEELS LIKE` | `37°` | Feels like |
| Humidity | `HUMIDITY` | `62%` | Humidity |
| Wind | `WIND NW` (`WIND NW G25` when gusts are 10 or more above the wind) | `12 MPH` or `CALM` | Wind |
| High/low | `TODAY` | `48°/31°` | Today's high/low |
| Precipitation | `PRECIP` | `40%` (today's chance) | Chance of precipitation |
| Next sunrise or sunset | `SUNRISE` / `SUNSET` | `7:31 AM` | Sunrise/sunset |
| UV (daytime only) | `UV INDEX` | `3 MOD` (LOW, MOD, HIGH, V HI, EXTR) | UV index |
| 5-day forecast, a page per day | `TUE RAIN` | `48°/31°` | 5-day forecast |

A cycle shows the time, then the other pages two at a time with the time between each pair, and ends with the
forecast. With everything on, a cycle lasts about 70 seconds. Then the app picks the scene again from the latest
reading, so a change in the weather (or the sun) shows within about a minute. A short cycle repeats to fill at
least 40 seconds, so the backdrop isn't restarted every few seconds.

Before the first reading arrives, and when the last one is more than 3 hours old, a calm dusk scene shows the time
and the date only. Without a location the rotation adds `NO LOCATION` / `SETUP`.

### Scenes

| Weather (WMO codes) | Scene |
|---|---|
| Clear (0) | sun with turning rays; moon and twinkling stars at night |
| Partly cloudy (1, 2) | sun or moon with clouds drifting past |
| Cloudy (3, and any unknown code) | layers of grey cloud; a moon behind them at night |
| Fog (45, 48) | mist bands drifting over the hills |
| Drizzle (51–57) | light, sparse drops |
| Rain (61, 63, 66, 80, 81) / heavy rain (65, 67, 82) | falling rain; heavy rain slants and is denser |
| Snow (71, 73, 77, 85) / heavy snow (75, 86) | swaying flakes on snowy ground; heavy snow blows sideways |
| Thunderstorm (95–99) | heavy rain with lightning strikes that light up the sky |

**Sunrise and sunset.** Times are minutes from the event (negative: before it):

| Stage | Sunset | Sunrise |
|---|---|---|
| Golden hour: a big low sun in a warm sky | −45 to −12 | +12 to +45 |
| On the horizon: half a red sun, the strongest colors | −12 to +8 | −8 to +12 |
| Afterglow, or first light: the glow on the horizon and the first (or last) stars | +8 to +35 | −35 to −8 |

Each stage comes in five versions for the weather. Clear is vivid, partly cloudy has clouds lit from below,
overcast (also fog and drizzle) is muted with the sun barely showing, and rain and snow fall through the colors.

## Settings

Apps → Weather Clock → Setup on the bar (Layout, Units, Clock and the switches), or the app's settings in the bar's
web interface (all of them, including Location). Changes apply the next time the app starts.

| Setting | Options | Default |
|---|---|---|
| Layout | Weather window, Full screen | Weather window |
| Units | US (°F, mph), Metric (°C, km/h) | US |
| Clock | 12-hour, 24-hour | 12-hour |
| Location | Auto (the bar's location), or a city you pick | Auto |
| Feels like, Humidity, Wind, Today's high/low, Chance of precipitation, Sunrise/sunset, UV index, 5-day forecast | on/off | on |

**Location.** The weather is for the coordinates in this setting. "Auto" uses the bar's location when the bar
knows it. If the screen shows `NO LOCATION` / `SETUP`, open the bar's web interface, go to the app's settings, and
pick your city.

## Controls

- **Back:** quit.
- **OK:** back to live weather (from the demo), and fetch the weather now.
- **START:** switch between the weather window and full screen.
- **Encoder:** a demo of every scene (13 weather scenes, then the 15 sunrise and sunset versions) with made-up
  readings, for a look at each one or for screenshots. OK goes back to live weather.

## Privacy and data

The app sends the location's coordinates, rounded to 2 decimals (about 1 km), to Open-Meteo's forecast API
(`api.open-meteo.com`) when it starts and every 15 minutes after. Nothing else leaves the bar. The last reading is
kept in the app's local storage on the bar, so a restart shows the weather at once. Open-Meteo's free API is for
non-commercial use; see its [terms](https://open-meteo.com/en/terms).

If a request fails, the clock keeps running on the last reading (or the dusk scene) and the app tries again after
3, 6, 12, 24, 48 and 60 seconds, then every 15 minutes.

## Install

Download `io.github.mertzjames.wxclock-<version>.tgz` from this app's GitHub Release and upload it to your bar.
See [Installing apps](../../docs/INSTALLING.md).

## Develop

```bash
tools/check.sh weather-clock                     # render, build, typecheck, tests
python3 apps/weather-clock/renderer/review.py <out_dir>   # LED contact sheets of every scene and page
tools/deploy.sh weather-clock                    # install and launch on the bar in .env
```

| Path | What |
|---|---|
| `renderer/scenes.py` | every scene, drawn at any width (26 px window, 72 px full screen) |
| `renderer/build.py` | renders, writes `app/src/animations/*.anim`, `app/shared/generated/show.ts` (fonts, layout) and icons |
| `renderer/review.py`, `renderer/pages_dump.mts` | contact sheets from the real app code and the generated `.anim` files |
| `app/shared/weather.ts` | settings, the Open-Meteo response, conditions, sunrise/sunset stages, formatting, the rotation |
| `app/shared/pages.ts` | lays the rotation out as show-runner pages for a layout |
| `app/shared/api.ts` | the request, retries and cache |
| `app/src/main.ts` | wires it to the show runner, the settings and the buttons |
| `tests/logic.test.mts`, `tests/text_parity.py` | logic tests; the bar's text matches the renderer and fits |

**Add a weather scene:** draw it in `renderer/scenes.py` (add it to `ASSETS` and `DRAW`), map its codes in
`conditionOf`/`assetFor` (`app/shared/weather.ts`), give it a label, and add a demo step.

**Add a metric:** add its field to the Open-Meteo request (`forecastUrl`) and `parseOpenMeteo`, a page in
`infoSlides`, a boolean in `app/src/appmeta/settings.json` and `SETTINGS_DEFAULTS`, and test its widest text in
`tests/logic.test.mts`.

Design notes and decisions: [docs/DECISIONS.md](docs/DECISIONS.md).
