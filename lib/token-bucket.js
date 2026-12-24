'use strict';

// The level is kept in thousandths of a token: with integer rates, costs
// and millisecond timestamps every step is exact, so nothing drifts.
const TOKEN_SCALE = 1000;

// A time further behind the latest one means that the clock was set back
const CLOCK_RESET_MS = 60000;

class TokenBucket {
  #rate;
  #capacity;
  #limit;
  #level;
  #time;

  constructor({ rate, capacity, now = Date.now() }) {
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new TypeError('TokenBucket rate must be a positive finite number');
    }
    // At least one token, or the default cost could never be taken
    const byRate = rate > 1 ? rate : 1;
    const size = capacity === undefined ? byRate : capacity;
    const limit = Number.isFinite(size) ? size * TOKEN_SCALE : 0;
    if (limit <= 0 || limit === Infinity) {
      throw new TypeError(
        'TokenBucket capacity must be a positive finite number',
      );
    }
    if (!Number.isFinite(now)) {
      throw new TypeError('TokenBucket now must be a finite number');
    }
    this.#rate = rate;
    this.#capacity = size;
    this.#limit = limit;
    this.#level = limit;
    this.#time = now;
  }

  get tokens() {
    return Math.min(this.#capacity, this.#level / TOKEN_SCALE);
  }

  take(cost = 1, now = Date.now()) {
    if (!Number.isFinite(cost) || cost < 0) {
      throw new TypeError(
        'TokenBucket cost must be a nonnegative finite number',
      );
    }
    if (!Number.isFinite(now)) {
      throw new TypeError('TokenBucket now must be a finite number');
    }
    // An earlier time adds nothing. It becomes the new reference only after
    // a clock reset, or the same interval would be refilled again
    const elapsed = now - this.#time;
    if (elapsed > 0 || elapsed < -CLOCK_RESET_MS) this.#time = now;
    const refilled = this.#level + Math.max(0, elapsed) * this.#rate;
    const level = Math.min(this.#limit, refilled);
    const need = cost * TOKEN_SCALE;
    if (need > level) {
      this.#level = level;
      return false;
    }
    this.#level = level - need;
    return true;
  }
}

module.exports = { TokenBucket };
