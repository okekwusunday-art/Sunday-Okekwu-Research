const HOST = "sunday-okekwu-research.pages.dev";
const KEY = "5a6cc8c434ceea0273a36d55d11e8c142a9486ad";
const KEY_LOCATION = "https://" + HOST + "/indexnow-key.txt";
export async function notifyIndexNow(urls) {
  const unique = [...new Set((urls || []).filter(value => typeof value === "string" && value.startsWith("https://" + HOST + "/")))];
  if (!unique.length) return { submitted: 0, status: "skipped" };
  const response = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: unique.slice(0, 10000) })
  });
  return { submitted: unique.length, status: response.status === 200 || response.status === 202 ? "accepted" : "rejected", httpStatus: response.status };
}
