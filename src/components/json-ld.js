// Renders a <script type="application/ld+json"> tag from a plain object.
//
// The data is built from CMS fields (trip titles, FAQ answers, post bodies),
// and staff type those. JSON.stringify leaves "<" alone, so a title containing
// "</script>" would close the tag early and the rest would run as page HTML.
// Escaping "<", ">" and "&" as \u sequences keeps the JSON identical for any
// parser while making it impossible to break out of the script element.
// U+2028 and U+2029 are escaped too: valid in JSON, but line terminators to
// older JavaScript engines.
const UNSAFE = /[<>&\u2028\u2029]/g;

export function serialiseJsonLd(data) {
  return JSON.stringify(data).replace(UNSAFE, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

export default function JsonLd({ data }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serialiseJsonLd(data) }} />;
}
