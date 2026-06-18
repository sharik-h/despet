const assert = require("node:assert/strict");
const test = require("node:test");
const { ActivityClassifier } = require("../src/activityClassifier");

function addKeys(classifier, start, count, intervalMs) {
  for (let index = 0; index < count; index += 1) {
    classifier.recordInput({ type: "key" }, start + index * intervalMs);
  }
}

function addKeysUntil(classifier, from, to, intervalMs) {
  for (let at = from; at <= to; at += intervalMs) {
    classifier.recordInput({ type: "key" }, at);
  }
}

test("stays happy for short keyboard bursts", () => {
  const classifier = new ActivityClassifier();

  addKeys(classifier, 0, 12, 50);

  assert.equal(classifier.evaluate(1000, 0), "happy");
});

test("becomes angry after sustained fast keyboard use", () => {
  const classifier = new ActivityClassifier();

  addKeysUntil(classifier, 0, 3000, 100);
  assert.equal(classifier.evaluate(3000, 0), "happy");
  addKeysUntil(classifier, 3100, 4000, 100);
  assert.equal(classifier.evaluate(4000, 0), "happy");
  addKeysUntil(classifier, 4100, 5000, 100);
  assert.equal(classifier.evaluate(5000, 0), "happy");
  addKeysUntil(classifier, 5100, 6000, 100);
  assert.equal(classifier.evaluate(6000, 0), "happy");
  addKeysUntil(classifier, 6100, 7000, 100);
  assert.equal(classifier.evaluate(7000, 0), "happy");
  addKeysUntil(classifier, 7100, 8000, 100);
  assert.equal(classifier.evaluate(8000, 0), "angry");
});

test("recovers to happy after ten calm seconds", () => {
  const classifier = new ActivityClassifier();

  addKeysUntil(classifier, 0, 3000, 100);
  classifier.evaluate(3000, 0);
  addKeysUntil(classifier, 3100, 4000, 100);
  classifier.evaluate(4000, 0);
  addKeysUntil(classifier, 4100, 5000, 100);
  classifier.evaluate(5000, 0);
  addKeysUntil(classifier, 5100, 6000, 100);
  classifier.evaluate(6000, 0);
  addKeysUntil(classifier, 6100, 7000, 100);
  classifier.evaluate(7000, 0);
  addKeysUntil(classifier, 7100, 8000, 100);
  classifier.evaluate(8000, 0);

  assert.equal(classifier.evaluate(11001, 0), "angry");
  assert.equal(classifier.evaluate(21001, 0), "happy");
});

test("classifies sustained mouse movement as angry", () => {
  const classifier = new ActivityClassifier();

  for (let at = 0; at <= 3000; at += 250) classifier.recordInput({ type: "move", distance: 400 }, at);
  classifier.evaluate(3000, 0);
  for (let at = 3250; at <= 4000; at += 250) classifier.recordInput({ type: "move", distance: 400 }, at);
  classifier.evaluate(4000, 0);
  for (let at = 4250; at <= 5000; at += 250) classifier.recordInput({ type: "move", distance: 400 }, at);
  classifier.evaluate(5000, 0);
  for (let at = 5250; at <= 6000; at += 250) classifier.recordInput({ type: "move", distance: 400 }, at);
  classifier.evaluate(6000, 0);
  for (let at = 6250; at <= 7000; at += 250) classifier.recordInput({ type: "move", distance: 400 }, at);
  classifier.evaluate(7000, 0);
  for (let at = 7250; at <= 8000; at += 250) classifier.recordInput({ type: "move", distance: 400 }, at);
  assert.equal(classifier.evaluate(8000, 0), "angry");
});

test("classifies rapid clicks and scrolls as intense activity", () => {
  const clicks = new ActivityClassifier();
  const scrolls = new ActivityClassifier();

  for (let at = 0; at <= 3000; at += 100) clicks.recordInput({ type: "click" }, at);
  for (let at = 0; at <= 3000; at += 50) scrolls.recordInput({ type: "scroll" }, at);
  clicks.evaluate(3000, 0);
  scrolls.evaluate(3000, 0);
  for (let at = 3100; at <= 4000; at += 100) clicks.recordInput({ type: "click" }, at);
  for (let at = 3050; at <= 4000; at += 50) scrolls.recordInput({ type: "scroll" }, at);
  clicks.evaluate(4000, 0);
  scrolls.evaluate(4000, 0);
  for (let at = 4100; at <= 5000; at += 100) clicks.recordInput({ type: "click" }, at);
  for (let at = 4050; at <= 5000; at += 50) scrolls.recordInput({ type: "scroll" }, at);
  clicks.evaluate(5000, 0);
  scrolls.evaluate(5000, 0);
  for (let at = 5100; at <= 6000; at += 100) clicks.recordInput({ type: "click" }, at);
  for (let at = 5050; at <= 6000; at += 50) scrolls.recordInput({ type: "scroll" }, at);
  clicks.evaluate(6000, 0);
  scrolls.evaluate(6000, 0);
  for (let at = 6100; at <= 7000; at += 100) clicks.recordInput({ type: "click" }, at);
  for (let at = 6050; at <= 7000; at += 50) scrolls.recordInput({ type: "scroll" }, at);
  clicks.evaluate(7000, 0);
  scrolls.evaluate(7000, 0);
  for (let at = 7100; at <= 8000; at += 100) clicks.recordInput({ type: "click" }, at);
  for (let at = 7050; at <= 8000; at += 50) scrolls.recordInput({ type: "scroll" }, at);
  assert.equal(clicks.evaluate(8000, 0), "angry");
  assert.equal(scrolls.evaluate(8000, 0), "angry");
});

test("sleep takes priority over angry activity", () => {
  const classifier = new ActivityClassifier();

  addKeysUntil(classifier, 0, 3000, 100);
  classifier.evaluate(3000, 0);
  addKeysUntil(classifier, 3100, 4000, 100);
  classifier.evaluate(4000, 0);
  addKeysUntil(classifier, 4100, 5000, 100);
  classifier.evaluate(5000, 0);
  addKeysUntil(classifier, 5100, 6000, 100);
  classifier.evaluate(6000, 0);
  addKeysUntil(classifier, 6100, 7000, 100);
  classifier.evaluate(7000, 0);
  addKeysUntil(classifier, 7100, 8000, 100);
  classifier.evaluate(8000, 0);

  assert.equal(classifier.evaluate(61000, 60000), "sleepy");
});
