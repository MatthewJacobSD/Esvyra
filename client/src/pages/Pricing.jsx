import { useState } from "react";
import { PLANS, YEARLY_DISCOUNT, getPlan, isContactSales, priceFor } from "@esvyra/shared/plans";
import { Link } from "../lib/router.jsx";

function PlanPrice({ plan, billing }) {
  if (isContactSales(plan)) {
    return (
      <>
        <p className="plan__price">
          <span className="plan__amount">Custom</span>
        </p>
        <p className="plan__billed">Tailored pricing and terms</p>
      </>
    );
  }
  const price = priceFor(plan, billing);
  return (
    <>
      <p className="plan__price">
        <span className="plan__amount">€{price}</span>
        <span className="plan__unit">{plan.priceMonthly === 0 ? "forever" : "per user / month"}</span>
      </p>
      <p className="plan__billed">
        {plan.priceMonthly === 0
          ? "No credit card needed"
          : billing === "yearly"
            ? `Billed yearly at €${price * 12} per user`
            : "Billed monthly, cancel anytime"}
      </p>
    </>
  );
}

export default function Pricing() {
  const [billing, setBilling] = useState("monthly");

  return (
    <section id="pricing" className="section">
      <div className="container">
        <p className="eyebrow eyebrow--dark">Pricing</p>
        <h2 className="section__title">Start free. Upgrade when your team grows.</h2>

        <div className="billing" role="group" aria-label="Billing period">
          {["monthly", "yearly"].map((b) => (
            <button
              key={b}
              type="button"
              className={`billing__option${billing === b ? " is-active" : ""}`}
              aria-pressed={billing === b}
              onClick={() => setBilling(b)}
            >
              {b === "monthly" ? "Monthly" : "Yearly"}
              {b === "yearly" && <span className="billing__save">Save {YEARLY_DISCOUNT * 100}%</span>}
            </button>
          ))}
        </div>

        <div className="plans">
          {PLANS.map((plan) => {
            const contact = isContactSales(plan);
            const ctaClass = `btn btn--lg plan__cta ${plan.highlighted ? "btn--primary" : "btn--dark-outline"}`;
            return (
              <article key={plan.id} className={`plan${plan.highlighted ? " plan--highlighted" : ""}`}>
                {plan.highlighted && <span className="plan__badge">Most popular</span>}
                <h3 className="plan__name">{plan.name}</h3>
                <p className="plan__tagline">{plan.tagline}</p>
                <PlanPrice plan={plan} billing={billing} />
                {contact ? (
                  <a className={ctaClass} href={plan.contactUrl}>
                    {plan.cta}
                  </a>
                ) : (
                  <Link
                    className={ctaClass}
                    to={plan.priceMonthly ? `/signup?plan=${plan.id}&interval=${billing}` : "/signup"}
                  >
                    {plan.cta}
                  </Link>
                )}
                {plan.includes && (
                  <p className="plan__includes">Everything in {getPlan(plan.includes).name}, plus:</p>
                )}
                <ul className="plan__features">
                  {plan.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
