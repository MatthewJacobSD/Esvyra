// Two ribbons drifting in opposite directions; hover pauses them.
const ROW_A = ["Engage", "Strategize", "Visualize", "Yield", "Report", "Automate"];
const ROW_B = ["Shopify", "Google Analytics", "Slack", "Stripe", "Meta Ads", "TikTok Ads", "Notion", "HubSpot", "Android agent", "iOS agent"];

function Row({ items, reverse, big }) {
  const loop = [...items, ...items];
  return (
    <div className={`marquee__row${reverse ? " is-reverse" : ""}${big ? " is-big" : ""}`}>
      <div className="marquee__track">
        {loop.map((w, i) => (
          <span key={i} className="marquee__item" aria-hidden={i >= items.length}>
            <span>{big && <b>{w[0]}</b>}{big ? w.slice(1) : w}</span>
            <i aria-hidden="true">✦</i>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function Marquee() {
  return (
    <section className="marquee" aria-label="The six stages, and the tools Esvyra connects">
      <Row items={ROW_A} big />
      <Row items={ROW_B} reverse />
    </section>
  );
}
