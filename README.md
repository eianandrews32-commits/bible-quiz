# Bible Quiz

A Christmas Bible quiz party for phones. One person hosts and gets a 6-number code,
everyone else joins with the code, and the whole party answers the same questions at
the same time. Faster right answers score more. After every question the game shows
the Bible verse the answer comes from.

## What's in it

- **250 questions** on the first Christmas and the life of Jesus: 90 easy, 90 normal, 70 hard
  (25 of the hard ones are typing questions).
- **Party play** with a join code. The leader picks the game mode, difficulty, number of
  questions (up to 30), seconds per question, whether the leader plays too, and can hand-pick
  the exact questions.
- **Five game modes**: Classic, Gift Grab, Road to Bethlehem, Last Light, and Shepherds vs Wise Men.
- **Solo play**: a classic run, an endless Last Light run, or untimed practice.
- **Player settings**: Bible translation, sound, snow, bigger text, calm mode, name and picture.

## How it works

The site is plain HTML, CSS and JavaScript with no build step and no server of its own.

| File | What it holds |
| --- | --- |
| `js/questions.js` | The question bank. Add questions here. |
| `js/verses.js` | King James text for every cited verse. Rebuild with `node tools/build-verses.mjs`. |
| `js/engine.js` | The rules: timer, scoring, game modes. Runs on the leader's device. |
| `js/net.js` | Party connection through public MQTT relays. |
| `js/extras.js` | Translation lookup, sound effects, snowfall. |
| `js/app.js` | Every screen. |

To try it on your own computer: `node tools/serve.js`, then open http://localhost:4173.

## Good to know

- The leader's device runs the game, so that screen needs to stay open until the match ends.
- Parties travel over free public message relays (broker.emqx.io and broker.hivemq.com).
  Only nicknames, pictures and answers are sent. They are meant for small friendly games.
- The King James Version is built in (public domain). Other translations are read live from
  the [bolls.life](https://bolls.life) Bible API. The NIV's publisher does not license it to
  free apps, so that choice shows the KJV with a link to the verse on Bible Gateway.
