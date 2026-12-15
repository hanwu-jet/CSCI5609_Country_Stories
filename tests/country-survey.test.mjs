import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { render } from 'svelte/server';
import { compile } from 'svelte/compiler';
import { factors, matchCountries } from '../src/lib/journey/countrySurvey.ts';
import { createGestureInput, HOLD_MS } from '../src/lib/journey/gestureInput.ts';
import { startHandCamera } from '../src/lib/journey/handCamera.ts';

function hand(y, thumb = false) {
	const points = Array.from({ length: 21 }, () => ({ x: 0.5, y }));
	points[4].y = y - 0.2;
	for (const i of [8, 12, 16, 20]) points[i].y = thumb ? y + 0.05 : y - 0.1;
	return points;
}

test('an open palm sets a baseline before raising and lowering the score', () => {
	const { read } = createGestureInput();
	assert.equal(read(undefined, 0).kind, 'no-hand');
	assert.equal(read(hand(0.6), 100).step, 0);
	assert.equal(read(hand(0.4), 350).step, 1);
	assert.equal(read(hand(0.4), 380).step, 0, 'dampen frame jitter');
	assert.equal(read(hand(0.9), 640).step, -1);
	read(undefined, 900);
	assert.equal(read(hand(0.1), 950).step, 0, 'a new hand position must not change the score');
});

test('a continuous thumbs-up saves one answer and requires release, even after a missed frame', () => {
	const { read } = createGestureInput();
	const thumb = hand(0.5, true);
	assert.equal(HOLD_MS, 800);
	assert.deepEqual(read(thumb, 20), { kind: 'hold', progress: 0 });
	assert.equal(read(thumb, 420).progress, 0.5);
	assert.equal(read(thumb, 819).kind, 'hold');
	assert.equal(read(thumb, 820).kind, 'save');
	assert.equal(read(thumb, 1940).kind, 'release');
	read(undefined, 1950);
	assert.equal(read(thumb, 3200).kind, 'release');
	assert.equal(read(hand(0.7), 3300).step, 0);
	assert.equal(read(thumb, 3400).kind, 'hold');
	assert.equal(read(thumb, 4200).kind, 'save');
});

test('an interrupted hold and a manual save both prevent accidental confirmation', () => {
	const { read, saved } = createGestureInput();
	const thumb = hand(0.5, true);
	read(thumb, 30);
	read(undefined, 450);
	assert.equal(read(thumb, 910).progress, 0);
	read(hand(0.4), 1030);
	assert.equal(read(thumb, 1800).progress, 0);
	saved();
	assert.equal(read(thumb, 2900).kind, 'release');
});

test('late camera permission after exit stops the stream without showing video or starting tracking', async t => {
	const pending = Promise.withResolvers();
	const old = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
	let requests = 0, stops = 0, callbacks = 0;
	Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
		getUserMedia(options) {
			requests++;
			assert.deepEqual(options, { video: { facingMode: 'user' }, audio: false });
			return pending.promise;
		}
	}});
	t.after(() => {
		if (old) Object.defineProperty(navigator, 'mediaDevices', old);
		else delete navigator.mediaDevices;
	});
	const callback = () => { callbacks++; };
	const close = startHandCamera({ preview: callback, onHand: callback, onError: callback });
	assert.equal(requests, 1);
	close();
	pending.resolve({ getTracks: () => [{ stop: () => { stops++; } }] });
	await setImmediate();
	assert.equal(stops, 1);
	assert.equal(callbacks, 0);
});

test('permission denial offers the manual fallback without rendering a preview', async t => {
	const old = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
	Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {
		getUserMedia: async () => { throw new DOMException('denied', 'NotAllowedError'); }
	}});
	t.after(() => {
		if (old) Object.defineProperty(navigator, 'mediaDevices', old);
		else delete navigator.mediaDevices;
	});
	const messages = [];
	startHandCamera({ preview: () => messages.push('preview'), onHand: () => {}, onError: msg => messages.push(msg) });
	await setImmediate();
	assert.equal(messages.length, 1);
	assert.match(messages[0], /blocked.*slider/);
});

const source = path => readFile(new URL(path, import.meta.url), 'utf8');
const jsUrl = code => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
async function component(name, imports = {}) {
	const code = compile(await source('../src/lib/journey/' + name + '.svelte'), {
		filename: name + '.svelte', generate: 'server'
	}).js.code;
	const aliases = { 'svelte/internal/server': import.meta.resolve('svelte/internal/server'), ...imports };
	return jsUrl(Object.entries(aliases).reduce((src, [specifier, url]) =>
		src.replaceAll("'" + specifier + "'", JSON.stringify(url)).replaceAll('"' + specifier + '"', JSON.stringify(url)), code));
}
const surveyData = import.meta.resolve('../src/lib/journey/countrySurvey.ts');
const gestureInput = import.meta.resolve('../src/lib/journey/gestureInput.ts');
const glyphUrl = await component('SurveyGlyph', { './countrySurvey': surveyData });
const { default: Glyph } = await import(glyphUrl);

test('the first survey view explains both gestures and offers opt-in before any video element', async () => {
	const module = await component('CountrySurvey', {
		svelte: import.meta.resolve('svelte'),
		'./SurveyGlyph.svelte': glyphUrl,
		'./GestureHint.svelte': await component('GestureHint', { './gestureInput': gestureInput }),
		'./gestureInput': gestureInput,
		'./countrySurvey': surveyData,
		'./handCamera': import.meta.resolve('../src/lib/journey/handCamera.ts')
	});
	const html = render((await import(module)).default, { props: { open: true } }).body;
	assert.match(html, /Raise an open hand/);
	assert.match(html, /thumbs-up for 0.8 seconds/);
	assert.match(html, /Start camera/);
	assert.match(html, /Use slider instead/);
	assert.doesNotMatch(html, /<video/);
});

test('the glyph adds a point per confirmed score and closes only after all five, including zero', () => {
	const scores = [0, 10, 7, 5, 2];
	for (let count = 0; count <= factors.length; count++) {
		const html = render(Glyph, { props: { scores: scores.slice(0, count) } }).body;
		const answered = [...html.matchAll(/data-factor="([^"]+)"/g)].map(m => m[1]);
		assert.deepEqual(answered, factors.slice(0, count).map(f => f.key));
		assert.equal((html.match(/unanswered/g) ?? []).length, factors.length - count);
		assert.equal((html.match(/class="edge/g) ?? []).length, count === 5 ? 5 : Math.max(0, count - 1));
		assert.equal(html.includes('class="shape'), count === 5);
		assert.equal(html.includes('Social support 0 out of 10'), count > 0);
		assert.doesNotMatch(html, /NaN|undefined/);
	}
});

test('recommendations keep the original five-factor order and similarity ranking', async () => {
	const { countries } = JSON.parse(await source('../static/data/explorer.json'));
	assert.deepEqual(matchCountries(countries, [8, 6, 4, 7]), []);
	const matches = matchCountries(countries, [8, 6, 4, 7, 9]);
	assert.deepEqual(matches.map(m => m.country.name), ['Germany', 'Ireland', 'Hong Kong SAR']);
	assert.equal(Math.round((1 - matches[0].distance) * 100), 94);
	assert.equal(matches.every(m => m.scores.length === 5 && m.scores.every(s => s >= 0 && s <= 10)), true);
});
