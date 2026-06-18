const DEFAULT_THRESHOLDS = {
  windowMs: 3000,
  idleMs: 60000,
  angryKeyRate: 10,
  angryMousePixelsPerSecond: 700,
  angryClickRate: 6,
  angryScrollRate: 14,
  angrySustainMs: 5000,
  angryRecoveryMs: 10000,
};

class ActivityClassifier {
  constructor(thresholds = {}) {
    this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
    this.samples = [];
    this.intenseSince = null;
    this.calmSince = null;
    this.isAngry = false;
    this.isSleeping = false;
    this.lastInputAt = 0;
  }

  recordInput(input, now = Date.now()) {
    this.lastInputAt = now;
    this.isSleeping = false;

    if (input.type === "move") {
      this.samples.push({ type: "move", distance: Math.max(0, input.distance || 0), at: now });
    } else if (input.type === "key" || input.type === "click" || input.type === "scroll") {
      this.samples.push({ type: input.type, at: now });
    }

    this.prune(now);
  }

  evaluate(now = Date.now(), idleMs = 0) {
    this.prune(now);

    if (idleMs >= this.thresholds.idleMs) {
      this.isSleeping = true;
      this.isAngry = false;
      this.intenseSince = null;
      this.calmSince = null;
      return "sleepy";
    }

    if (this.isSleeping) {
      return "sleepy";
    }

    const intense = this.isIntense(now);

    if (intense) {
      this.calmSince = null;
      this.intenseSince = this.intenseSince || now;
      if (now - this.intenseSince >= this.thresholds.angrySustainMs) {
        this.isAngry = true;
      }
    } else {
      this.intenseSince = null;
      if (this.isAngry) {
        this.calmSince = this.calmSince || now;
        if (now - this.calmSince >= this.thresholds.angryRecoveryMs) {
          this.isAngry = false;
          this.calmSince = null;
        }
      }
    }

    return this.isAngry ? "angry" : "happy";
  }

  isIntense(now = Date.now()) {
    this.prune(now);

    if (this.samples.length === 0) {
      return false;
    }

    const elapsedMs = now - this.samples[0].at;
    if (elapsedMs < 500) {
      return false;
    }

    const seconds = elapsedMs / 1000;
    const totals = this.samples.reduce(
      (acc, sample) => {
        if (sample.type === "move") {
          acc.moveDistance += sample.distance || 0;
        } else {
          acc[sample.type] += 1;
        }
        return acc;
      },
      { key: 0, click: 0, scroll: 0, moveDistance: 0 },
    );

    return (
      totals.key / seconds >= this.thresholds.angryKeyRate ||
      totals.moveDistance / seconds >= this.thresholds.angryMousePixelsPerSecond ||
      totals.click / seconds >= this.thresholds.angryClickRate ||
      totals.scroll / seconds >= this.thresholds.angryScrollRate
    );
  }

  prune(now) {
    const cutoff = now - this.thresholds.windowMs;
    this.samples = this.samples.filter((sample) => sample.at >= cutoff);
  }

  windowCoverageMs(now) {
    if (!this.samples.length) {
      return 0;
    }
    return now - this.samples[0].at;
  }
}

module.exports = { ActivityClassifier, DEFAULT_THRESHOLDS };
