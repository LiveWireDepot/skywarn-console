// Netlify edge function: which YouTube channels are live right now, with no API key.
// GET /api/ytlive?ids=UC...,UC...
//   -> { checked: "<ISO time>", channels: { "UC...": { state, vid, title } } }
//   state: "live" (streaming now) | "upcoming" (scheduled, not started) | "none" | "unknown" (couldn't tell)
// It reads each channel's public youtube.com/channel/<id>/live page here on Netlify's servers, so the
// browser only downloads this small JSON (the pages themselves are 1-1.5 MB each). Netlify caches the
// answer for 2 minutes, so many refreshes cost one check.
const CHANNEL_ID = /^UC[\w-]{22}$/;
const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function checkChannel(id) {
  try {
    const res = await fetch(`https://www.youtube.com/channel/${id}/live?hl=en&gl=US`, {
      headers: { 'Accept-Language': 'en-US,en;q=0.9', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' }
    });
    if (!res.ok) return { state: 'unknown' };
    const html = await res.text();
    // When a channel is live (or has a stream scheduled), /live is that video's watch page. YouTube serves
    // servers a slimmer page than browsers get (no canonical link, no <meta> title), so read its embedded data.
    // Plain indexOf + small slices, not regexes over the whole 1+ MB page: Netlify allows 50 ms of CPU per request.
    const after = (needle, len) => { const i = html.indexOf(needle); return i === -1 ? '' : html.slice(i + needle.length, i + needle.length + len); };
    const unjson = str => { try { return JSON.parse(`"${str}"`); } catch (e) { return str; } };
    const vid = (after('<link rel="canonical" href="https://www.youtube.com/watch?v=', 11).match(/^[\w-]{11}$/) || [])[0]
      || (after('"currentVideoEndpoint":{', 800).match(/"videoId":"([\w-]{11})"/) || [])[1]
      || (after('"videoDetails":{', 4000).match(/"videoId":"([\w-]{11})"/) || [])[1];
    if (!vid) return html.includes(`"externalId":"${id}"`) || html.includes(`/channel/${id}`) ? { state: 'none' } : { state: 'unknown' };
    const title = decode((after('<meta name="title" content="', 300).match(/^[^"]*/) || [''])[0])
      || unjson((after('"playerOverlayVideoDetailsRenderer":{"title":{"simpleText":"', 400).match(/^(?:[^"\\]|\\.)*/) || [''])[0]);
    // "N watching now" only appears while a stream is on the air. A scheduled stream says isUpcoming.
    const live = html.includes('"isLiveNow":true') || html.includes(' watching now');
    const upcoming = !live && html.includes('"isUpcoming":true');
    return { state: live ? 'live' : upcoming ? 'upcoming' : 'none', vid, title };
  } catch (err) {
    return { state: 'unknown' };
  }
}

export default async (request) => {
  const ids = [...new Set((new URL(request.url).searchParams.get('ids') || '').split(','))].filter(id => CHANNEL_ID.test(id)).slice(0, 25);
  const results = await Promise.all(ids.map(checkChannel));
  const channels = Object.fromEntries(ids.map((id, i) => [id, results[i]]));
  return new Response(JSON.stringify({ checked: new Date().toISOString(), channels }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60',
      'Netlify-CDN-Cache-Control': 'public, max-age=120, stale-while-revalidate=60'
    }
  });
};

export const config = { path: '/api/ytlive' };
