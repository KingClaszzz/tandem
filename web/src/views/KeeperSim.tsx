import { useState } from "react";
import { LIQ_THRESHOLD, PENALTY } from "../chain";
import { bench, measured, sec } from "../bench";

const INCLUDE_S = 2; // a bot's own liquidation transaction landing on the debt chain
// The collateral only covers the debt plus the penalty up to this loan-to-value. Past it, the pool takes a loss.
const BAD_LTV = 1 / (1 + PENALTY);
// How far the price can fall from the liquidation trigger before the loan is under water.
const MARGIN = 1 - LIQ_THRESHOLD / BAD_LTV;

type Slider = { label: string; value: number; set: (n: number) => void; min: number; max: number; step: number; unit: string; hint: string };

function Range({ s }: { s: Slider }) {
  return (
    <label className="ks-field">
      <span className="ks-l">{s.label}<b className="num">{s.value}{s.unit}</b></span>
      <input type="range" min={s.min} max={s.max} step={s.step} value={s.value} onChange={(e) => s.set(Number(e.target.value))} aria-label={s.label} />
      <span className="small muted">{s.hint}</span>
    </label>
  );
}

/** A model, not a test. The Tandem number is measured. The keeper numbers come from the assumptions on the sliders. */
export default function KeeperSim() {
  const [poll, setPoll] = useState(15);
  const [relay, setRelay] = useState(20);
  const [fall, setFall] = useState(3);

  const tandem = (measured ? bench.total!.p50 : 4000) / 1000;
  const keeperAvg = poll / 2 + INCLUDE_S + relay;
  const keeperWorst = poll + INCLUDE_S + relay;
  const drift = (t: number) => (fall / 100) * (t / 60); // share of the price lost while waiting, at a steady fall
  const used = (t: number) => Math.min(1, drift(t) / MARGIN);
  const max = Math.max(keeperWorst, tandem);

  const rows = [
    { name: "Tandem", note: "measured, median", t: tandem, tone: "tandem" },
    { name: "Keeper bot, average", note: "your assumptions", t: keeperAvg, tone: "keeper" },
    { name: "Keeper bot, worst case", note: "your assumptions", t: keeperWorst, tone: "keeper" },
  ];

  return (
    <section className="panel spot keepersim">
      <div className="panel-top"><h2>Tandem against a keeper bot</h2><span className="tag">a model, you set the assumptions</span></div>
      <p className="muted pad-b">
        Without Reactive, a liquidation needs a bot that polls the price, then sends the transactions, and a way to move the result between chains.
        Set how slow that bot is and how fast the market falls. The Tandem time is the measured median. Everything else is arithmetic on your numbers.
      </p>
      <div className="ks-grid">
        <Range s={{ label: "Bot checks the price every", value: poll, set: setPoll, min: 1, max: 60, step: 1, unit: " s", hint: "On average the bot waits half of this before it notices." }} />
        <Range s={{ label: "Cross-chain step takes", value: relay, set: setRelay, min: 0, max: 120, step: 5, unit: " s", hint: "Relaying the result to the other chain. Set 0 to give the bot an instant relay." }} />
        <Range s={{ label: "ETH is falling by", value: fall, set: setFall, min: 0.5, max: 10, step: 0.5, unit: " % a minute", hint: "A steady fall. Real crashes are uneven and can be much faster." }} />
      </div>

      <div className="ks-rows" role="table" aria-label="Time until the collateral is seized">
        {rows.map((r) => (
          <div key={r.name} className={`ks-row ${r.tone}`} role="row">
            <span className="ks-name" role="cell">{r.name}<small className="muted">{r.note}</small></span>
            <span className="ks-track" role="cell" aria-hidden="true"><i style={{ width: `${Math.max(2, (r.t / max) * 100)}%` }} /></span>
            <span className="ks-time num" role="cell">{r.t < 10 ? sec(r.t * 1000, 1) : Math.round(r.t)} s</span>
            <span className="ks-drift num" role="cell" title="Share of the loan's safety margin used up while it waits">{(used(r.t) * 100).toFixed(0)}% of margin</span>
          </div>
        ))}
      </div>
      <p className="small muted">
        Margin: a loan is liquidated at {Math.round(LIQ_THRESHOLD * 100)}% loan-to-value. After a further {(MARGIN * 100).toFixed(0)}% fall the collateral no longer covers the debt plus the {PENALTY * 100}% penalty, and after 20% it no longer covers the debt itself.
        The "of margin" figure is how much of that {(MARGIN * 100).toFixed(0)}% is gone by the time the collateral is seized. A bot that is a few seconds slower is normally fine. The point is that it stays fine only while markets move slowly, and Tandem does not depend on that.
        The bot's own transaction is counted as {INCLUDE_S} s.
      </p>
    </section>
  );
}
