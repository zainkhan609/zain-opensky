// Well-known sites people name without an address. Only these bare names
// become websites; any other single word stays an app name or a request
// for the model, never a guessed domain.
const siteNames = {
  youtube: "https://www.youtube.com/",
  youtubemusic: "https://music.youtube.com/",
  google: "https://www.google.com/",
  googlemaps: "https://maps.google.com/",
  gmail: "https://mail.google.com/",
  facebook: "https://www.facebook.com/",
  instagram: "https://www.instagram.com/",
  tiktok: "https://www.tiktok.com/",
  twitter: "https://x.com/",
  x: "https://x.com/",
  linkedin: "https://www.linkedin.com/",
  github: "https://github.com/",
  chatgpt: "https://chatgpt.com/",
  daraz: "https://www.daraz.pk/",
  rozee: "https://www.rozee.pk/",
  indeed: "https://www.indeed.com/",
  wikipedia: "https://www.wikipedia.org/",
  amazon: "https://www.amazon.com/",
  reddit: "https://www.reddit.com/",
  pinterest: "https://www.pinterest.com/",
  acca: "https://www.accaglobal.com/",
};
const loopback = (hostname) =>
  hostname === "localhost" ||
  hostname === "127.0.0.1" ||
  hostname === "[::1]" ||
  hostname.endsWith(".localhost");
// Normalize what a person or model typed into a website address: a full
// http(s) URL, a bare domain such as youtube.com or www.google.com/news,
// or a well-known site name. Plain http is upgraded to https, except on
// this computer, where a local server may only speak http. Credentials,
// other schemes and anything with spaces or control characters are refused.
function websiteURL(raw) {
  if (
    typeof raw !== "string" ||
    !raw ||
    raw.length > 4096 ||
    /[\s\\\p{Cc}\p{Cf}]/u.test(raw)
  )
    return null;
  const name = raw.toLowerCase().replace(/[-_]/g, "");
  if (Object.hasOwn(siteNames, name)) return siteNames[name];
  let text = raw;
  if (/^https?:\/\//i.test(text)) {
    if (/^https?:\/\/[^/?#]*@/i.test(text)) return null;
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.startsWith("//")) {
    // file:, javascript:, data: and friends never become websites. A
    // bare host:port has digits after the colon and is handled below.
    if (!/^[^/?#:]+:\d+(?:[/?#]|$)/.test(text)) return null;
    text = "https://" + text;
  } else {
    // A bare domain needs a dot and a letter ending, so a lone word or a
    // file name like notes.txt stays out. notes.txt would pass the shape,
    // so common file endings are refused too.
    const host = /^([^/?#]+)/.exec(text)?.[1] ?? "";
    if (
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}\.?$/i.test(host) ||
      /\.(?:txt|pdf|docx?|xlsx?|pptx?|zip|exe|msi|dmg|png|jpe?g|gif|mp[34]|mov|csv|json|html?)$/i.test(
        host,
      )
    )
      return null;
    text = "https://" + text;
  }
  try {
    const url = new URL(text);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return null;
    if (url.protocol === "http:" && !loopback(url.hostname))
      url.protocol = "https:";
    return url.href;
  } catch {}
  return null;
}
module.exports = { websiteURL, siteNames };
