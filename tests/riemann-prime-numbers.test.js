const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'riemann-prime-numbers-v2.html'), 'utf8');

/** The page hands its heavy sums to a worker, whose code it keeps in one text. */
function workerFunctions() {
  const text = html.match(/const SRC = (`[\s\S]*?`);/);
  assert.ok(text, 'the page should keep the code of its worker in SRC');
  const source = new Function(`return ${text[1]}`)();
  let answer;
  const worker = new Function('postMessage', `let onmessage;${source};end = Date.now() + 30000;return { isP, fac, count, onmessage };`)((data) => { answer = data; });
  return { ...worker, ask: (data) => { worker.onmessage({ data }); return answer; } };
}

const { isP, fac, count, ask } = workerFunctions();

test('the prime test is not fooled by strong pseudoprimes', () => {
  // the smallest composites that pass for every prime base up to 37 and up to 41
  for (const n of [318665857834031151167461n, 3317044064679887385961981n]) {
    assert.equal(isP(n), false, `${n} is composite`);
    const factors = fac(n);
    assert.equal(factors.length, 2);
    assert.ok(factors.every((factor) => factor > 1n && isP(factor)));
    assert.equal(factors[0] * factors[1], n);
  }
});

test('the prime test agrees with trial division and with known primes', () => {
  for (let n = 0; n < 3000; n++) {
    let prime = n > 1;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
    assert.equal(isP(BigInt(n)), prime, String(n));
  }
  assert.equal(isP(2n ** 61n - 1n), true);
  assert.equal(isP(2n ** 67n - 1n), false);
});

test('the primes are counted exactly', () => {
  assert.deepEqual([1e3, 1e6, 1e9].map(count), [168, 78498, 50847534]);
});

test('the button for a product of twin primes offers one', () => {
  const [, value] = html.match(/\["A product of twin primes", "(\d+)"\]/);
  const [p, q] = fac(BigInt(value));
  assert.ok(isP(p) && isP(q));
  assert.equal(q - p, 2n);
  assert.equal(p * q, BigInt(value));
});

test('multiplying and factoring are timed for real', () => {
  for (const digits of [4, 4, 8]) {
    const { p, q, n, g, mul, ms } = ask({ k: 'rsa', d: digits });
    assert.equal(p * q, n);
    assert.ok(g === p || g === q);
    // a product that never changes is worked out once and for all by the compiler: the time was then almost nothing
    assert.ok(mul * 1e6 > 0.5, `one multiplication in ${mul * 1e6} ns`);
    assert.ok(ms > mul, `factoring took ${ms} ms`);
  }
});
