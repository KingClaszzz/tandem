import { useEffect, useState } from "react";
import { PRICE_MIN, START_PRICE, MAX_MOVE } from "../chain";
import { bench, measured, sec } from "../bench";
import { liqPrice, stageOf } from "../market";
import { usd } from "../format";
import { Arrow } from "../ui";
import LiveLoop from "./LiveLoop";
import type { Ctx } from "./ctx";

const COLLATERAL = "0.05";
const DEBT = 90;

/** A guided run of the whole story with a stopwatch: borrow, crash the price, time the liquidation.
 *  It adds no state of its own. What to do next comes from the chain and from the loop tracker. */
export default function Demo({ c }: { c: Ctx }) {
  const { m, loop, act, busy, mine, halted } = c;
  const run = loop.run;
  const myActive = mine.filter((l) => stageOf(l) === "active").sort((a, b) => Number(b.id - a.id))[0];
  const weth = m.me.weth ?? 0;
  const price = m.price ?? START_PRICE;

  // What the next price has to be to push the loan over 80%, and still be a move the feed accepts.
  const target = myActive ? Math.max(Math.ceil(price * (1 - MAX_MOVE)) + 1, PRICE_MIN, Math.floor(liqPrice(myActive) * 0.97)) : undefined;
  const reachable = target !== undefined && target < liqPrice(myActive!);

  const liquidating = run?.kind === "liquidation";
  const borrowing = run?.kind === "borrow" && !run.done;
  const finished = liquidating && run!.done;

  const [now, setNow] = useState(Date.now());
  // The feed takes one update per 30 s, from anyone. The chain says when the next one is allowed.
  const wait = Math.max(0, Math.ceil((c.fuel.feedNextAt ?? 0) - now / 1000));
  const ticking = (liquidating && !run!.done) || wait > 0;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [ticking]);
  const elapsed = liquidating ? (run!.done ? (run!.steps[run!.steps.length - 1].ms ?? 0) : Math.max(0, performance.now() - run!.startedAt)) : undefined; // startedAt is a performance.now() time

  const stage = finished ? 4 : liquidating ? 3 : myActive ? 2 : weth >= Number(COLLATERAL) || borrowing ? 1 : 0;
  const steps = ["Get test WETH", "Borrow", "Crash the price", "Watch it settle"];

  let body: React.ReactNode;
  if (m.me.weth === undefined && !run) {
    body = <p className="muted">Reading your balances and loans from the chains…</p>;
  } else if (halted) {
    body = <p className="muted">Reactive is low on fuel, so new loans are paused. Check the Health page.</p>;
  } else if (stage === 0) {
    body = (
      <>
        <h2>Step 1. Get some test collateral</h2>
        <p className="muted">One click mints 2 test WETH on Base. It has no value.</p>
        <button className="btn btn-primary btn-lg" disabled={!!busy} onClick={act.faucet}>{busy === "faucet" ? "Minting…" : "Mint 2 test WETH"} <Arrow /></button>
      </>
    );
  } else if (stage === 1) {
    body = (
      <>
        <h2>Step 2. Borrow {usd(DEBT)} against {COLLATERAL} tWETH</h2>
        <p className="muted">
          You lock the collateral on Base and receive test USD on Unichain. Reactive connects the two. That is {Math.round((DEBT / (Number(COLLATERAL) * price)) * 100)}% of the collateral's value, below the 70% limit, so the loan starts safe. You will sign two transactions: approve, then lock.
        </p>
        <button className="btn btn-primary btn-lg" disabled={!!busy || borrowing} onClick={() => act.borrow(COLLATERAL, DEBT)}>
          {busy === "approve" ? "Approving…" : busy === "lock" || borrowing ? "Waiting for the loop…" : `Borrow ${usd(DEBT)}`} <Arrow />
        </button>
        {borrowing && <p className="small muted">The loan is being opened across the chains. This takes a few seconds.</p>}
      </>
    );
  } else if (stage === 2) {
    body = (
      <>
        <h2>Step 3. Crash the price</h2>
        <p className="muted">
          Your loan is liquidated if ETH falls below <b className="num">{usd(liqPrice(myActive!), 0)}</b>. It is {usd(price, 0)} now.
          Press the button and the stopwatch starts the moment the new price lands on Base.
        </p>
        <button className="btn btn-primary btn-lg" disabled={!!busy || !reachable || wait > 0} onClick={() => act.post(target!)}>
          {busy === "post" ? "Posting…" : wait > 0 ? `The feed is cooling down, ${wait}s` : `Set ETH to ${usd(target ?? 0, 0)}`} {wait === 0 && <Arrow />}
        </button>
        {!reachable && <p className="small warn">The feed limits a single move to 50%, so this loan cannot be reached in one step. Try a smaller loan from the Borrow page.</p>}
        <p className="small muted">The price feed is a demo feed. This also affects other people's loans on it, and it allows one update every 30 seconds.</p>
      </>
    );
  } else {
    body = (
      <>
        <h2>{finished ? "Liquidated" : "Step 4. Watching the three chains"}</h2>
        <div className="stopwatch num" aria-live="off">{sec(elapsed ?? 0, 1)}<small>s</small></div>
        {finished ? (
          <p className="muted">
            From the price transaction to your collateral seized.{measured ? ` The recorded median is ${sec(bench.total!.p50, 1)} s over ${bench.runs!.length} runs.` : ""}{" "}
            No bot, no keeper, no bridge: one reactive contract watched the price and ran the whole thing.
          </p>
        ) : (
          <p className="muted">Reactive saw the price, closes the debt on Unichain, then seizes the collateral on Base.</p>
        )}
        {finished && (
          <div className="demo-actions">
            <button className="btn btn-primary" disabled={!!busy || wait > 0} onClick={() => act.post(START_PRICE)}>
              {wait > 0 ? `Set the price back in ${wait}s` : `Set the price back to ${usd(START_PRICE, 0)}`}
            </button>
            <a className="btn" href="#/app/latency">See how it compares <Arrow /></a>
            <button className="btn" onClick={loop.clear}>Run it again</button>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="view">
      <section className="panel spot demo">
        <ol className="ns-steps" aria-label="Demo progress">
          {steps.map((st, i) => <li key={st} className={i < stage ? "done" : i === stage ? "current" : ""}><i>{i < stage ? "✓" : i + 1}</i><span>{st}</span></li>)}
        </ol>
        <div className="demo-body">{body}</div>
      </section>
      {run && <LiveLoop c={c} />}
    </div>
  );
}
