import { useState } from "react";
import { PLANS, YEARLY_DISCOUNT, priceFor } from "@esvyra/shared/plans";
import { Link } from "../lib/router.jsx";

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
              {b === "yearly" && (
                <span className="billing__save">Save {YEARLY_DISCOUNT * 100}%</span>
              )}
            </button>
          ))}
        </div>

        <div className="plans">
          {PLANS.map((plan) => {
            const price = priceFor(plan, billing);
            return (
              <article
                key={plan.id}
                className={`plan${plan.highlighted ? " plan--highlighted" : ""}`}
              >
                {plan.highlighted && <span className="plan__badge">Most popular</span>}
                <h3 className="plan__name">{plan.name}</h3>
                <p className="plan__tagline">{plan.tagline}</p>
                <p className="plan__price">
                  <span className="plan__amount">€{price}</span>
                  <span className="plan__unit">
                    {plan.priceMonthly === 0 ? "forever" : "per user / month"}
                  </span>
                </p>
                <p className="plan__billed">
                  {plan.priceMonthly === 0
                    ? "No credit card needed"
                    : billing === "yearly"
                      ? `Billed yearly at €${price * 12} per user`
                      : "Billed monthly, cancel anytime"}
                </p>
                <Link
                  to={plan.priceMonthly ? `/signup?plan=${plan.id}&interval=${billing}` : "/signup"}
                  className={`btn btn--lg plan__cta ${plan.highlighted ? "btn--primary" : "btn--dark-outline"}`}
                >
                  {plan.cta}
                </Link>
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
