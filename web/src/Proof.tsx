import { useEffect, useState } from "react";
import { ADDR, LANE_NAME, LANE_SHORT, addrUrl, txUrl, type Lane } from "./chain";
import { bench, runs, sec, type BenchRun } from "./bench";
import { CopyBtn, Nav, ThemeToggle, useTheme } from "./ui";

const idOf = () => /^#\/proof\/(\d+)/.exec(location.hash)?.[1];

type Row = { lane: Lane; label: string; what: string; hash: string; ms: number };

function borrowRows(r: BenchRun): Row[] {
  return [
    { lane: "base", label: "lock()", what: "Collateral locked in the vault, CollateralLocked emitted", hash: r.lock, ms: 0 },
    { lane: "lasna", label: "react()", what: "Reactive checks the size, the loan count and the 70% limit", hash: r.approved.hash, ms: r.approved.ms },
    { lane: "uni", label: "disburse()", what: "The pool pays the borrower in tUSD", hash: r.disbursed.hash, ms: r.disbursed.ms },
  ];
}
function liquidationRows(r: BenchRun): Row[] {
  return [
    { lane: "base", label: "post()", what: "ETH price falls to $2,200 on the feed", hash: r.price, ms: 0 },
    { lane: "lasna", label: "react()", what: `Loan #${r.loan} is over 80% LTV, liquidate requested`, hash: r.requested.hash, ms: r.requested.ms },
    { lane: "uni", label: "liquidate()", what: "Debt closed. repay() now reverts", hash: r.liquidated.hash, ms: r.liquidated.ms },
    { lane: "lasna", label: "react()", what: "Reactive saw Liquidated, seize requested", hash: r.seizeRequested.hash, ms: r.seizeRequested.ms },
    { lane: "base", label: "seize()", what: "Debt plus the 5% penalty to the treasury, the rest back to the borrower", hash: r.seized.hash, ms: r.seized.ms },
  ];
}

function Timeline({ rows, total }: { rows: Row[]; total: number }) {
  return (
    <ol className="rc-rows">
      {rows.map((s, i) => {
        const prev = i ? rows[i - 1].ms : 0;
        return (
          <li key={s.hash} className={`lane-${s.lane}`}>
            <span className="rc-t num">+{sec(s.ms, 2)}s</span>
            <span className="rc-main">
              <b><i className="dot" /> {LANE_SHORT[s.lane]} · <code>{s.label}</code></b>
              <span className="muted">{s.what}</span>
              <span className="rc-bar" aria-hidden="true"><i style={{ left: `${(prev / total) * 100}%`, width: `${Math.max(1.5, ((s.ms - prev) / total) * 100)}%` }} /></span>
            </span>
            <span className="rc-tx">
              <a className="ul mono" href={txUrl(s.lane, s.hash)} target="_blank" rel="noreferrer" title={s.hash}>{s.hash.slice(0, 10)}…{s.hash.slice(-6)}</a>
              <CopyBtn text={s.hash} label="copy" />
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Receipt({ r }: { r: BenchRun }) {
  const i = runs.findIndex((x) => x.loan === r.loan);
  const prev = runs[i - 1], next = runs[i + 1];
  const link = `${location.origin}${location.pathname}#/proof/${r.loan}`;
  const median = bench.total?.p50;
  return (
    <>
      <p className="kicker">// Receipt · loan #{r.loan}</p>
      <h1>Liquidated in {sec(r.seized.ms, 1)} seconds</h1>
      <p className="muted">
        A recorded run on the live testnets, {bench.measuredAt}. From the price transaction on Base to the collateral seized on Base, with the debt closed on Unichain in between.
        {median !== undefined && <> The median over {runs.length} runs is {sec(median, 1)} s.</>}
      </p>
      <div className="rc-actions">
        <CopyBtn text={link} label="copy link to this receipt" />
        {prev && <a className="btn btn-sm" href={`#/proof/${prev.loan}`}>← Loan #{prev.loan}</a>}
        {next && <a className="btn btn-sm" href={`#/proof/${next.loan}`}>Loan #{next.loan} →</a>}
        <a className="btn btn-sm" href="#/proof">All runs</a>
      </div>

      <section className="rc-sec">
        <h2>1. The liquidation <span className="tag">{sec(r.seized.ms, 2)} s</span></h2>
        <Timeline rows={liquidationRows(r)} total={r.seized.ms} />
      </section>
      <section className="rc-sec">
        <h2>2. How the loan was opened <span className="tag">{sec(r.disbursed.ms, 2)} s</span></h2>
        <Timeline rows={borrowRows(r)} total={r.disbursed.ms} />
      </section>

      <section className="rc-sec">
        <h2>Check it yourself</h2>
        <ol className="rc-verify">
          <li>Open any transaction above in its block explorer. Each one is a real testnet transaction, not a screenshot.</li>
          <li>Compare the block timestamps of <code>post()</code> and <code>seize()</code>. The gap is the loop's time, to the second.</li>
          <li>The times above are wall-clock readings from the first transaction's receipt, polled every 250 ms, so they can differ from block timestamps by a fraction of a second.</li>
          <li>Reactive Lasna's explorer shows the two <code>react()</code> executions, each triggered by an event on another chain.</li>
        </ol>
        <p className="small muted">Contracts: {(["base", "lasna", "uni"] as Lane[]).map((l) => {
          const a = l === "base" ? ADDR.vault : l === "lasna" ? ADDR.rc : ADDR.pool;
          const n = l === "base" ? "CollateralVault" : l === "lasna" ? "TandemReactive" : "LendingPool";
          return <span key={l}><a className="ul" href={addrUrl(l, a)} target="_blank" rel="noreferrer">{n}</a> on {LANE_NAME[l]}{l !== "uni" ? ", " : "."} </span>;
        })}</p>
      </section>
    </>
  );
}

function Index() {
  return (
    <>
      <p className="kicker">// Receipts</p>
      <h1>Every recorded liquidation, with its transactions</h1>
      <p className="muted">{runs.length} runs on the live testnets, {bench.measuredAt}. Open one for the full timeline and a link to each transaction.</p>
      <div className="table-scroll">
        <table className="tbl">
          <thead><tr><th>Loan</th><th>Price tx → debt closed</th><th>Price tx → collateral seized</th><th /></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.loan}>
                <td data-l="Loan">#{r.loan}</td>
                <td data-l="Debt closed" className="num">{sec(r.liquidated.ms, 2)} s</td>
                <td data-l="Seized" className="num">{sec(r.seized.ms, 2)} s</td>
                <td><a className="ul" href={`#/proof/${r.loan}`}>Open receipt</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Proof() {
  const theme = useTheme();
  const [id, setId] = useState(idOf);
  useEffect(() => {
    const on = () => { setId(idOf()); scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const r = id ? runs.find((x) => String(x.loan) === id) : undefined;
  return (
    <div className="app">
      <Nav>
        <ThemeToggle theme={theme.theme} onToggle={theme.toggle} />
        <a className="btn btn-sm" href="#/">Home</a>
        <a className="btn btn-sm btn-primary" href="#/live">Watch live</a>
      </Nav>
      <main className="wrap helpdoc proof">
        {runs.length === 0 ? <p className="muted">No recorded runs yet.</p>
          : id && !r ? (<><h1>No receipt for loan #{id}</h1><p className="muted">Only the recorded runs have receipts. <a className="ul" href="#/proof">See the list</a>.</p></>)
          : r ? <Receipt r={r} /> : <Index />}
      </main>
    </div>
  );
}
