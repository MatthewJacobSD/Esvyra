import { useState } from "react";
import AppShell from "../../components/app/AppShell.jsx";
import { AreaChart, BarList } from "../../components/app/charts.jsx";
import { toast } from "../../components/feedback/toast.js";
import { CLIENTS, INVOICES, INVOICE_STATUS, REVENUE_MONTHS, euro } from "../../data/demo.js";

const RANGES = { "3M": 3, "6M": 6, "12M": 12 };

export default function Revenue() {
  const [range, setRange] = useState("12M");
  const [invoices, setInvoices] = useState(INVOICES);
  const data = REVENUE_MONTHS.slice(-RANGES[range]);
  const total = data.reduce((s, d) => s + d.v, 0);
  const growth = ((data.at(-1).v - data[0].v) / data[0].v) * 100;
  const outstanding = invoices.filter((i) => i.status !== "paid" && i.status !== "draft").reduce((s, i) => s + i.amount, 0);

  function remind(inv) {
    toast.success(`Reminder sent to ${inv.client}`, { body: `${inv.id} · ${euro(inv.amount)}` });
    setInvoices((xs) => xs.map((x) => (x.id === inv.id && x.status === "draft" ? { ...x, status: "sent" } : x)));
  }

  return (
    <AppShell sample
      eyebrow="Revenue"
      title="Money in, clearly."
      actions={<div className="seg" role="group" aria-label="Time range">{Object.keys(RANGES).map((r) => <button key={r} type="button" className={range === r ? "is-active" : ""} aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>)}</div>}
    >
      <div className="grid-4">
        {[
          ["Current MRR", euro(data.at(-1).v)],
          [`Billed in ${range}`, euro(total)],
          [`Growth over ${range}`, `${growth.toFixed(1)}%`],
          ["Outstanding", euro(outstanding)],
        ].map(([l, v], i) => (
          <section key={l} className="box kpi rise" style={{ "--i": i }}>
            <p className="kpi__label">{l}</p>
            <p className="kpi__value">{v}</p>
          </section>
        ))}
      </div>
      <div className="grid-2">
        <section className="box rise" style={{ "--i": 4 }}>
          <div className="box__head"><h2 className="box__title">Monthly recurring revenue</h2></div>
          <AreaChart key={range} data={data} />
        </section>
        <section className="box rise" style={{ "--i": 5 }}>
          <div className="box__head"><h2 className="box__title">Revenue by client</h2><span className="box__sub">per month</span></div>
          <BarList items={[...CLIENTS].sort((a, b) => b.mrr - a.mrr).map((c) => ({ label: c.name, v: c.mrr }))} />
        </section>
      </div>
      <section className="box rise" style={{ "--i": 6 }}>
        <div className="box__head"><h2 className="box__title">Invoices</h2></div>
        {invoices.length === 0 ? (
          <p className="empty">No invoices yet.</p>
        ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Invoice</th><th>Client</th><th>Due</th><th>Status</th><th className="num">Amount</th><th /></tr></thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id}>
                  <td className="mono-id">{inv.id}</td>
                  <td>{inv.client}</td>
                  <td>{inv.due}</td>
                  <td><span className={`tone tone--${INVOICE_STATUS[inv.status].tone}`}>{INVOICE_STATUS[inv.status].label}</span></td>
                  <td className="num">{euro(inv.amount)}</td>
                  <td className="num">
                    {inv.status !== "paid" && (
                      <button type="button" className="btn-g btn-sm" onClick={() => remind(inv)}>{inv.status === "draft" ? "Send" : "Remind"}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </AppShell>
  );
}
