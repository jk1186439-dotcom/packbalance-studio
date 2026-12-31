# PackBalance

Multi-bag luggage weight balancer. Local-first, offline, zero-dependency PWA; data stays in your browser.

Live: https://jk1186439-dotcom.github.io/packbalance-studio/

- Checked / cabin / personal bags with custom limits and tare weight, live weight bars
- One-tap rebalance plan when a bag is overweight, respecting restricted-item rules
  (lithium batteries never checked; liquids >100ml and sharps never in cabin; valuables never checked)
- Reserve return-trip shopping headroom in checked bags
- 40 common-item reference weights, bulk paste import, packing checklist
- Copy/share checklist, CSV export, JSON backup/restore, print

Weights are estimates; always follow your airline and security rules. Run `node test.js` for tests. MIT license.
