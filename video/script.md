# Tandem demo video: narration

One section per scene. `python video/tts.py` turns each into voice/<n>.mp3; the recorder times each scene to its clip.
Every sentence describes what is on screen at that moment.

## 1 · intro
Tandem is a lending market split across two chains. The collateral sits on Base, the loan is paid on Unichain, and one Reactive contract on Lasna liquidates across both. Median time from price crash to seized collateral: three point nine seconds.

## 2 · loop
Every loop on the landing page is drawn from the contracts. In a liquidation, the price update lands on Base, Reactive finds the unhealthy loan, the debt closes on Unichain first, and only then is the collateral seized on Base.

## 3 · borrow
I connect a test wallet and open the sixty-second demo: lock zero point zero five test WETH on Base, borrow ninety dollars on Unichain. The live loop draws each hop as its transaction lands.

## 4 · console
Back on the console, the new loan is already listed with its health and the price that would liquidate it. Everything here is read live from the three chains.

## 5 · crash
Now I set ETH just below this loan's liquidation price. The stopwatch starts when the price lands on Base. No bot, no keeper. Liquidated, on both chains.

## 6 · risk
Price and risk lets anyone drag the price and see which loans would fall, and what a crash would do to the pool.

## 7 · receipt
Every recorded run has a public receipt, with each transaction on all three chains timed and linked to its explorer. Fifteen runs, median three point nine seconds.

## 8 · keeper
The speed lab puts that next to a keeper bot. Set how often the bot checks and how slowly it relays, and see how much of the safety margin it uses up.

## 9 · safety
Every threat on the landing page points to the test that covers it: forty-two contract tests, fourteen browser failure tests, and a worst case of fifty open loans that still fits in one reactive transaction.

## 10 · outro
Watch it live without a wallet, or connect one and crash the price yourself.
