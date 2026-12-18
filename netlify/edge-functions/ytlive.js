// Netlify edge function: which YouTube channels are live right now, with no API key.
// GET /api/ytlive?ids=UC...,UC...
//   -> { checked: "<ISO time>", channels: { "UC...": { state, vid, title } } }
//   state: "live" (streaming now) | "upcoming" (scheduled, not started) | "none" | "unknown" (couldn't tell)
// It reads each channel's public youtube.com/channel/<id>/live page here on Netlify's servers, so the
// browser only downloads this small JSON (the pages themselves are 1-1.5 MB each). Netlify caches the
// answer for 2 minutes, so many refreshes cost one check.
const CHANNEL_ID = /^UC[\w-]{22}$/;
const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function checkChannel(id, debug) {
  try {
    const res = await fetch(`https://www.youtube.com/channel/${id}/live?hl=en&gl=US`, {
      headers: { 'Accept-Language': 'en-US,en;q=0.9', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' }
    });
    if (!res.ok) return { state: 'unknown' };
    const html = await res.text();
    // When a channel is live (or has a stream scheduled), /live is that video's watch page. YouTube serves
    // servers a page without the canonical link, so also read the embedded player data (videoDetails).
    const details = (html.match(/"videoDetails":\{[^]*?"isCrawlable"/) || html.match(/"videoDetails":\{.{0,4000}/s) || [''])[0];
    const vid = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/) || [])[1]
      || (details.match(/"videoId":"([\w-]{11})"/) || [])[1];
    if (!vid) return html.includes(`"externalId":"${id}"`) || html.includes(`/channel/${id}`) ? { state: 'none' } : { state: 'unknown' };
    let title = decode((html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || '');
    if (!title) { try { title = JSON.parse(`"${(details.match(/"title":"((?:[^"\\]|\\.)*)"/) || [])[1] || ''}"`); } catch (e) { title = ''; } }
    // A scheduled stream can carry isLive:true too, so "upcoming" wins unless people are watching now.
    const upcoming = /"isUpcoming":true/.test(details || html);
    const watchingNow = /"isLiveNow":true/.test(html) || /watching now/i.test(html);
    const live = watchingNow || (!upcoming && /"isLive":true/.test(details));
    if (debug) {
      const around = (needle, n = 3, w = 260) => { const out = []; let i = -1; while (out.length < n && (i = html.indexOf(needle, i + 1)) !== -1) out.push(html.slice(Math.max(0, i - 40), i + w)); return out; };
      return { state: 'debug', vid, title, live, upcoming, vd: around('"videoDetails"'), isLive: around('"isLive"', 2, 120), vidCtx: around(`"videoId":"${vid}"`, 2, 300), ogTitle: (html.match(/<meta property="og:title" content="([^"]*)"/) || [])[1], ytInitialPlayer: html.includes('ytInitialPlayerResponse') };
    }
    return { state: live ? 'live' : upcoming ? 'upcoming' : 'none', vid, title };
  } catch (err) {
    return { state: 'unknown' };
  }
}

export default async (request) => {
  const ids = [...new Set((new URL(request.url).searchParams.get('ids') || '').split(','))].filter(id => CHANNEL_ID.test(id)).slice(0, 25);
  const debug = new URL(request.url).searchParams.has('debug');
  const results = await Promise.all(ids.map(id => checkChannel(id, debug)));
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
