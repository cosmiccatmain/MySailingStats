// Clubspot's public Parse API (usoda.org and most US club regatta sites read it in
// the browser). Shared by the search, the regatta pages and the sailor indexer.

export const PARSE_URL = "https://theclubspot.com/parse";
export const PARSE_APP_ID = "myclubspot2017"; // public app id shipped in every Clubspot site's page JS

export async function parse<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${PARSE_URL}/${path}`, {
    method: "POST",
    headers: { "X-Parse-Application-Id": PARSE_APP_ID, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Clubspot ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export const regattaPointer = (id: string) => ({ __type: "Pointer", className: "regattas", objectId: id });
export const parseDate = (iso: string) => ({ __type: "Date", iso });
