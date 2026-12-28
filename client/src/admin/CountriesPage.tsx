/** The admin page's Countries: the world by visits, and every country with its visits and players. */
import type { CountriesAnswer, VisitsAnswer } from "../../../server/src/adminApi.js";
import { WorldMap } from "./Charts.js";
import { countryFlag, countryName } from "./countries.js";
import { useHistory, type Asker } from "./live.js";
import { changeOf, countriesOf, percent, total, words } from "./numbers.js";
import { Card, Table } from "./parts.js";
import { NO_VISITS, Shown, againstOf, sinceWords } from "./Period.js";

export function CountriesPage({ asker, days }: { asker: Asker; days: number }) {
  const visits = useHistory<VisitsAnswer>(asker, "/admin/api/visits", days);
  const players = useHistory<CountriesAnswer>(asker, "/admin/api/countries", days);
  return (
    <Shown history={visits} nothing={NO_VISITS}>
      {(answer) => <Countries visits={answer} players={players.answer} days={days} />}
    </Shown>
  );
}

/** `players`: null until they are here. */
export function Countries({ visits: { now, before, since, today }, players, days }: { visits: VisitsAnswer; players: CountriesAnswer | null; days: number }) {
  const whole = total(now.country);
  // Today isn't over: beside a whole day every country would be down.
  const against = days === 1 ? null : againstOf(since, today, days);
  const change = (code: string) => changeOf(now.country[code] ?? 0, before.country[code] ?? 0)?.words ?? "new";
  const played = players?.now.players ?? {};
  const codes = countriesOf(now.country, played);
  return (
    <div className="admin__view">
      <Card title="Visits by country" says="The more a country stands out, the more visits">
        <WorldMap visits={now.country} explained />
      </Card>
      <Card title="All countries" says={`Players are counted once for each game they play.${against ? ` The change is against ${against}.` : ""}`}>
        {codes.length === 0 ? (
          <p>No visits in this time.</p>
        ) : (
          <Table
            heads={["Country", "Visits", "Share", ...(against ? ["Change"] : []), "Players"]}
            rows={codes.map((code) => ({
              key: code,
              cells: [
                <>
                  <span aria-hidden>{countryFlag(code)}</span> {countryName(code)}
                </>,
                words(now.country[code] ?? 0),
                `${percent(now.country[code] ?? 0, whole)}%`,
                ...(against ? [change(code)] : []),
                players ? words(played[code] ?? 0) : "…",
              ],
            }))}
          />
        )}
      </Card>
      <p className="admin__foot admin__wide12">{[sinceWords(since, today, days), "The country is Cloudflare’s guess from the internet address. Someone with a VPN shows where that is."].filter(Boolean).join(" ")}</p>
    </div>
  );
}
